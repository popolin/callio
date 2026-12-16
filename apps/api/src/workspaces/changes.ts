import { ChangeEntity, ChangeOperation, Prisma, WorkspaceRole } from '@prisma/client';
import { ForbiddenException } from '@nestjs/common';
import { Database } from '../database.js';

export async function withWorkspaceOwner<T>(
  db: Database,
  workspaceId: string,
  ownerId: string,
  action: (tx: Prisma.TransactionClient) => Promise<T>,
): Promise<T> {
  return db.$transaction(async (tx) => {
    const rows = await tx.$queryRaw<{ ownerId: string; deletedAt: Date | null }[]>`
      SELECT owner_id AS "ownerId", deleted_at AS "deletedAt" FROM workspaces
      WHERE "id" = ${workspaceId}::uuid FOR UPDATE
    `;
    if (rows[0]?.ownerId !== ownerId || rows[0].deletedAt)
      throw new ForbiddenException('Workspace ownership has changed.');
    return action(tx);
  });
}

export async function withWorkspaceEditor<T>(
  db: Database,
  workspaceId: string,
  userId: string,
  action: (tx: Prisma.TransactionClient) => Promise<T>,
): Promise<T> {
  return db.$transaction(async (tx) => {
    const rows = await tx.$queryRaw<{ deletedAt: Date | null }[]>`
      SELECT deleted_at AS "deletedAt" FROM workspaces
      WHERE id = ${workspaceId}::uuid FOR UPDATE
    `;
    if (!rows.length || rows[0].deletedAt) throw new ForbiddenException();
    const membership = await tx.workspaceMembership.findUnique({
      where: { workspaceId_userId: { workspaceId, userId } },
      select: { role: true },
    });
    if (!membership || membership.role === WorkspaceRole.VIEWER) throw new ForbiddenException();
    return action(tx);
  });
}

export async function recordWorkspaceChange(
  tx: Prisma.TransactionClient,
  workspaceId: string,
  entity: ChangeEntity,
  entityId: string,
  operation: ChangeOperation,
): Promise<{ version: number; changeSeq: string }> {
  const workspace = await tx.workspace.update({
    where: { id: workspaceId },
    data: { version: { increment: 1 }, changeSeq: { increment: 1 } },
    select: { version: true, changeSeq: true },
  });
  await tx.workspaceChange.create({
    data: {
      workspaceId,
      sequence: workspace.changeSeq,
      entity,
      entityId,
      operation,
      version: workspace.version,
    },
  });
  return { version: workspace.version, changeSeq: workspace.changeSeq.toString() };
}
