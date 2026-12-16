import { methods, type RequestDefinition, type Pair } from './model';
import { sanitizedRequest, withoutLegacyMarkers } from './privacy';
const key = 'callio:requests:v1';
const bodySessionKey = 'callio:request-bodies:v1';
const workspacesKey = 'callio:workspaces:v1';
export type Workspace = { id: string; name: string };
export type WorkspaceState = { workspaces: Workspace[]; activeId: string };
async function collectionLock<T>(action: () => Promise<T>): Promise<T> {
  if (!navigator.locks) throw new Error('Workspace locking is unavailable in this browser.');
  return navigator.locks.request('callio:local-collections', action);
}
function validateOwnership(
  state: WorkspaceState,
  requests: RequestDefinition[],
  folders: Folder[],
) {
  const ids = new Set(state.workspaces.map((w) => w.id));
  if (
    new Set(requests.map((r) => r.id)).size !== requests.length ||
    requests.some((r) => !r.workspaceId || !ids.has(r.workspaceId)) ||
    folders.some((f) => !f.workspaceId || !ids.has(f.workspaceId)) ||
    requests.some(
      (r) =>
        r.folderId && !folders.some((f) => f.id === r.folderId && f.workspaceId === r.workspaceId),
    )
  )
    throw new Error(
      'Saved items have missing or invalid workspace ownership. Storage was left unchanged.',
    );
}
export async function loadWorkspaces(): Promise<WorkspaceState> {
  const raw: unknown = (await browser.storage.local.get(workspacesKey))[workspacesKey];
  if (raw === undefined) {
    return collectionLock(async () => {
      if ((await browser.storage.local.get(workspacesKey))[workspacesKey] !== undefined)
        return loadWorkspaces();
      const [requests, folders] = await Promise.all([loadRequests(), loadFolders()]);
      const id = crypto.randomUUID();
      const state = { workspaces: [{ id, name: 'Default' }], activeId: id };
      validateOwnership(
        state,
        requests.map((r) => ({ ...r, workspaceId: id })),
        folders.map((f) => ({ ...f, workspaceId: id })),
      );
      await browser.storage.local.set({
        [workspacesKey]: state,
        [key]: requests.map((r) => ({
          ...r,
          workspaceId: id,
          body: r.body.sensitive ? { ...r.body, text: '' } : r.body,
        })),
        [foldersKey]: folders.map((f) => ({ ...f, workspaceId: id })),
      });
      return state;
    });
  }
  if (!raw || typeof raw !== 'object') throw new Error('Workspace data is invalid.');
  const state = raw as WorkspaceState;
  if (
    !Array.isArray(state.workspaces) ||
    !state.workspaces.length ||
    !state.workspaces.every(
      (w) =>
        w && typeof w.id === 'string' && !!w.id && typeof w.name === 'string' && !!w.name.trim(),
    ) ||
    new Set(state.workspaces.map((w) => w.id)).size !== state.workspaces.length ||
    !state.workspaces.some((w) => w.id === state.activeId)
  )
    throw new Error('Workspace data is invalid. Storage was left unchanged.');
  const [requests, folders] = await Promise.all([loadRequests(), loadFolders()]);
  if (
    state.workspaces.length === 1 &&
    (requests.some((r) => !r.workspaceId) || folders.some((f) => !f.workspaceId))
  ) {
    return collectionLock(async () => {
      const current: unknown = (await browser.storage.local.get(workspacesKey))[workspacesKey];
      if (!current || typeof current !== 'object')
        throw new Error('Workspace data changed during migration.');
      const latest = current as WorkspaceState;
      if (latest.workspaces.length !== 1 || latest.workspaces[0]?.id !== state.workspaces[0]?.id)
        throw new Error('Workspace data changed during migration.');
      const [currentRequests, currentFolders] = await Promise.all([loadRequests(), loadFolders()]);
      const id = latest.workspaces[0]!.id;
      if (
        currentRequests.some((r) => r.workspaceId && r.workspaceId !== id) ||
        currentFolders.some((f) => f.workspaceId && f.workspaceId !== id)
      )
        throw new Error(
          'Saved items have invalid workspace ownership. Storage was left unchanged.',
        );
      const repairedRequests = currentRequests.map((r) => ({
        ...r,
        workspaceId: r.workspaceId ?? id,
      }));
      const repairedFolders = currentFolders.map((f) => ({
        ...f,
        workspaceId: f.workspaceId ?? id,
      }));
      validateOwnership(latest, repairedRequests, repairedFolders);
      await browser.storage.local.set({
        [key]: repairedRequests.map((r) =>
          r.body.sensitive ? { ...r, body: { ...r.body, text: '' } } : r,
        ),
        [foldersKey]: repairedFolders,
      });
      return latest;
    });
  }
  validateOwnership(state, requests, folders);
  return state;
}
async function setActiveWorkspaceUnlocked(id: string): Promise<WorkspaceState> {
  const state = await loadWorkspaces();
  if (!state.workspaces.some((w) => w.id === id)) throw new Error('Workspace no longer exists.');
  const next = { ...state, activeId: id };
  await browser.storage.local.set({ [workspacesKey]: next });
  return next;
}
async function createWorkspaceUnlocked(name = 'New workspace'): Promise<WorkspaceState> {
  const state = await loadWorkspaces();
  const workspace = { id: crypto.randomUUID(), name: name.trim() };
  const next = { workspaces: [...state.workspaces, workspace], activeId: workspace.id };
  await browser.storage.local.set({ [workspacesKey]: next });
  return next;
}
async function renameWorkspaceUnlocked(id: string, name: string): Promise<WorkspaceState> {
  if (!name.trim()) throw new Error('Give the workspace a name.');
  const state = await loadWorkspaces();
  if (!state.workspaces.some((w) => w.id === id)) throw new Error('Workspace no longer exists.');
  const next = {
    ...state,
    workspaces: state.workspaces.map((w) => (w.id === id ? { ...w, name: name.trim() } : w)),
  };
  await browser.storage.local.set({ [workspacesKey]: next });
  return next;
}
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
    (row.workspaceId === undefined || typeof row.workspaceId === 'string') &&
    (row.folderId === undefined || row.folderId === null || typeof row.folderId === 'string') &&
    typeof row.id === 'string' &&
    (row.revision === undefined || (Number.isSafeInteger(row.revision) && row.revision >= 0)) &&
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
    withoutLegacyMarkers({
      ...row,
      type: 'http',
      revision: row.revision ?? 1,
      folderId: row.folderId ?? null,
    }),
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
async function removeRequestSessionData(ids: Set<string>): Promise<void> {
  if (!ids.size) return;
  const key = 'callio:session:v1';
  const raw: unknown = (await browser.storage.session.get(key))[key];
  if (!raw || typeof raw !== 'object' || Array.isArray(raw)) return;
  const session = structuredClone(raw) as Record<string, unknown>;
  const belongs = (scope: string) =>
    [...ids].some(
      (id) =>
        scope === `request:${id}` || (scope.endsWith(`:${id}`) && scope.startsWith('override:')),
    );
  const tupleBelongs = (value: string, field: 'credentials' | 'requestOverrides') => {
    try {
      const tuple: unknown = JSON.parse(value);
      return (
        Array.isArray(tuple) &&
        typeof tuple[1] === 'string' &&
        (field === 'requestOverrides' ? ids.has(tuple[1]) : belongs(tuple[1]))
      );
    } catch {
      return false;
    }
  };
  for (const field of ['credentials', 'requestOverrides'] as const) {
    const entries = session[field];
    if (entries && typeof entries === 'object' && !Array.isArray(entries))
      session[field] = Object.fromEntries(
        Object.entries(entries).filter(([entry]) => !tupleBelongs(entry, field)),
      );
  }
  const variables = session.variables;
  if (variables && typeof variables === 'object' && !Array.isArray(variables))
    session.variables = Object.fromEntries(
      Object.entries(variables).filter(([entry]) => {
        try {
          const tuple: unknown = JSON.parse(entry);
          return !Array.isArray(tuple) || typeof tuple[0] !== 'string' || !belongs(tuple[0]);
        } catch {
          return true;
        }
      }),
    );
  await browser.storage.session.set({ [key]: session });
}
async function saveRequestUnlocked(request: RequestDefinition): Promise<RequestDefinition[]> {
  const rows = await loadRequests();
  const clean = sanitizedRequest(request);
  const state = await loadWorkspaces();
  clean.workspaceId ??= state.activeId;
  if (!state.workspaces.some((w) => w.id === clean.workspaceId))
    throw new Error('Workspace no longer exists.');
  if (
    clean.folderId &&
    !(await loadFolders()).some(
      (f) => f.id === clean.folderId && f.workspaceId === clean.workspaceId,
    )
  )
    throw new Error('Selected folder no longer exists.');
  const index = rows.findIndex((row) => row.id === clean.id);
  if (index === -1 && (clean.revision ?? 0) > 0)
    throw new Error('Request was deleted. Reopen the collection before saving.');
  if (index !== -1 && rows[index]!.workspaceId !== clean.workspaceId)
    throw new Error('Request moved to another workspace. Reopen it before saving.');
  if (index !== -1 && (rows[index]!.revision ?? 1) !== (clean.revision ?? 0))
    throw new Error('Request changed in another panel. Reopen it before saving.');
  clean.revision = index === -1 ? 1 : (rows[index]!.revision ?? 1) + 1;
  if (index === -1) rows.push(clean);
  else rows[index] = clean;
  await persistRequests(rows);
  return rows;
}
async function deleteRequestUnlocked(id: string): Promise<RequestDefinition[]> {
  const rows = (await loadRequests()).filter((row) => row.id !== id);
  await persistRequests(rows);
  return rows;
}

