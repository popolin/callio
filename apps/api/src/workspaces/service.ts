import {
  BadRequestException,
  ConflictException,
  Injectable,
  NotFoundException,
} from '@nestjs/common';
import { ChangeEntity, ChangeOperation, WorkspaceRole } from '@prisma/client';
import { Database } from '../database.js';
import { recordWorkspaceChange, withWorkspaceEditor, withWorkspaceOwner } from './changes.js';

function workspaceName(input: unknown): string {
  const name = input && typeof input === 'object' && 'name' in input ? input.name : undefined;
  if (typeof name !== 'string' || !name.trim() || name.trim().length > 100)
    throw new BadRequestException('Workspace name must be 1–100 characters.');
  return name.trim();
}

function expectedVersion(input: unknown): number {
  const version =
    input && typeof input === 'object' && 'version' in input ? input.version : undefined;
  if (!Number.isSafeInteger(version) || typeof version !== 'number' || version < 1)
    throw new BadRequestException('A valid workspace version is required.');
  return version;
}

@Injectable()
export class WorkspacesService {
  constructor(private readonly db: Database) {}

  async create(userId: string, input: unknown) {
    const name = workspaceName(input);
    return this.db.$transaction(async (tx) => {
      const workspace = await tx.workspace.create({
        data: { name, ownerId: userId, changeSeq: 1n },
      });
      await tx.workspaceMembership.create({
        data: { workspaceId: workspace.id, userId, role: WorkspaceRole.OWNER },
      });
      await tx.workspaceChange.create({
        data: {
          workspaceId: workspace.id,
          sequence: 1n,
          entity: ChangeEntity.WORKSPACE,
          entityId: workspace.id,
          operation: ChangeOperation.UPSERT,
          version: workspace.version,
        },
      });
      return this.view(workspace, WorkspaceRole.OWNER);
    });
  }

  async list(userId: string) {
    const memberships = await this.db.workspaceMembership.findMany({
      where: { userId, workspace: { deletedAt: null } },
      include: { workspace: true },
      orderBy: { joinedAt: 'asc' },
    });
    return memberships.map((membership) => this.view(membership.workspace, membership.role));
  }

  async get(workspaceId: string, userId: string) {
    const membership = await this.db.workspaceMembership.findUnique({
      where: { workspaceId_userId: { workspaceId, userId } },
      include: { workspace: true },
    });
    if (!membership || membership.workspace.deletedAt)
      throw new NotFoundException('Workspace not found.');
    return this.view(membership.workspace, membership.role);
  }

  async rename(workspaceId: string, userId: string, input: unknown) {
    const name = workspaceName(input);
    const version = expectedVersion(input);
    return withWorkspaceEditor(this.db, workspaceId, userId, async (tx) => {
      const current = await tx.workspace.findUniqueOrThrow({ where: { id: workspaceId } });
      if (current.version !== version) throw new ConflictException('Workspace changed. Reload it.');
      await tx.workspace.update({ where: { id: workspaceId }, data: { name } });
      await recordWorkspaceChange(
        tx,
        workspaceId,
        ChangeEntity.WORKSPACE,
        workspaceId,
        ChangeOperation.UPSERT,
      );
      const updated = await tx.workspace.findUniqueOrThrow({ where: { id: workspaceId } });
      const membership = await tx.workspaceMembership.findUniqueOrThrow({
        where: { workspaceId_userId: { workspaceId, userId } },
      });
      return this.view(updated, membership.role);
    });
  }

  async delete(workspaceId: string, ownerId: string): Promise<{ id: string; deleted: true }> {
    return withWorkspaceOwner(this.db, workspaceId, ownerId, async (tx) => {
      await tx.workspace.update({ where: { id: workspaceId }, data: { deletedAt: new Date() } });
      await tx.workspaceInvitation.deleteMany({ where: { workspaceId, acceptedAt: null } });
      await recordWorkspaceChange(
        tx,
        workspaceId,
        ChangeEntity.WORKSPACE,
        workspaceId,
        ChangeOperation.DELETE,
      );
      return { id: workspaceId, deleted: true };
    });
  }

  private view(
    workspace: {
      id: string;
      name: string;
      ownerId: string;
      version: number;
      changeSeq: bigint;
      createdAt: Date;
      updatedAt: Date;
    },
    role: WorkspaceRole,
  ) {
    return {
      id: workspace.id,
      name: workspace.name,
      ownerId: workspace.ownerId,
      role,
      version: workspace.version,
      changeSeq: workspace.changeSeq.toString(),
      createdAt: workspace.createdAt,
      updatedAt: workspace.updatedAt,
    };
  }
}
