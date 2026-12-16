import {
  BadRequestException,
  ConflictException,
  ForbiddenException,
  Injectable,
  NotFoundException,
} from '@nestjs/common';
import { ChangeEntity, ChangeOperation, Prisma } from '@prisma/client';
import { randomUUID } from 'node:crypto';
import { isSharedRequestDefinition } from '@callio/shared-contracts';
import { Database } from '../database.js';
import { recordWorkspaceChange, withWorkspaceEditor } from './changes.js';

const uuid = (value: unknown): value is string =>
  typeof value === 'string' &&
  /^[0-9a-f]{8}-[0-9a-f]{4}-[1-8][0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$/i.test(value);

function fields(input: unknown): Record<string, unknown> {
  if (!input || typeof input !== 'object' || Array.isArray(input))
    throw new BadRequestException('Invalid content payload.');
  return input as Record<string, unknown>;
}

function version(input: Record<string, unknown>, create = false): number {
  const value = input.version;
  if (typeof value !== 'number' || !Number.isSafeInteger(value) || value < (create ? 0 : 1))
    throw new BadRequestException('A valid version is required.');
  return value;
}

function name(value: unknown): string {
  if (typeof value !== 'string' || !value.trim() || value.trim().length > 100)
    throw new BadRequestException('Name must be 1–100 characters.');
  return value.trim();
}

@Injectable()
export class WorkspaceContentService {
  constructor(private readonly db: Database) {}

  async snapshot(workspaceId: string, userId: string) {
    return this.db.$transaction(async (tx) => {
      const rows = await tx.$queryRaw<{ deletedAt: Date | null }[]>`
        SELECT deleted_at AS "deletedAt" FROM workspaces
        WHERE id = ${workspaceId}::uuid FOR SHARE
      `;
      if (!rows.length || rows[0].deletedAt) throw new ForbiddenException();
      const membership = await tx.workspaceMembership.findUnique({
        where: { workspaceId_userId: { workspaceId, userId } },
        select: { userId: true },
      });
      if (!membership) throw new ForbiddenException();
      const [workspace, folders, requests] = await Promise.all([
        tx.workspace.findUniqueOrThrow({
          where: { id: workspaceId },
          select: { version: true, changeSeq: true },
        }),
        tx.folder.findMany({
          where: { workspaceId, deletedAt: null },
          orderBy: { createdAt: 'asc' },
        }),
        tx.requestDefinition.findMany({
          where: { workspaceId, deletedAt: null },
          orderBy: { createdAt: 'asc' },
        }),
      ]);
      return {
        version: workspace.version,
        changeSeq: workspace.changeSeq.toString(),
        folders,
        requests,
      };
    });
  }

  private async folderParent(
    tx: Prisma.TransactionClient,
    workspaceId: string,
    parentId: string | null,
    ownId?: string,
  ) {
    if (!parentId) return;
    if (!uuid(parentId)) throw new BadRequestException('Invalid parent folder.');
    const parent = await tx.folder.findFirst({
      where: { id: parentId, workspaceId, deletedAt: null },
    });
    if (!parent) throw new NotFoundException('Parent folder not found.');
    let cursor: typeof parent | null = parent;
    const seen = new Set<string>();
    while (cursor) {
      if (cursor.id === ownId || seen.has(cursor.id))
        throw new BadRequestException('Folder cycle is not allowed.');
      seen.add(cursor.id);
      cursor = cursor.parentId
        ? await tx.folder.findFirst({
            where: { id: cursor.parentId, workspaceId, deletedAt: null },
          })
        : null;
    }
  }

  async createFolder(workspaceId: string, userId: string, input: unknown) {
    const data = fields(input);
    const id = data.id;
    const parentId = data.parentId;
    if (!uuid(id) || (parentId !== null && !uuid(parentId)))
      throw new BadRequestException('Invalid folder IDs.');
    const folderName = name(data.name);
    return withWorkspaceEditor(this.db, workspaceId, userId, async (tx) => {
      await this.folderParent(tx, workspaceId, parentId, id);
      const folder = await tx.folder.create({
        data: {
          id,
          workspaceId,
          parentId,
          name: folderName,
        },
      });
      await recordWorkspaceChange(
        tx,
        workspaceId,
        ChangeEntity.FOLDER,
        folder.id,
        ChangeOperation.UPSERT,
      );
      return folder;
    });
  }

  async updateFolder(workspaceId: string, userId: string, folderId: string, input: unknown) {
    if (!uuid(folderId)) throw new BadRequestException('Invalid folder ID.');
    const data = fields(input);
    const expected = version(data);
    const parentId = data.parentId;
    if (parentId !== null && !uuid(parentId))
      throw new BadRequestException('Invalid parent folder.');
    const folderName = name(data.name);
    return withWorkspaceEditor(this.db, workspaceId, userId, async (tx) => {
      const current = await tx.folder.findFirst({
        where: { id: folderId, workspaceId, deletedAt: null },
      });
      if (!current) throw new NotFoundException('Folder not found.');
      if (current.version !== expected) throw new ConflictException('Folder changed. Reload it.');
      await this.folderParent(tx, workspaceId, parentId, folderId);
      const folder = await tx.folder.update({
        where: { id: folderId },
        data: {
          name: folderName,
          parentId,
          version: { increment: 1 },
        },
      });
      await recordWorkspaceChange(
        tx,
        workspaceId,
        ChangeEntity.FOLDER,
        folder.id,
        ChangeOperation.UPSERT,
      );
      return folder;
    });
  }

  async deleteFolder(
    workspaceId: string,
    userId: string,
    folderId: string,
    expected: number,
    workspaceVersion: number,
  ) {
    if (
      !uuid(folderId) ||
      !Number.isSafeInteger(expected) ||
      expected < 1 ||
      !Number.isSafeInteger(workspaceVersion) ||
      workspaceVersion < 1
    )
      throw new BadRequestException('Invalid folder or version.');
    return withWorkspaceEditor(this.db, workspaceId, userId, async (tx) => {
      const workspace = await tx.workspace.findUniqueOrThrow({
        where: { id: workspaceId },
        select: { version: true },
      });
      if (workspace.version !== workspaceVersion)
        throw new ConflictException(
          'Workspace contents changed. Reload before deleting a folder tree.',
        );
      const root = await tx.folder.findFirst({
        where: { id: folderId, workspaceId, deletedAt: null },
      });
      if (!root) throw new NotFoundException('Folder not found.');
      if (root.version !== expected) throw new ConflictException('Folder changed. Reload it.');
      const folders = await tx.folder.findMany({
        where: { workspaceId, deletedAt: null },
        select: { id: true, parentId: true },
      });
      const ids = new Set([folderId]);
      for (const id of ids)
        for (const folder of folders) if (folder.parentId === id) ids.add(folder.id);
      const requestRows = await tx.requestDefinition.findMany({
        where: { workspaceId, folderId: { in: [...ids] }, deletedAt: null },
        select: { id: true },
      });
      const deletedAt = new Date();
      await tx.requestDefinition.updateMany({
        where: { workspaceId, id: { in: requestRows.map((r) => r.id) } },
        data: { deletedAt },
      });
      await tx.folder.updateMany({
        where: { workspaceId, id: { in: [...ids] } },
        data: { deletedAt },
      });
      for (const request of requestRows)
        await recordWorkspaceChange(
          tx,
          workspaceId,
          ChangeEntity.REQUEST,
          request.id,
          ChangeOperation.DELETE,
        );
      for (const id of ids)
        await recordWorkspaceChange(
          tx,
          workspaceId,
          ChangeEntity.FOLDER,
          id,
          ChangeOperation.DELETE,
        );
      return { deleted: true };
    });
  }

  async duplicateFolder(workspaceId: string, userId: string, folderId: string) {
    if (!uuid(folderId)) throw new BadRequestException('Invalid folder ID.');
    return withWorkspaceEditor(this.db, workspaceId, userId, async (tx) => {
      const folders = await tx.folder.findMany({ where: { workspaceId, deletedAt: null } });
      const root = folders.find((row) => row.id === folderId);
      if (!root) throw new NotFoundException('Folder not found.');
      const ids = new Set([folderId]);
      for (const id of ids) for (const row of folders) if (row.parentId === id) ids.add(row.id);
      const requests = await tx.requestDefinition.findMany({
        where: {
          workspaceId,
          folderId: { in: [...ids] },
          deletedAt: null,
        },
      });
      if (ids.size + requests.length > 200)
        throw new BadRequestException('Folder is too large to duplicate in one operation.');
      const mapped = new Map<string, string>();
      const pending = folders.filter((row) => ids.has(row.id));
      while (pending.length) {
        const index = pending.findIndex(
          (row) => row.id === folderId || !!mapped.get(row.parentId ?? ''),
        );
        if (index < 0) throw new BadRequestException('Invalid folder hierarchy.');
        const source = pending.splice(index, 1)[0];
        const id = randomUUID();
        mapped.set(source.id, id);
        await tx.folder.create({
          data: {
            id,
            workspaceId,
            name: source.id === folderId ? `${source.name} Copy` : source.name,
            parentId: source.id === folderId ? source.parentId : mapped.get(source.parentId ?? '')!,
          },
        });
        await recordWorkspaceChange(
          tx,
          workspaceId,
          ChangeEntity.FOLDER,
          id,
          ChangeOperation.UPSERT,
        );
      }
      for (const source of requests) {
        const id = randomUUID();
        await tx.requestDefinition.create({
          data: {
            id,
            workspaceId,
            folderId: mapped.get(source.folderId ?? '')!,
            name: source.name,
            method: source.method,
            definition: source.definition as Prisma.InputJsonValue,
          },
        });
        await recordWorkspaceChange(
          tx,
          workspaceId,
          ChangeEntity.REQUEST,
          id,
          ChangeOperation.UPSERT,
        );
      }
      return { id: mapped.get(folderId)! };
    });
  }

  private async requestFolder(
    tx: Prisma.TransactionClient,
    workspaceId: string,
    folderId: unknown,
  ) {
    if (folderId === null) return;
    if (!uuid(folderId)) throw new BadRequestException('Invalid folder ID.');
    const folder = await tx.folder.findFirst({
      where: { id: folderId, workspaceId, deletedAt: null },
    });
    if (!folder) throw new NotFoundException('Folder not found.');
  }

  private definition(value: unknown, reviewed: unknown) {
    if (reviewed !== true)
      throw new BadRequestException('Review the exact shared definition before publishing.');
    if (!isSharedRequestDefinition(value) || JSON.stringify(value).length > 250_000)
      throw new BadRequestException('Invalid or oversized request definition.');
    const reference = (text: string) => text === '' || /^\{\{\s*[^{}]+?\s*\}\}$/.test(text);
    const sensitiveKey = (key: string) =>
      /auth|cookie|token|secret|password|api[-_ ]?key/i.test(key);
    const decode = (text: string) => {
      try {
        return decodeURIComponent(text.replace(/\+/g, ' '));
      } catch {
        return text;
      }
    };
    const query = value.url.split('?')[1]?.split('#')[0] ?? '';
    const unsafeUrl =
      /^https?:\/\/[^/]*@/i.test(value.url) ||
      query.split('&').some((part) => {
        const [key, ...rest] = part.split('=');
        return !!key && sensitiveKey(decode(key)) && !reference(decode(rest.join('=')));
      });
    if (
      unsafeUrl ||
      [...value.headers, ...value.params, ...value.variables].some(
        (row) => (row.sensitive || sensitiveKey(row.key)) && !reference(row.value),
      )
    )
      throw new BadRequestException('Sensitive fields must use variable references.');
    return value as unknown as Prisma.InputJsonValue;
  }

  async createRequest(workspaceId: string, userId: string, input: unknown) {
    const data = fields(input);
    if (!uuid(data.id)) throw new BadRequestException('Invalid request ID.');
    const definition = this.definition(data.definition, data.reviewed);
    const details = data.definition as { name: string; method: string };
    return withWorkspaceEditor(this.db, workspaceId, userId, async (tx) => {
      await this.requestFolder(tx, workspaceId, data.folderId);
      const request = await tx.requestDefinition.create({
        data: {
          id: data.id as string,
          workspaceId,
          folderId: data.folderId as string | null,
          name: details.name,
          method: details.method,
          definition,
        },
      });
      await recordWorkspaceChange(
        tx,
        workspaceId,
        ChangeEntity.REQUEST,
        request.id,
        ChangeOperation.UPSERT,
      );
      return request;
    });
  }

  async updateRequest(workspaceId: string, userId: string, requestId: string, input: unknown) {
    if (!uuid(requestId)) throw new BadRequestException('Invalid request ID.');
    const data = fields(input);
    const expected = version(data);
    const definition = this.definition(data.definition, data.reviewed);
    const details = data.definition as { name: string; method: string };
    return withWorkspaceEditor(this.db, workspaceId, userId, async (tx) => {
      const current = await tx.requestDefinition.findFirst({
        where: { id: requestId, workspaceId, deletedAt: null },
      });
      if (!current) throw new NotFoundException('Request not found.');
      if (current.version !== expected) throw new ConflictException('Request changed. Reload it.');
      await this.requestFolder(tx, workspaceId, data.folderId);
      const request = await tx.requestDefinition.update({
        where: { id: requestId },
        data: {
          folderId: data.folderId as string | null,
          name: details.name,
          method: details.method,
          definition,
          version: { increment: 1 },
        },
      });
      await recordWorkspaceChange(
        tx,
        workspaceId,
        ChangeEntity.REQUEST,
        request.id,
        ChangeOperation.UPSERT,
      );
      return request;
    });
  }

  async deleteRequest(workspaceId: string, userId: string, requestId: string, expected: number) {
    if (!uuid(requestId) || !Number.isSafeInteger(expected) || expected < 1)
      throw new BadRequestException('Invalid request or version.');
    return withWorkspaceEditor(this.db, workspaceId, userId, async (tx) => {
      const current = await tx.requestDefinition.findFirst({
        where: { id: requestId, workspaceId, deletedAt: null },
      });
      if (!current) throw new NotFoundException('Request not found.');
      if (current.version !== expected) throw new ConflictException('Request changed. Reload it.');
      await tx.requestDefinition.update({
        where: { id: requestId },
        data: { deletedAt: new Date() },
      });
      await recordWorkspaceChange(
        tx,
        workspaceId,
        ChangeEntity.REQUEST,
        requestId,
        ChangeOperation.DELETE,
      );
      return { deleted: true };
    });
  }

  async duplicateRequest(workspaceId: string, userId: string, requestId: string) {
    if (!uuid(requestId)) throw new BadRequestException('Invalid request ID.');
    return withWorkspaceEditor(this.db, workspaceId, userId, async (tx) => {
      const source = await tx.requestDefinition.findFirst({
        where: { id: requestId, workspaceId, deletedAt: null },
      });
      if (!source) throw new NotFoundException('Request not found.');
      const id = randomUUID();
      const request = await tx.requestDefinition.create({
        data: {
          id,
          workspaceId,
          folderId: source.folderId,
          name: `${source.name} Copy`,
          method: source.method,
          definition: {
            ...(source.definition as Record<string, unknown>),
            name: `${source.name} Copy`,
          },
        },
      });
      await recordWorkspaceChange(
        tx,
        workspaceId,
        ChangeEntity.REQUEST,
        id,
        ChangeOperation.UPSERT,
      );
      return request;
    });
  }
}
