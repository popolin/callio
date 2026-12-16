import { Body, Controller, Delete, Get, Param, Patch, Post, Req, UseGuards } from '@nestjs/common';
import {
  SessionGuard,
  WorkspaceAccessGuard,
  WorkspaceEditorGuard,
  WorkspaceOwnerGuard,
} from '../auth/guards.js';
import type { AuthenticatedRequest } from '../auth/types.js';
import { MembershipsService } from './memberships.js';
import { WorkspacesService } from './service.js';
import { WorkspaceContentService } from './content.js';

@Controller('workspaces')
@UseGuards(SessionGuard)
export class WorkspacesController {
  constructor(private readonly workspaces: WorkspacesService) {}

  @Post()
  create(@Req() request: AuthenticatedRequest, @Body() body: unknown) {
    return this.workspaces.create(request.user!.id, body);
  }

  @Get()
  list(@Req() request: AuthenticatedRequest) {
    return this.workspaces.list(request.user!.id);
  }
}

@Controller('workspaces/:workspaceId')
@UseGuards(SessionGuard, WorkspaceAccessGuard)
export class WorkspaceAccessController {
  constructor(
    private readonly memberships: MembershipsService,
    private readonly workspaces: WorkspacesService,
    private readonly content: WorkspaceContentService,
  ) {}

  @Get()
  get(@Param('workspaceId') workspaceId: string, @Req() request: AuthenticatedRequest) {
    return this.workspaces.get(workspaceId, request.user!.id);
  }

  @Patch()
  @UseGuards(WorkspaceEditorGuard)
  rename(
    @Param('workspaceId') workspaceId: string,
    @Req() request: AuthenticatedRequest,
    @Body() body: unknown,
  ) {
    return this.workspaces.rename(workspaceId, request.user!.id, body);
  }

  @Delete()
  @UseGuards(WorkspaceOwnerGuard)
  delete(@Param('workspaceId') workspaceId: string, @Req() request: AuthenticatedRequest) {
    return this.workspaces.delete(workspaceId, request.user!.id);
  }

  @Get('access')
  access(@Param('workspaceId') workspaceId: string, @Req() request: AuthenticatedRequest) {
    return this.memberships.access(workspaceId, request.user!.id);
  }

  @Get('members')
  members(@Param('workspaceId') workspaceId: string) {
    return this.memberships.list(workspaceId);
  }

  @Get('content')
  snapshot(@Param('workspaceId') workspaceId: string, @Req() request: AuthenticatedRequest) {
    return this.content.snapshot(workspaceId, request.user!.id);
  }

  @Post('folders')
  @UseGuards(WorkspaceEditorGuard)
  createFolder(
    @Param('workspaceId') workspaceId: string,
    @Req() request: AuthenticatedRequest,
    @Body() body: unknown,
  ) {
    return this.content.createFolder(workspaceId, request.user!.id, body);
  }

  @Patch('folders/:folderId')
  @UseGuards(WorkspaceEditorGuard)
  updateFolder(
    @Param('workspaceId') workspaceId: string,
    @Param('folderId') folderId: string,
    @Req() request: AuthenticatedRequest,
    @Body() body: unknown,
  ) {
    return this.content.updateFolder(workspaceId, request.user!.id, folderId, body);
  }

  @Delete('folders/:folderId')
  @UseGuards(WorkspaceEditorGuard)
  deleteFolder(
    @Param('workspaceId') workspaceId: string,
    @Param('folderId') folderId: string,
    @Req() request: AuthenticatedRequest,
    @Body() body: { version?: number; workspaceVersion?: number },
  ) {
    return this.content.deleteFolder(
      workspaceId,
      request.user!.id,
      folderId,
      body?.version ?? NaN,
      body?.workspaceVersion ?? NaN,
    );
  }

