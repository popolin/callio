import { methods, type RequestDefinition, type Pair } from './model';
import { sanitizedRequest, withoutLegacyMarkers } from './privacy';
const key = 'callio:requests:v1';
const bodySessionKey = 'callio:request-bodies:v1';
async function persistRequests(
  rows: RequestDefinition[],
  otherLocal: Record<string, unknown> = {},
): Promise<void> {
  const sessionBodies = Object.fromEntries(
    rows.filter((row) => row.body.sensitive && row.body.text).map((row) => [row.id, row.body.text]),
  );
  await browser.storage.session.set({ [bodySessionKey]: sessionBodies });
  await browser.storage.local.set({
    [key]: rows.map((row) =>
      row.body.sensitive ? { ...row, body: { ...row.body, text: '' } } : row,
    ),
    ...otherLocal,
  });
}
function pairs(value: unknown): value is Pair[] {
  return (
    Array.isArray(value) &&
    value.every((item: unknown) => {
      if (!item || typeof item !== 'object') return false;
      const row = item as Record<string, unknown>;
      return (
        row &&
        typeof row.id === 'string' &&
        typeof row.key === 'string' &&
        typeof row.value === 'string' &&
        typeof row.enabled === 'boolean' &&
        typeof row.sensitive === 'boolean'
      );
    })
  );
}
function validAuth(auth: NonNullable<RequestDefinition['auth']>): boolean {
  return (
    !!auth &&
    ['none', 'bearer', 'basic', 'apiKey'].includes(auth.type) &&
    ['header', 'query'].includes(auth.location) &&
    ['token', 'username', 'password', 'key'].every(
      (key) => typeof auth[key as keyof typeof auth] === 'string',
    )
  );
}

function validExtractions(extractions: RequestDefinition['extractions']): boolean {
  return (
    extractions === undefined ||
    (Array.isArray(extractions) &&
      extractions.every(
        (rule) =>
          rule &&
          typeof rule.id === 'string' &&
          typeof rule.path === 'string' &&
          typeof rule.name === 'string' &&
          typeof rule.sensitive === 'boolean' &&
          rule.scope === 'session',
      ))
  );
}

function valid(value: unknown): value is RequestDefinition {
  if (!value || typeof value !== 'object') return false;
  const row = value as RequestDefinition;
  return (
    (row.type === undefined || row.type === 'http') &&
    (row.folderId === undefined || row.folderId === null || typeof row.folderId === 'string') &&
    typeof row.id === 'string' &&
    typeof row.name === 'string' &&
    typeof row.url === 'string' &&
    methods.includes(row.method) &&
    (row.preScript === undefined || typeof row.preScript === 'string') &&
    (row.postScript === undefined || typeof row.postScript === 'string') &&
    (row.variables === undefined || pairs(row.variables)) &&
    (row.authProfileId === undefined || typeof row.authProfileId === 'string') &&
    (row.auth === undefined || validAuth(row.auth)) &&
    validExtractions(row.extractions) &&
    pairs(row.headers) &&
    pairs(row.params) &&
    !!row.body &&
    ['none', 'json', 'raw'].includes(row.body.mode) &&
    typeof row.body.text === 'string' &&
    typeof row.body.sensitive === 'boolean'
  );
}
export async function loadRequests(): Promise<RequestDefinition[]> {
  const [local, session] = await Promise.all([
    browser.storage.local.get(key),
    browser.storage.session.get(bodySessionKey),
  ]);
  const value = local[key];
  if (value === undefined) return [];
  if (!Array.isArray(value) || !value.every(valid))
    throw new Error('Saved request data is invalid. Storage was left unchanged.');
  const rows: RequestDefinition[] = value.map((row) =>
    withoutLegacyMarkers({ ...row, type: 'http', folderId: row.folderId ?? null }),
  );
  const stored = session[bodySessionKey];
  const bodies: Record<string, string> =
    stored && typeof stored === 'object' && !Array.isArray(stored)
      ? Object.fromEntries(
          Object.entries(stored).filter(
            (entry): entry is [string, string] => typeof entry[1] === 'string',
          ),
        )
      : {};
  // Move bodies saved under the retired sensitive flag out of persistent storage.
  if (rows.some((row) => row.body.sensitive && row.body.text)) {
    for (const row of rows) if (row.body.sensitive && row.body.text) bodies[row.id] = row.body.text;
    await browser.storage.session.set({ [bodySessionKey]: bodies });
    await browser.storage.local.set({
      [key]: rows.map((row) =>
        row.body.sensitive ? { ...row, body: { ...row.body, text: '' } } : row,
      ),
    });
  }
  return rows.map((row) =>
    row.body.sensitive && bodies[row.id] !== undefined
      ? { ...row, body: { ...row.body, text: bodies[row.id]! } }
      : row,
  );
}
export async function saveRequest(request: RequestDefinition): Promise<RequestDefinition[]> {
  const rows = await loadRequests();
  const clean = sanitizedRequest(request);
  if (clean.folderId && !(await loadFolders()).some((f) => f.id === clean.folderId))
    throw new Error('Selected folder no longer exists.');
  const index = rows.findIndex((row) => row.id === clean.id);
  if (index === -1) rows.push(clean);
  else rows[index] = clean;
  await persistRequests(rows);
  return rows;
}
export async function deleteRequest(id: string): Promise<RequestDefinition[]> {
  const rows = (await loadRequests()).filter((row) => row.id !== id);
  await persistRequests(rows);
  return rows;
}

