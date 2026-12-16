import {
  CanActivate,
  ExecutionContext,
  ForbiddenException,
  Injectable,
  UnauthorizedException,
} from '@nestjs/common';
import { WorkspaceRole } from '@prisma/client';
import { Database } from '../database.js';
import { SessionService } from './session.service.js';
import type { AuthenticatedRequest } from './types.js';

@Injectable()
export class SessionGuard implements CanActivate {
  constructor(private readonly sessions: SessionService) {}

  async canActivate(context: ExecutionContext): Promise<boolean> {
    const request = context.switchToHttp().getRequest<AuthenticatedRequest>();
    const header = request.headers.authorization;
    if (typeof header !== 'string' || !/^Bearer [A-Za-z0-9_-]{43}$/.test(header))
      throw new UnauthorizedException();
    const { user, sessionId } = await this.sessions.authenticate(header.slice(7));
    request.user = user;
    request.sessionId = sessionId;
    return true;
  }
}

@Injectable()
export class WorkspaceAccessGuard implements CanActivate {
  constructor(private readonly db: Database) {}

  async canActivate(context: ExecutionContext): Promise<boolean> {
    const request = context.switchToHttp().getRequest<AuthenticatedRequest>();
    if (!request.user) throw new UnauthorizedException();
    const workspaceId = request.params.workspaceId;
    if (!/^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i.test(workspaceId ?? ''))
      throw new ForbiddenException();
    const membership = await this.db.workspaceMembership.findUnique({
      where: { workspaceId_userId: { workspaceId, userId: request.user.id } },
      include: { workspace: { select: { deletedAt: true } } },
    });
    if (!membership || membership.workspace.deletedAt) throw new ForbiddenException();
    return true;
  }
}

@Injectable()
export class WorkspaceEditorGuard implements CanActivate {
  constructor(private readonly db: Database) {}

  async canActivate(context: ExecutionContext): Promise<boolean> {
    const request = context.switchToHttp().getRequest<AuthenticatedRequest>();
    if (!request.user) throw new UnauthorizedException();
    const membership = await this.db.workspaceMembership.findUnique({
      where: {
        workspaceId_userId: {
          workspaceId: request.params.workspaceId,
          userId: request.user.id,
        },
      },
    });
    if (!membership || membership.role === WorkspaceRole.VIEWER) throw new ForbiddenException();
    return true;
  }
}

@Injectable()
export class WorkspaceOwnerGuard implements CanActivate {
  constructor(private readonly db: Database) {}

  async canActivate(context: ExecutionContext): Promise<boolean> {
    const request = context.switchToHttp().getRequest<AuthenticatedRequest>();
    if (!request.user) throw new UnauthorizedException();
    const membership = await this.db.workspaceMembership.findUnique({
      where: {
        workspaceId_userId: {
          workspaceId: request.params.workspaceId,
          userId: request.user.id,
        },
      },
    });
    if (membership?.role !== WorkspaceRole.OWNER) throw new ForbiddenException();
    return true;
  }
}
