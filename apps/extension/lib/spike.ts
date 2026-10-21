import { fetchLocal } from './transport';
export type Role = 'admin' | 'customer';
export type RequestData = { url: string; headers: Record<string, string>; body: unknown };
export type ResponseData = { status: number; body: unknown };
export type SessionStore = {
  get(key: string): Promise<Record<string, unknown>>;
  set(values: Record<string, unknown>): Promise<void>;
};
const key = (role: Role) => `phase0:local:${role}`;
export async function seedTokens(storage: SessionStore) {
  await storage.set({ [key('admin')]: 'synthetic-admin', [key('customer')]: 'synthetic-customer' });
}
export async function execute(
  request: RequestData,
  role: Role,
  storage: SessionStore,
): Promise<ResponseData> {
  const url = new URL(request.url);
  if (
    url.origin !== 'https://postman-echo.com' ||
    url.pathname !== '/post' ||
    url.search ||
    url.username ||
    url.password
  ) {
    throw new Error('Phase 0 only permits https://postman-echo.com/post');
  }
  const token = (await storage.get(key(role)))[key(role)];
  if (typeof token !== 'string') throw new Error(`Missing ${role} token`);
  const headers = new Headers(request.headers);
  headers.set('Authorization', `Bearer ${token}`);
  headers.set('Content-Type', 'application/json');
  const response = await fetchLocal(url, {
    method: 'POST',
    headers,
    body: JSON.stringify(request.body),
    signal: AbortSignal.timeout(5000),
  });
  return { status: response.status, body: await response.json() };
}
