export const SHARED_DEFINITION_VERSION = 1;

export type SharedPair = {
  id: string;
  key: string;
  value: string;
  enabled: boolean;
  sensitive: boolean;
};

export type SharedRequestDefinition = {
  schemaVersion: typeof SHARED_DEFINITION_VERSION;
  name: string;
  method: 'GET' | 'POST' | 'PUT' | 'PATCH' | 'DELETE' | 'HEAD' | 'OPTIONS';
  url: string;
  params: SharedPair[];
  headers: SharedPair[];
  body: { mode: 'none' | 'json' | 'raw'; text: string; sensitive: boolean };
  variables: SharedPair[];
  extractions: { id: string; path: string; name: string; sensitive: boolean; scope: 'session' }[];
  auth: {
    type: 'none' | 'bearer' | 'basic' | 'apiKey';
    token: string;
    username: string;
    password: string;
    key: string;
    location: 'header' | 'query';
  };
  preScript: string;
  postScript: string;
};

export type PublishWorkspace = {
  name: string;
  folders: { id: string; name: string; parentId: string | null }[];
  requests: {
    id: string;
    folderId: string | null;
    definition: SharedRequestDefinition;
  }[];
};

const record = (value: unknown): value is Record<string, unknown> =>
  value !== null && typeof value === 'object' && !Array.isArray(value);

const exact = (value: Record<string, unknown>, keys: string[]): boolean =>
  Object.keys(value).every((key) => keys.includes(key)) && keys.every((key) => key in value);

const nonempty = (value: unknown): value is string =>
  typeof value === 'string' && value.trim().length > 0;

const text = (value: unknown): value is string => typeof value === 'string';

const uuid = (value: unknown): value is string =>
  typeof value === 'string' &&
  /^[0-9a-f]{8}-[0-9a-f]{4}-[1-8][0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$/i.test(value);

const pairs = (value: unknown): value is SharedPair[] =>
  Array.isArray(value) &&
  value.every(
    (row) =>
      record(row) &&
      exact(row, ['id', 'key', 'value', 'enabled', 'sensitive']) &&
      uuid(row.id) &&
      text(row.key) &&
      text(row.value) &&
      typeof row.enabled === 'boolean' &&
      typeof row.sensitive === 'boolean',
  );

const credentialReference = (value: unknown): value is string =>
  text(value) && (value === '' || /^\{\{\s*[^{}]+?\s*\}\}$/.test(value));

export function isSharedRequestDefinition(value: unknown): value is SharedRequestDefinition {
  if (!record(value)) return false;
  const body = value.body;
  const auth = value.auth;
  return (
    exact(value, [
      'schemaVersion',
      'name',
      'method',
      'url',
      'params',
      'headers',
      'body',
      'variables',
      'extractions',
      'auth',
      'preScript',
      'postScript',
    ]) &&
    value.schemaVersion === SHARED_DEFINITION_VERSION &&
    nonempty(value.name) &&
    ['GET', 'POST', 'PUT', 'PATCH', 'DELETE', 'HEAD', 'OPTIONS'].includes(String(value.method)) &&
    text(value.url) &&
    pairs(value.params) &&
    pairs(value.headers) &&
    record(body) &&
    exact(body, ['mode', 'text', 'sensitive']) &&
    ['none', 'json', 'raw'].includes(String(body.mode)) &&
    text(body.text) &&
    typeof body.sensitive === 'boolean' &&
    pairs(value.variables) &&
    Array.isArray(value.extractions) &&
    value.extractions.every(
      (row: unknown) =>
        record(row) &&
        exact(row, ['id', 'path', 'name', 'sensitive', 'scope']) &&
        uuid(row.id) &&
        text(row.path) &&
        text(row.name) &&
        typeof row.sensitive === 'boolean' &&
        row.scope === 'session',
    ) &&
    record(auth) &&
    exact(auth, ['type', 'token', 'username', 'password', 'key', 'location']) &&
    ['none', 'bearer', 'basic', 'apiKey'].includes(String(auth.type)) &&
    credentialReference(auth.token) &&
    credentialReference(auth.username) &&
    credentialReference(auth.password) &&
    text(auth.key) &&
    ['header', 'query'].includes(String(auth.location)) &&
    text(value.preScript) &&
    text(value.postScript)
  );
}

export function isPublishWorkspace(value: unknown): value is PublishWorkspace {
  if (!record(value) || !exact(value, ['name', 'folders', 'requests'])) return false;
  if (!nonempty(value.name) || !Array.isArray(value.folders) || !Array.isArray(value.requests))
    return false;
  const folders: unknown[] = value.folders;
  const requests: unknown[] = value.requests;
  if (
    !folders.every(
      (row) =>
        record(row) &&
        exact(row, ['id', 'name', 'parentId']) &&
        uuid(row.id) &&
        nonempty(row.name) &&
        (row.parentId === null || uuid(row.parentId)),
    )
  )
    return false;
  if (
    !requests.every(
      (row) =>
        record(row) &&
        exact(row, ['id', 'folderId', 'definition']) &&
        uuid(row.id) &&
        (row.folderId === null || uuid(row.folderId)) &&
        isSharedRequestDefinition(row.definition),
    )
  )
    return false;
  const validFolders = folders as PublishWorkspace['folders'];
  const validRequests = requests as PublishWorkspace['requests'];
  const folderIds = new Set(validFolders.map((row) => row.id));
  const requestIds = new Set(validRequests.map((row) => row.id));
  const parents = new Map(validFolders.map((row) => [row.id, row.parentId]));
  for (const folder of validFolders) {
    const seen = new Set<string>();
    let parent: string | null | undefined = folder.id;
    while (parent !== null && parent !== undefined) {
      if (seen.has(parent)) return false;
      seen.add(parent);
      parent = parents.get(parent);
    }
  }
  return (
    folderIds.size === folders.length &&
    requestIds.size === requests.length &&
    validFolders.every((row) => row.parentId === null || folderIds.has(row.parentId)) &&
    validRequests.every((row) => row.folderId === null || folderIds.has(row.folderId))
  );
}