const foldersKey = 'callio:folders:v1';
export type Folder = {
  id: string;
  name: string;
  parentId: string | null;
  workspaceId?: string;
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
        (f.workspaceId === undefined || typeof f.workspaceId === 'string') &&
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
      if (ancestor.workspaceId !== folder.workspaceId)
        throw new Error('Saved folder workspace differs from its parent.');
      parent = ancestor.parentId;
    }
  }
  return folders;
}
async function putFolderUnlocked(folder: Folder): Promise<void> {
  const folders = await loadFolders();
  const state = await loadWorkspaces();
  folder = { ...folder, workspaceId: folder.workspaceId ?? state.activeId };
  if (!state.workspaces.some((w) => w.id === folder.workspaceId))
    throw new Error('Workspace no longer exists.');
  if (!folder.name.trim()) throw new Error('Give the folder a name.');
  if (
    folder.parentId !== null &&
    !folders.some((f) => f.id === folder.parentId && f.workspaceId === folder.workspaceId)
  )
    throw new Error('Parent folder no longer exists.');
  const existing = folders.find((f) => f.id === folder.id);
  if (existing && existing.parentId !== folder.parentId)
    throw new Error('Folder parent cannot be changed here.');
  if (existing && existing.workspaceId !== folder.workspaceId)
    throw new Error('Folder workspace cannot be changed here.');
  const clean = { ...folder, name: folder.name.trim() };
  await browser.storage.local.set({
    [foldersKey]: existing
      ? folders.map((f) => (f.id === folder.id ? clean : f))
      : [...folders, clean],
  });
}
async function moveRequestUnlocked(id: string, folderId: string | null): Promise<void> {
  const [requests, folders] = await Promise.all([loadRequests(), loadFolders()]);
  const source = requests.find((r) => r.id === id);
  if (
    folderId !== null &&
    !folders.some((f) => f.id === folderId && f.workspaceId === source?.workspaceId)
  )
    throw new Error('Destination folder no longer exists.');
  if (!requests.some((r) => r.id === id)) throw new Error('Request no longer exists.');
  await persistRequests(
    requests.map((r) => (r.id === id ? { ...r, folderId, revision: (r.revision ?? 1) + 1 } : r)),
  );
}
async function removeFolderUnlocked(id: string): Promise<void> {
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
async function renameRequestUnlocked(id: string, name: string): Promise<void> {
  if (!name.trim()) throw new Error('Give the request a name.');
  const rows = await loadRequests();
  if (!rows.some((r) => r.id === id)) throw new Error('Request no longer exists.');
  await persistRequests(
    rows.map((r) =>
      r.id === id ? { ...r, name: name.trim(), revision: (r.revision ?? 1) + 1 } : r,
    ),
  );
}
function copiedRequest(
  source: RequestDefinition,
  folderId = source.folderId ?? null,
): RequestDefinition {
  const copy = sanitizedRequest({ ...structuredClone(source), id: crypto.randomUUID(), folderId });
  copy.revision = 1;
  if (copy.body.sensitive) copy.body.text = '';
  // Definitions only: no session APIs, response objects or runtime credentials.
  for (const rows of [copy.params, copy.headers, copy.variables ?? [], copy.extractions ?? []])
    for (const row of rows) row.id = crypto.randomUUID();
  return copy;
}
async function duplicateRequestUnlocked(id: string): Promise<void> {
  const requests = await loadRequests();
  const source = requests.find((r) => r.id === id);
  if (!source) throw new Error('Request no longer exists.');
  const copy = copiedRequest(source);
  copy.name = `${source.name} Copy`;
  await persistRequests([...requests, copy]);
}
async function duplicateFolderUnlocked(id: string): Promise<void> {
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
async function moveRequestToWorkspaceUnlocked(id: string, workspaceId: string): Promise<void> {
  const [state, requests] = await Promise.all([loadWorkspaces(), loadRequests()]);
  if (!state.workspaces.some((w) => w.id === workspaceId))
    throw new Error('Destination workspace no longer exists.');
  if (!requests.some((r) => r.id === id)) throw new Error('Request no longer exists.');
  await persistRequests(
    requests.map((r) => (r.id === id ? { ...r, workspaceId, folderId: null } : r)),
  );
}
async function moveFolderToWorkspaceUnlocked(id: string, workspaceId: string): Promise<void> {
  const [state, requests, folders] = await Promise.all([
    loadWorkspaces(),
    loadRequests(),
    loadFolders(),
  ]);
  if (!state.workspaces.some((w) => w.id === workspaceId))
    throw new Error('Destination workspace no longer exists.');
  if (!folders.some((f) => f.id === id)) throw new Error('Folder no longer exists.');
  const ids = descendantIds(folders, id);
  await persistRequests(
    requests.map((r) => (r.folderId && ids.has(r.folderId) ? { ...r, workspaceId } : r)),
    {
      [foldersKey]: folders.map((f) =>
        ids.has(f.id) ? { ...f, workspaceId, parentId: f.id === id ? null : f.parentId } : f,
      ),
    },
  );
}
async function duplicateWorkspaceUnlocked(id: string): Promise<WorkspaceState> {
  const [state, requests, folders] = await Promise.all([
    loadWorkspaces(),
    loadRequests(),
    loadFolders(),
  ]);
  const source = state.workspaces.find((w) => w.id === id);
  if (!source) throw new Error('Workspace no longer exists.');
  const workspace = { id: crypto.randomUUID(), name: `${source.name} Copy` };
  const sourceFolders = folders.filter((f) => f.workspaceId === id);
  const ids = new Map(sourceFolders.map((f) => [f.id, crypto.randomUUID()]));
  const copies = sourceFolders.map((f) => ({
    ...f,
    id: ids.get(f.id)!,
    parentId: f.parentId ? ids.get(f.parentId)! : null,
    workspaceId: workspace.id,
  }));
  const requestCopies = requests
    .filter((r) => r.workspaceId === id)
    .map((r) => ({
      ...copiedRequest(r, r.folderId ? ids.get(r.folderId)! : null),
      workspaceId: workspace.id,
    }));
  const next = { workspaces: [...state.workspaces, workspace], activeId: workspace.id };
  await persistRequests([...requests, ...requestCopies], {
    [foldersKey]: [...folders, ...copies],
    [workspacesKey]: next,
  });
  return next;
}
async function deleteWorkspaceUnlocked(id: string): Promise<WorkspaceState> {
  const [state, requests, folders] = await Promise.all([
    loadWorkspaces(),
    loadRequests(),
    loadFolders(),
  ]);
  if (state.workspaces.length === 1) throw new Error('The last workspace cannot be deleted.');
  if (!state.workspaces.some((w) => w.id === id)) throw new Error('Workspace no longer exists.');
  const workspaces = state.workspaces.filter((w) => w.id !== id);
  const next = { workspaces, activeId: state.activeId === id ? workspaces[0]!.id : state.activeId };
  await persistRequests(
    requests.filter((r) => r.workspaceId !== id),
    { [foldersKey]: folders.filter((f) => f.workspaceId !== id), [workspacesKey]: next },
  );
  await removeRequestSessionData(
    new Set(requests.filter((r) => r.workspaceId === id).map((r) => r.id)),
  );
  return next;
}

// Serialize read-modify-write operations across extension pages. Initialize first so
// migration never tries to reacquire this lock.
const locked =
  <A extends unknown[], R>(action: (...args: A) => Promise<R>) =>
  async (...args: A): Promise<R> => {
    await loadWorkspaces();
    return collectionLock(() => action(...args));
  };
export const setActiveWorkspace = locked(setActiveWorkspaceUnlocked);
export const createWorkspace = locked(createWorkspaceUnlocked);
export const renameWorkspace = locked(renameWorkspaceUnlocked);
export const saveRequest = locked(saveRequestUnlocked);
export const deleteRequest = locked(deleteRequestUnlocked);
export const putFolder = locked(putFolderUnlocked);
export const moveRequest = locked(moveRequestUnlocked);
export const removeFolder = locked(removeFolderUnlocked);
export const renameRequest = locked(renameRequestUnlocked);
export const duplicateRequest = locked(duplicateRequestUnlocked);
export const duplicateFolder = locked(duplicateFolderUnlocked);
export const moveRequestToWorkspace = locked(moveRequestToWorkspaceUnlocked);
export const moveFolderToWorkspace = locked(moveFolderToWorkspaceUnlocked);
export const duplicateWorkspace = locked(duplicateWorkspaceUnlocked);
export const deleteWorkspace = locked(deleteWorkspaceUnlocked);
