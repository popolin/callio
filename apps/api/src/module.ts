import { Controller, Get, Module, ServiceUnavailableException } from '@nestjs/common';
import { AuthController } from './auth/controller.js';
import { GitHubService } from './auth/github.service.js';
import {
  SessionGuard,
  WorkspaceAccessGuard,
  WorkspaceEditorGuard,
  WorkspaceOwnerGuard,
} from './auth/guards.js';
import { SessionService } from './auth/session.service.js';
import { Database, DatabaseModule } from './database.js';
import {
  InvitationController,
  WorkspaceAccessController,
  WorkspacesController,
} from './workspaces/controller.js';
import { MembershipsService } from './workspaces/memberships.js';
import { WorkspaceContentService } from './workspaces/content.js';
import { WorkspacesService } from './workspaces/service.js';

@Controller('health')
class HealthController {
  constructor(private readonly db: Database) {}

  @Get()
  async status(): Promise<{ status: string }> {
    try {
      await this.db.$queryRaw`SELECT 1`;
    } catch {
      throw new ServiceUnavailableException('Database unavailable.');
    }
    return { status: 'ok' };
  }
}

@Module({
  imports: [DatabaseModule],
  controllers: [
    HealthController,
    AuthController,
    WorkspacesController,
    WorkspaceAccessController,
    InvitationController,
  ],
  providers: [
    GitHubService,
    SessionService,
    SessionGuard,
    WorkspaceAccessGuard,
    WorkspaceEditorGuard,
    WorkspaceOwnerGuard,
    MembershipsService,
    WorkspaceContentService,
    WorkspacesService,
  ],
})
export class AppModule {}
