import { methods, type RequestDefinition, type Pair } from './model';
import { sanitizedRequest } from './privacy';
const key = 'callio:requests:v1';
function pairs(value: unknown): value is Pair[] {
  return Array.isArray(value) && value.every(row => row && typeof row.id === 'string' && typeof row.key === 'string' && typeof row.value === 'string' && typeof row.enabled === 'boolean' && typeof row.sensitive === 'boolean');
}
function valid(value: unknown): value is RequestDefinition {
  if (!value || typeof value !== 'object') return false;
  const row = value as RequestDefinition;
  return typeof row.id === 'string' && typeof row.name === 'string' && typeof row.url === 'string' && methods.includes(row.method) && pairs(row.headers) && pairs(row.params) && !!row.body && ['none', 'json', 'raw'].includes(row.body.mode) && typeof row.body.text === 'string' && typeof row.body.sensitive === 'boolean';
}
export async function loadRequests(): Promise<RequestDefinition[]> {
  const value = (await browser.storage.local.get(key))[key];
  if (value === undefined) return [];
  if (!Array.isArray(value) || !value.every(valid)) throw new Error('Saved request data is invalid. Storage was left unchanged.');
  return value;
}
export async function saveRequest(request: RequestDefinition): Promise<RequestDefinition[]> {
  const rows = await loadRequests();
  const clean = sanitizedRequest(request);
  const index = rows.findIndex(row => row.id === clean.id);
  if (index === -1) rows.push(clean); else rows[index] = clean;
  await browser.storage.local.set({ [key]: rows });
  return rows;
}
export async function deleteRequest(id: string): Promise<RequestDefinition[]> {
  const rows = (await loadRequests()).filter(row => row.id !== id);
  await browser.storage.local.set({ [key]: rows });
  return rows;
}
