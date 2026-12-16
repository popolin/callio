import { createHash, randomBytes } from 'node:crypto';
import { Injectable, UnauthorizedException } from '@nestjs/common';
import { Database } from '../database.js';
import type { AuthenticatedUser } from './types.js';

const SESSION_DAYS = 30;
export const hashToken = (token: string): string =>
  createHash('sha256').update(token).digest('hex');

@Injectable()
export class SessionService {
  constructor(private readonly db: Database) {}

  async create(userId: string): Promise<{ token: string; expiresAt: Date }> {
    const token = randomBytes(32).toString('base64url');
    const expiresAt = new Date(Date.now() + SESSION_DAYS * 24 * 60 * 60 * 1000);
    await this.db.authSession.create({
      data: { userId, tokenHash: hashToken(token), expiresAt },
    });
    return { token, expiresAt };
  }

  async authenticate(token: string): Promise<{ user: AuthenticatedUser; sessionId: string }> {
    if (!/^[A-Za-z0-9_-]{43}$/.test(token)) throw new UnauthorizedException();
    const session = await this.db.authSession.findUnique({
      where: { tokenHash: hashToken(token) },
      include: { user: true },
    });
    if (!session || session.revokedAt || session.expiresAt <= new Date())
      throw new UnauthorizedException();
    return {
      sessionId: session.id,
      user: {
        id: session.user.id,
        githubId: session.user.githubId,
        githubLogin: session.user.githubLogin,
        displayName: session.user.displayName,
        avatarUrl: session.user.avatarUrl,
      },
    };
  }

  async revoke(sessionId: string): Promise<void> {
    await this.db.authSession.updateMany({
      where: { id: sessionId, revokedAt: null },
      data: { revokedAt: new Date() },
    });
  }

  async renew(sessionId: string, userId: string): Promise<{ token: string; expiresAt: Date }> {
    const token = randomBytes(32).toString('base64url');
    const expiresAt = new Date(Date.now() + SESSION_DAYS * 24 * 60 * 60 * 1000);
    await this.db.$transaction(async (tx) => {
      const revoked = await tx.authSession.updateMany({
        where: { id: sessionId, userId, revokedAt: null, expiresAt: { gt: new Date() } },
        data: { revokedAt: new Date() },
      });
      if (revoked.count !== 1) throw new UnauthorizedException();
      await tx.authSession.create({
        data: { userId, tokenHash: hashToken(token), expiresAt },
      });
    });
    return { token, expiresAt };
  }
}
