import { createHash, randomBytes } from 'node:crypto';
import {
  BadGatewayException,
  BadRequestException,
  HttpException,
  HttpStatus,
  Injectable,
} from '@nestjs/common';
import { authSettings, type AuthSettings } from '../config.js';
import { Database } from '../database.js';
import { hashToken } from './session.service.js';

const FLOW_MINUTES = 10;
const TICKET_MINUTES = 2;

type GitHubToken = { access_token?: unknown; token_type?: unknown; error?: unknown };
type GitHubUser = { id?: unknown; login?: unknown; name?: unknown; avatar_url?: unknown };

@Injectable()
export class GitHubService {
  private readonly starts = new Map<string, number[]>();
  constructor(private readonly db: Database) {}

  async start(clientAddress: string): Promise<string> {
    const config = authSettings();
    this.limitStarts(clientAddress);
    const state = randomBytes(32).toString('base64url');
    const verifier = randomBytes(32).toString('base64url');
    const challenge = createHash('sha256').update(verifier).digest('base64url');
    await this.db.$transaction(async (tx) => {
      await tx.$queryRaw`SELECT 1 FROM pg_advisory_xact_lock(51386501)`;
      await tx.oAuthFlow.deleteMany({ where: { expiresAt: { lte: new Date() } } });
      const active = await tx.oAuthFlow.count({ where: { expiresAt: { gt: new Date() } } });
      if (active >= 2000)
        throw new HttpException('Sign in is temporarily busy.', HttpStatus.TOO_MANY_REQUESTS);
      await tx.oAuthFlow.create({
        data: {
          stateHash: hashToken(state),
          codeVerifier: verifier,
          expiresAt: new Date(Date.now() + FLOW_MINUTES * 60_000),
        },
      });
    });
    const url = new URL('https://github.com/login/oauth/authorize');
    url.searchParams.set('client_id', config.clientId);
    url.searchParams.set('redirect_uri', config.callbackUrl);
    url.searchParams.set('state', state);
    url.searchParams.set('scope', 'read:user');
    url.searchParams.set('code_challenge', challenge);
    url.searchParams.set('code_challenge_method', 'S256');
    return url.toString();
  }

  async complete(code: unknown, state: unknown): Promise<string> {
    if (
      typeof code !== 'string' ||
      typeof state !== 'string' ||
      !/^[A-Za-z0-9_-]{43}$/.test(state) ||
      !code ||
      code.length > 512
    )
      throw new BadRequestException('Invalid OAuth callback.');
    const config = authSettings();
    const flow = await this.db.oAuthFlow.findUnique({ where: { stateHash: hashToken(state) } });
    if (!flow || flow.callbackUsedAt || flow.expiresAt <= new Date())
      throw new BadRequestException('Sign in has expired.');
    const claimed = await this.db.oAuthFlow.updateMany({
      where: { id: flow.id, callbackUsedAt: null, expiresAt: { gt: new Date() } },
      data: {
        callbackUsedAt: new Date(),
        expiresAt: new Date(Date.now() + TICKET_MINUTES * 60_000),
      },
    });
    if (claimed.count !== 1) throw new BadRequestException('Sign in has expired.');
    const githubToken = await this.exchangeCode(code, flow.codeVerifier, config);
    const profile = await this.loadProfile(githubToken);
    const user = await this.db.$transaction(async (tx) => {
      // A GitHub login may be renamed and later claimed by a different account.
      await tx.user.updateMany({
        where: { githubLogin: profile.login.toLowerCase(), githubId: { not: String(profile.id) } },
        data: { githubLogin: null },
      });
      return tx.user.upsert({
        where: { githubId: String(profile.id) },
        create: {
          githubId: String(profile.id),
          githubLogin: profile.login.toLowerCase(),
          displayName: profile.name ?? profile.login,
          avatarUrl: profile.avatar_url ?? null,
        },
        update: {
          githubLogin: profile.login.toLowerCase(),
          displayName: profile.name ?? profile.login,
          avatarUrl: profile.avatar_url ?? null,
        },
      });
    });
    const ticket = randomBytes(32).toString('base64url');
    await this.db.oAuthFlow.update({
      where: { id: flow.id },
      data: {
        codeVerifier: '',
        ticketHash: hashToken(ticket),
        userId: user.id,
        expiresAt: new Date(Date.now() + TICKET_MINUTES * 60_000),
      },
    });
    const redirect = new URL(config.extensionRedirectUrl);
    redirect.searchParams.set('ticket', ticket);
    return redirect.toString();
  }