  @Post('folders/:folderId/duplicate')
  @UseGuards(WorkspaceEditorGuard)
  duplicateFolder(
    @Param('workspaceId') workspaceId: string,
    @Param('folderId') folderId: string,
    @Req() request: AuthenticatedRequest,
  ) {
    return this.content.duplicateFolder(workspaceId, request.user!.id, folderId);
  }

  @Post('requests')
  @UseGuards(WorkspaceEditorGuard)
  createRequest(
    @Param('workspaceId') workspaceId: string,
    @Req() request: AuthenticatedRequest,
    @Body() body: unknown,
  ) {
    return this.content.createRequest(workspaceId, request.user!.id, body);
  }

  @Patch('requests/:requestId')
  @UseGuards(WorkspaceEditorGuard)
  updateRequest(
    @Param('workspaceId') workspaceId: string,
    @Param('requestId') requestId: string,
    @Req() request: AuthenticatedRequest,
    @Body() body: unknown,
  ) {
    return this.content.updateRequest(workspaceId, request.user!.id, requestId, body);
  }

  @Delete('requests/:requestId')
  @UseGuards(WorkspaceEditorGuard)
  deleteRequest(
    @Param('workspaceId') workspaceId: string,
    @Param('requestId') requestId: string,
    @Req() request: AuthenticatedRequest,
    @Body() body: { version?: number },
  ) {
    return this.content.deleteRequest(
      workspaceId,
      request.user!.id,
      requestId,
      body?.version ?? NaN,
    );
  }

  @Post('requests/:requestId/duplicate')
  @UseGuards(WorkspaceEditorGuard)
  duplicateRequest(
    @Param('workspaceId') workspaceId: string,
    @Param('requestId') requestId: string,
    @Req() request: AuthenticatedRequest,
  ) {
    return this.content.duplicateRequest(workspaceId, request.user!.id, requestId);
  }

  @Post('invitations')
  @UseGuards(WorkspaceOwnerGuard)
  invite(
    @Param('workspaceId') workspaceId: string,
    @Req() request: AuthenticatedRequest,
    @Body() body: unknown,
  ) {
    return this.memberships.invite(workspaceId, request.user!.id, body);
  }

  @Delete('invitations/:invitationId')
  @UseGuards(WorkspaceOwnerGuard)
  revokeInvitation(
    @Param('workspaceId') workspaceId: string,
    @Param('invitationId') invitationId: string,
    @Req() request: AuthenticatedRequest,
  ) {
    return this.memberships.revokeInvitation(workspaceId, request.user!.id, invitationId);
  }

  @Patch('members/:userId')
  @UseGuards(WorkspaceOwnerGuard)
  changeRole(
    @Param('workspaceId') workspaceId: string,
    @Param('userId') userId: string,
    @Req() request: AuthenticatedRequest,
    @Body() body: unknown,
  ) {
    return this.memberships.changeRole(workspaceId, request.user!.id, userId, body);
  }

  @Delete('members/:userId')
  @UseGuards(WorkspaceOwnerGuard)
  remove(
    @Param('workspaceId') workspaceId: string,
    @Param('userId') userId: string,
    @Req() request: AuthenticatedRequest,
  ) {
    return this.memberships.remove(workspaceId, request.user!.id, userId);
  }

  @Post('transfer-ownership')
  @UseGuards(WorkspaceOwnerGuard)
  transfer(
    @Param('workspaceId') workspaceId: string,
    @Req() request: AuthenticatedRequest,
    @Body() body: unknown,
  ) {
    return this.memberships.transfer(workspaceId, request.user!.id, body);
  }
}

@Controller('invitations')
@UseGuards(SessionGuard)
export class InvitationController {
  constructor(private readonly memberships: MembershipsService) {}

  @Post('accept')
  accept(@Req() request: AuthenticatedRequest, @Body() body: unknown) {
    const token = body && typeof body === 'object' && 'token' in body ? body.token : undefined;
    return this.memberships.accept(token, request.user!.id, request.user!.githubId);
  }
}
