import { randomBytes } from 'node:crypto';
import {
  BadRequestException,
  ConflictException,
  ForbiddenException,
  Injectable,
  NotFoundException,
} from '@nestjs/common';
import { ChangeEntity, ChangeOperation, WorkspaceRole } from '@prisma/client';
import { Database } from '../database.js';
import { hashToken } from '../auth/session.service.js';
import { recordWorkspaceChange, withWorkspaceOwner } from './changes.js';

function editableRole(value: unknown): Exclude<WorkspaceRole, 'OWNER'> {
  if (value === WorkspaceRole.EDITOR || value === WorkspaceRole.VIEWER) return value;
  throw new BadRequestException('Role must be EDITOR or VIEWER.');
}

const validId = (value: string): boolean =>
  /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i.test(value);

@Injectable()
export class MembershipsService {
  constructor(private readonly db: Database) {}

  async access(workspaceId: string, userId: string) {
    const membership = await this.db.workspaceMembership.findUniqueOrThrow({
      where: { workspaceId_userId: { workspaceId, userId } },
    });
    return { workspaceId, role: membership.role };
  }

  async list(workspaceId: string) {
    return this.db.workspaceMembership.findMany({
      where: { workspaceId },
      select: {
        role: true,
        joinedAt: true,
        user: { select: { id: true, githubLogin: true, displayName: true, avatarUrl: true } },
      },
      orderBy: { joinedAt: 'asc' },
    });
  }

  async invite(workspaceId: string, inviterId: string, input: unknown) {
    if (
      !input ||
      typeof input !== 'object' ||
      !('githubLogin' in input) ||
      typeof input.githubLogin !== 'string' ||
      !/^[a-z\d](?:[a-z\d-]{0,37}[a-z\d])?$/i.test(input.githubLogin)
    )
      throw new BadRequestException('Enter a GitHub login.');
    const role = editableRole('role' in input ? input.role : undefined);
    const invitee = await this.db.user.findUnique({
      where: { githubLogin: input.githubLogin.toLowerCase() },
    });
    if (!invitee) throw new NotFoundException('This developer must sign in to Callio first.');
    return withWorkspaceOwner(this.db, workspaceId, inviterId, async (tx) => {
      const existing = await tx.workspaceMembership.findUnique({
        where: { workspaceId_userId: { workspaceId, userId: invitee.id } },
      });
      if (existing) throw new ConflictException('Developer is already a member.');
      const token = randomBytes(32).toString('base64url');
      const invitation = await tx.workspaceInvitation.create({
        data: {
          workspaceId,
          githubId: invitee.githubId,
          role,
          tokenHash: hashToken(token),
          expiresAt: new Date(Date.now() + 7 * 24 * 60 * 60 * 1000),
          inviterId,
        },
      });
      return { id: invitation.id, token, expiresAt: invitation.expiresAt, role };
    });
  }

  async accept(token: unknown, userId: string, githubId: string) {
    if (typeof token !== 'string' || !/^[A-Za-z0-9_-]{43}$/.test(token))
      throw new BadRequestException('Invalid invitation.');
    const invitation = await this.db.workspaceInvitation.findUnique({
      where: { tokenHash: hashToken(token) },
      include: { workspace: { select: { deletedAt: true } } },
    });
    if (
      !invitation ||
      invitation.acceptedAt ||
      invitation.expiresAt <= new Date() ||
      invitation.workspace.deletedAt
    )
      throw new NotFoundException('Invitation has expired.');
    if (invitation.githubId !== githubId) throw new ForbiddenException();
    const existing = await this.db.workspaceMembership.findUnique({
      where: { workspaceId_userId: { workspaceId: invitation.workspaceId, userId } },
    });
    if (existing) throw new ConflictException('You are already a member.');
    await this.db.$transaction(async (tx) => {
      const workspaces = await tx.$queryRaw<{ deletedAt: Date | null }[]>`
        SELECT deleted_at AS "deletedAt" FROM workspaces
        WHERE "id" = ${invitation.workspaceId}::uuid FOR UPDATE
      `;
      if (!workspaces.length || workspaces[0].deletedAt)
        throw new NotFoundException('Workspace no longer exists.');
      const claimed = await tx.workspaceInvitation.updateMany({
        where: { id: invitation.id, acceptedAt: null, expiresAt: { gt: new Date() } },
        data: { acceptedAt: new Date() },
      });
      if (claimed.count !== 1) throw new ConflictException('Invitation was already used.');
      await tx.workspaceMembership.create({
        data: { workspaceId: invitation.workspaceId, userId, role: invitation.role },
      });
      await recordWorkspaceChange(
        tx,
        invitation.workspaceId,
        ChangeEntity.MEMBERSHIP,
        userId,
        ChangeOperation.UPSERT,
      );
    });
    return { workspaceId: invitation.workspaceId, role: invitation.role };
  }