const foldersKey = 'callio:folders:v1';
export type Folder = {
  id: string;
  name: string;
  parentId: string | null;
};
export async function loadFolders(): Promise<Folder[]> {
  const value: unknown = (await browser.storage.local.get(foldersKey))[foldersKey];
  if (value === undefined) return [];
  if (
    !Array.isArray(value) ||
    !value.every((item: unknown) => {
      if (!item || typeof item !== 'object') return false;
      const f = item as Record<string, unknown>;
      return (
        f &&
        typeof f.id === 'string' &&
        typeof f.name === 'string' &&
        (f.parentId === null || typeof f.parentId === 'string')
      );
    })
  )
    throw new Error('Saved folder data is invalid.');
  const folders = value as Folder[];
  if (new Set(folders.map((f) => f.id)).size !== folders.length)
    throw new Error('Duplicate folder identifiers.');
  for (const folder of folders) {
    const visited = new Set([folder.id]);
    let parent = folder.parentId;
    while (parent !== null) {
      if (visited.has(parent)) throw new Error('Saved folders contain a cycle.');
      visited.add(parent);
      const ancestor = folders.find((f) => f.id === parent);
      if (!ancestor) throw new Error('Saved folder parent is missing.');
      parent = ancestor.parentId;
    }
  }
  return folders;
}
export async function putFolder(folder: Folder): Promise<void> {
  const folders = await loadFolders();
  if (!folder.name.trim()) throw new Error('Give the folder a name.');
  if (folder.parentId !== null && !folders.some((f) => f.id === folder.parentId))
    throw new Error('Parent folder no longer exists.');
  const existing = folders.find((f) => f.id === folder.id);
  if (existing && existing.parentId !== folder.parentId)
    throw new Error('Folder parent cannot be changed here.');
  const clean = { ...folder, name: folder.name.trim() };
  await browser.storage.local.set({
    [foldersKey]: existing
      ? folders.map((f) => (f.id === folder.id ? clean : f))
      : [...folders, clean],
  });
}
export async function moveRequest(id: string, folderId: string | null): Promise<void> {
  const [requests, folders] = await Promise.all([loadRequests(), loadFolders()]);
  if (folderId !== null && !folders.some((f) => f.id === folderId))
    throw new Error('Destination folder no longer exists.');
  if (!requests.some((r) => r.id === id)) throw new Error('Request no longer exists.');
  await persistRequests(requests.map((r) => (r.id === id ? { ...r, folderId } : r)));
}
export async function removeFolder(id: string): Promise<void> {
  const [requests, folders] = await Promise.all([loadRequests(), loadFolders()]);
  const folder = folders.find((f) => f.id === id);
  if (!folder) throw new Error('Folder no longer exists.');
  const removed = descendantIds(folders, id);
  await persistRequests(
    requests.filter((r) => !r.folderId || !removed.has(r.folderId)),
    {
      [foldersKey]: folders.filter((f) => !removed.has(f.id)),
    },
  );
}
export function descendantIds(folders: Folder[], id: string): Set<string> {
  const ids = new Set([id]);
  for (const parent of ids)
    for (const folder of folders) if (folder.parentId === parent) ids.add(folder.id);
  return ids;
}
export async function renameRequest(id: string, name: string): Promise<void> {
  if (!name.trim()) throw new Error('Give the request a name.');
  const rows = await loadRequests();
  if (!rows.some((r) => r.id === id)) throw new Error('Request no longer exists.');
  await persistRequests(rows.map((r) => (r.id === id ? { ...r, name: name.trim() } : r)));
}
function copiedRequest(
  source: RequestDefinition,
  folderId = source.folderId ?? null,
): RequestDefinition {
  const copy = sanitizedRequest({ ...structuredClone(source), id: crypto.randomUUID(), folderId });
  // Definitions only: no session APIs, response objects or runtime credentials.
  for (const rows of [copy.params, copy.headers, copy.variables ?? [], copy.extractions ?? []])
    for (const row of rows) row.id = crypto.randomUUID();
  return copy;
}
export async function duplicateRequest(id: string): Promise<void> {
  const requests = await loadRequests();
  const source = requests.find((r) => r.id === id);
  if (!source) throw new Error('Request no longer exists.');
  const copy = copiedRequest(source);
  copy.name = `${source.name} Copy`;
  await persistRequests([...requests, copy]);
}
export async function duplicateFolder(id: string): Promise<void> {
  const [requests, folders] = await Promise.all([loadRequests(), loadFolders()]);
  const source = folders.find((f) => f.id === id);
  if (!source) throw new Error('Folder no longer exists.');
  const subtree = descendantIds(folders, id);
  const ids = new Map([...subtree].map((old) => [old, crypto.randomUUID()]));
  const copies = folders
    .filter((f) => subtree.has(f.id))
    .map((f) => ({
      ...f,
      id: ids.get(f.id)!,
      name: f.id === id ? `${f.name} Copy` : f.name,
      parentId: f.id === id ? f.parentId : ids.get(f.parentId!)!,
    }));
  const requestCopies = requests
    .filter((r) => r.folderId && subtree.has(r.folderId))
    .map((r) => copiedRequest(r, ids.get(r.folderId ?? '')));
  await persistRequests([...requests, ...requestCopies], {
    [foldersKey]: [...folders, ...copies],
  });
}