  async redeem(ticket: unknown): Promise<string> {
    if (typeof ticket !== 'string' || !/^[A-Za-z0-9_-]{43}$/.test(ticket))
      throw new BadRequestException('Invalid sign in ticket.');
    const flow = await this.db.oAuthFlow.findUnique({ where: { ticketHash: hashToken(ticket) } });
    if (!flow?.userId || flow.redeemedAt || flow.expiresAt <= new Date())
      throw new BadRequestException('Sign in ticket has expired.');
    const claimed = await this.db.oAuthFlow.updateMany({
      where: { id: flow.id, redeemedAt: null, expiresAt: { gt: new Date() } },
      data: { redeemedAt: new Date() },
    });
    if (claimed.count !== 1) throw new BadRequestException('Sign in ticket has expired.');
    return flow.userId;
  }

  private async exchangeCode(
    code: string,
    verifier: string,
    config: AuthSettings,
  ): Promise<string> {
    let response: Response;
    try {
      response = await fetch('https://github.com/login/oauth/access_token', {
        method: 'POST',
        headers: { Accept: 'application/json' },
        body: new URLSearchParams({
          client_id: config.clientId,
          client_secret: config.clientSecret,
          code,
          redirect_uri: config.callbackUrl,
          code_verifier: verifier,
        }),
        signal: AbortSignal.timeout(10_000),
      });
    } catch {
      throw new BadGatewayException('GitHub sign in is unavailable.');
    }
    if (!response.ok) throw new BadGatewayException('GitHub sign in failed.');
    const result = (await response.json()) as GitHubToken;
    if (typeof result.access_token !== 'string' || result.token_type !== 'bearer')
      throw new BadGatewayException('GitHub sign in failed.');
    return result.access_token;
  }

  private limitStarts(clientAddress: string): void {
    const now = Date.now();
    for (const [address, times] of this.starts)
      if (times.every((time) => time <= now - 60_000)) this.starts.delete(address);
    const times = (this.starts.get(clientAddress) ?? []).filter((time) => time > now - 60_000);
    if (times.length >= 10)
      throw new HttpException('Try signing in again shortly.', HttpStatus.TOO_MANY_REQUESTS);
    this.starts.set(clientAddress, [...times, now]);
  }

  private async loadProfile(token: string): Promise<{
    id: number;
    login: string;
    name: string | null;
    avatar_url: string | null;
  }> {
    let response: Response;
    try {
      response = await fetch('https://api.github.com/user', {
        headers: {
          Accept: 'application/vnd.github+json',
          Authorization: `Bearer ${token}`,
          'X-GitHub-Api-Version': '2022-11-28',
          'User-Agent': 'Callio',
        },
        signal: AbortSignal.timeout(10_000),
      });
    } catch {
      throw new BadGatewayException('GitHub profile is unavailable.');
    }
    if (!response.ok) throw new BadGatewayException('GitHub profile is unavailable.');
    const profile = (await response.json()) as GitHubUser;
    if (!Number.isSafeInteger(profile.id) || typeof profile.login !== 'string' || !profile.login)
      throw new BadGatewayException('GitHub profile is invalid.');
    return {
      id: profile.id as number,
      login: profile.login,
      name: typeof profile.name === 'string' ? profile.name : null,
      avatar_url: typeof profile.avatar_url === 'string' ? profile.avatar_url : null,
    };
  }
}
