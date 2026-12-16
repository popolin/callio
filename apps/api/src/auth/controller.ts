import {
  Body,
  Controller,
  Get,
  Header,
  Post,
  Query,
  Redirect,
  Req,
  UseGuards,
} from '@nestjs/common';
import { GitHubService } from './github.service.js';
import { SessionGuard } from './guards.js';
import { SessionService } from './session.service.js';
import type { AuthenticatedRequest } from './types.js';

@Controller('auth')
export class AuthController {
  constructor(
    private readonly github: GitHubService,
    private readonly sessions: SessionService,
  ) {}

  @Get('github/start')
  @Redirect()
  @Header('Cache-Control', 'no-store')
  async start(@Req() request: { ip?: string }): Promise<{ url: string }> {
    return { url: await this.github.start(request.ip ?? 'unknown') };
  }

  @Get('github/callback')
  @Redirect()
  @Header('Cache-Control', 'no-store')
  async callback(
    @Query('code') code: unknown,
    @Query('state') state: unknown,
  ): Promise<{ url: string }> {
    return { url: await this.github.complete(code, state) };
  }

  @Post('exchange')
  @Header('Cache-Control', 'no-store')
  async exchange(@Body() body: unknown): Promise<{ token: string; expiresAt: Date }> {
    const ticket = body && typeof body === 'object' && 'ticket' in body ? body.ticket : undefined;
    return this.sessions.create(await this.github.redeem(ticket));
  }

  @Get('me')
  @UseGuards(SessionGuard)
  me(@Req() request: AuthenticatedRequest) {
    return request.user;
  }

  @Post('renew')
  @UseGuards(SessionGuard)
  @Header('Cache-Control', 'no-store')
  renew(@Req() request: AuthenticatedRequest): Promise<{ token: string; expiresAt: Date }> {
    return this.sessions.renew(request.sessionId!, request.user!.id);
  }

  @Post('logout')
  @UseGuards(SessionGuard)
  async logout(@Req() request: AuthenticatedRequest): Promise<{ ok: true }> {
    await this.sessions.revoke(request.sessionId!);
    return { ok: true };
  }
}