  async revokeInvitation(
    workspaceId: string,
    ownerId: string,
    invitationId: string,
  ): Promise<{ ok: true }> {
    if (!validId(invitationId)) throw new BadRequestException('Invalid invitation ID.');
    return withWorkspaceOwner(this.db, workspaceId, ownerId, async (tx) => {
      const removed = await tx.workspaceInvitation.deleteMany({
        where: { id: invitationId, workspaceId, acceptedAt: null },
      });
      if (!removed.count) throw new NotFoundException('Pending invitation not found.');
      return { ok: true };
    });
  }

  async changeRole(workspaceId: string, ownerId: string, userId: string, input: unknown) {
    if (!validId(userId)) throw new BadRequestException('Invalid member ID.');
    const role = editableRole(
      input && typeof input === 'object' && 'role' in input ? input.role : undefined,
    );
    return withWorkspaceOwner(this.db, workspaceId, ownerId, async (tx) => {
      if (ownerId === userId) throw new BadRequestException('Transfer ownership first.');
      const updated = await tx.workspaceMembership.updateMany({
        where: { workspaceId, userId, role: { not: WorkspaceRole.OWNER } },
        data: { role },
      });
      if (!updated.count) throw new NotFoundException('Member not found.');
      await recordWorkspaceChange(
        tx,
        workspaceId,
        ChangeEntity.MEMBERSHIP,
        userId,
        ChangeOperation.UPSERT,
      );
      return { userId, role };
    });
  }

  async remove(workspaceId: string, ownerId: string, userId: string): Promise<{ ok: true }> {
    if (!validId(userId)) throw new BadRequestException('Invalid member ID.');
    return withWorkspaceOwner(this.db, workspaceId, ownerId, async (tx) => {
      if (ownerId === userId) throw new BadRequestException('Transfer ownership first.');
      const removed = await tx.workspaceMembership.deleteMany({
        where: { workspaceId, userId, role: { not: WorkspaceRole.OWNER } },
      });
      if (!removed.count) throw new NotFoundException('Member not found.');
      await recordWorkspaceChange(
        tx,
        workspaceId,
        ChangeEntity.MEMBERSHIP,
        userId,
        ChangeOperation.DELETE,
      );
      return { ok: true };
    });
  }

  async transfer(workspaceId: string, currentOwnerId: string, input: unknown) {
    const targetId =
      input && typeof input === 'object' && 'userId' in input ? input.userId : undefined;
    if (typeof targetId !== 'string' || !validId(targetId) || targetId === currentOwnerId)
      throw new BadRequestException('Choose another member.');
    await withWorkspaceOwner(this.db, workspaceId, currentOwnerId, async (tx) => {
      const target = await tx.workspaceMembership.findUnique({
        where: { workspaceId_userId: { workspaceId, userId: targetId } },
      });
      if (!target) throw new NotFoundException('Member not found.');
      await tx.workspaceMembership.update({
        where: { workspaceId_userId: { workspaceId, userId: currentOwnerId } },
        data: { role: WorkspaceRole.EDITOR },
      });
      await tx.workspaceMembership.update({
        where: { workspaceId_userId: { workspaceId, userId: targetId } },
        data: { role: WorkspaceRole.OWNER },
      });
      await tx.workspace.update({ where: { id: workspaceId }, data: { ownerId: targetId } });
      await recordWorkspaceChange(
        tx,
        workspaceId,
        ChangeEntity.MEMBERSHIP,
        currentOwnerId,
        ChangeOperation.UPSERT,
      );
      await recordWorkspaceChange(
        tx,
        workspaceId,
        ChangeEntity.MEMBERSHIP,
        targetId,
        ChangeOperation.UPSERT,
      );
      await recordWorkspaceChange(
        tx,
        workspaceId,
        ChangeEntity.WORKSPACE,
        workspaceId,
        ChangeOperation.UPSERT,
      );
    });
    return { ownerId: targetId };
  }
}
