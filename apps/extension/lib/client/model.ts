export const methods = ['GET', 'POST', 'PUT', 'PATCH', 'DELETE', 'HEAD', 'OPTIONS'] as const;
export type Method = (typeof methods)[number];
export type Pair = {
  id: string;
  key: string;
  value: string;
  enabled: boolean;
  sensitive: boolean;
};
export type RequestAuth = {
  type: 'none' | 'bearer' | 'basic' | 'apiKey';
  token: string;
  username: string;
  password: string;
  key: string;
  location: 'header' | 'query';
};
export const noAuth = (): RequestAuth => ({
  type: 'none',
  token: '',
  username: '',
  password: '',
  key: 'X-API-Key',
  location: 'header',
});
export type ResponseExtraction = {
  id: string;
  path: string;
  name: string;
  sensitive: boolean;
  scope: 'session';
};
export type RequestDefinition = {
  type: 'http';
  revision?: number;
  workspaceId?: string;
  folderId?: string | null;
  id: string;
  name: string;
  method: Method;
  url: string;
  params: Pair[];
  headers: Pair[];
  body: {
    mode: 'none' | 'json' | 'raw';
    text: string;
    sensitive: boolean;
  };

  variables?: Pair[];
  authProfileId?: string; // Legacy profile reference, migrated when loaded.
  auth?: RequestAuth;
  extractions?: ResponseExtraction[];
  preScript?: string;
  postScript?: string;
};
export type HttpResponse = {
  status: number;
  statusText: string;
  duration: number;
  size: number;
  headers: Record<string, string>;
  text: string;
  json: unknown;
  isJson: boolean;
  warning?: string;
};
export const pair = (): Pair => ({
  id: crypto.randomUUID(),
  key: '',
  value: '',
  enabled: true,
  sensitive: false,
});
export const newRequest = (): RequestDefinition => ({
  type: 'http',
  revision: 0,
  folderId: null,
  id: crypto.randomUUID(),
  name: 'Untitled request',
  method: 'GET',
  url: 'https://postman-echo.com/get',
  params: [],
  headers: [],
  body: { mode: 'none', text: '', sensitive: false },
});
export function requestUrl(request: RequestDefinition, allowPlaceholders = false): URL {
  if (!allowPlaceholders && /\{\{|%7b%7b/i.test(request.url))
    throw new Error('Replace URL placeholders before sending.');
  let url: URL;
  try {
    url = new URL(request.url);
  } catch {
    throw new Error('Enter a complete HTTP or HTTPS URL.');
  }
  if (!['http:', 'https:'].includes(url.protocol) || url.username || url.password) {
    throw new Error('Use HTTP(S) without credentials in the URL.');
  }
  url.hash = '';
  for (const row of request.params)
    if (row.enabled && row.key) url.searchParams.append(row.key, row.value);
  return url;
}
export const hostPattern = (url: URL) => `${url.protocol}//${url.hostname}/*`;
