import { noAuth, pair, type Pair, type RequestDefinition } from './model';
import { redactText, sensitiveKey } from './privacy';
export type Environment = { id: string; name: string; variables: Pair[] };
type LegacyAuthProfile = { id: string; name: string; type: 'bearer' | 'basic' | 'apiKey'; key: string; location: 'header' | 'query'; loginRequestId: string; tokenPath: string };
export type Configuration = { environments: Environment[]; activeId: string; defaultId: string; globals: Pair[]; profiles: LegacyAuthProfile[] };
export type Session = { runtime?: Pair[]; runtimes?: Record<string, Pair[]>; requestOverrides?: Record<string, Pair[]>; variables: Record<string, string>; credentials: Record<string, { token: string; username: string; password: string }> };
const configKey = 'callio:context:v1';
const sessionKey = 'callio:session:v1';
export const emptySession = (): Session => ({ variables: {}, credentials: {} });
export const initialConfiguration = (): Configuration => {
  const id = crypto.randomUUID();
  return { environments: [{ id, name: 'Local', variables: [] }], activeId: id, defaultId: id, globals: [], profiles: [] };
};
export const credentialKey = (environment: string, auth: string) => JSON.stringify([environment, auth]);
export const variableKey = (scope: string, id: string) => JSON.stringify([scope, id]);
function validVariables(value: unknown): value is Pair[] {
  return Array.isArray(value) && value.every(row => row && typeof row.id === 'string' && typeof row.key === 'string' && typeof row.value === 'string' && typeof row.enabled === 'boolean' && typeof row.sensitive === 'boolean');
}
export async function loadContext(): Promise<[Configuration, Session]> {
  const [local, session] = await Promise.all([browser.storage.local.get(configKey), browser.storage.session.get(sessionKey)]);
  const config = local[configKey] as Configuration | undefined;
  if (config && (!Array.isArray(config.environments) || !Array.isArray(config.globals) || !Array.isArray(config.profiles) || !validVariables(config.globals) || !config.environments.every(e => e && typeof e.id === 'string' && typeof e.name === 'string' && validVariables(e.variables)) || !config.profiles.every(p => p && typeof p.id === 'string' && typeof p.name === 'string' && ['bearer', 'basic', 'apiKey'].includes(p.type) && ['header', 'query'].includes(p.location) && typeof p.key === 'string' && typeof p.loginRequestId === 'string' && typeof p.tokenPath === 'string') || !config.environments.some(e => e.id === config.defaultId))) throw new Error('Environment configuration is invalid. Storage was left unchanged.');
  const result = config ?? initialConfiguration();
  if (!result.environments.some(e => e.id === result.activeId)) result.activeId = result.defaultId;
  const secrets = (session[sessionKey] as Session | undefined) ?? emptySession();
  if (secrets.runtime) { secrets.runtimes = { ...secrets.runtimes, [result.activeId]: secrets.runtime }; delete secrets.runtime; }
  return [result, secrets];
}
export async function saveContext(config: Configuration, session: Session) {
  const clean = structuredClone(config);
  for (const rows of [clean.globals, ...clean.environments.map(e => e.variables)]) for (const row of rows) {
    if (row.sensitive || sensitiveKey(row.key)) { row.sensitive = true; row.value = ''; }
    else row.value = redactText(row.value);
  }
  // Explicit field projection: auth definitions never contain credentials.
  clean.profiles = clean.profiles.map(p => ({ id: p.id, name: redactText(p.name), type: p.type, key: redactText(p.key), location: p.location, loginRequestId: p.loginRequestId, tokenPath: p.tokenPath }));
  await browser.storage.session.set({ [sessionKey]: session });
  await browser.storage.local.set({ [configKey]: clean });
}
export async function saveSession(session: Session) { await browser.storage.session.set({ [sessionKey]: session }); }
export function resolver(config: Configuration, session: Session, request: RequestDefinition, runtime: Pair[]) {
  const values = new Map<string, string>();
  const add = (rows: Pair[], scope: string) => rows.filter(r => r.enabled && r.key).forEach(r => {
    const value = r.sensitive || sensitiveKey(r.key) ? session.variables[variableKey(scope, r.id)] : r.value;
    if (value !== undefined) values.set(r.key, value);
    else values.delete(r.key);
  });
  add(config.globals, 'global');
  add(config.environments.find(e => e.id === config.activeId)?.variables ?? [], config.activeId);
  add(request.variables ?? [], `request:${request.id}`);
  // Temporary overrides belong to the request scope and never enter saved definitions.
  add(session.requestOverrides?.[credentialKey(config.activeId, request.id)] ?? [], `override:${config.activeId}:${request.id}`);
  add(runtime, 'runtime');
  const resolve = (text: string, chain: string[] = []): string => text.replace(/\{\{\s*([^{}]+?)\s*\}\}/g, (_, captured: string) => {
    const name = captured.trim();
    if (!values.has(name)) throw new Error(`Missing variable: ${name}. Set it in variables or the current session.`);
    if (chain.includes(name)) throw new Error(`Circular variable: ${name}.`);
    return resolve(values.get(name)!, [...chain, name]);
  });
  const json = (value: unknown): unknown => {
    if (typeof value === 'string') {
      const resolved = resolve(value);
      if (/^\{\{\s*[^{}]+?\s*\}\}$/.test(value)) { try { return JSON.parse(resolved); } catch { /* String variable. */ } }
      return resolved;
    }
    if (Array.isArray(value)) return value.map(json);
    if (value && typeof value === 'object') return Object.fromEntries(Object.entries(value).map(([k, v]) => [resolve(k), json(v)]));
    return value;
  };
  return { resolve, json };
}
export function expired(token: string): boolean {
  const parts = token.split('.');
  if (parts.length !== 3) return false;
  try { const payload = JSON.parse(atob(parts[1]!.replace(/-/g, '+').replace(/_/g, '/'))); return typeof payload.exp === 'number' && payload.exp * 1000 <= Date.now(); } catch { return false; }
}
export function prepareRequest(request: RequestDefinition, config: Configuration, session: Session, runtime: Pair[]): RequestDefinition {
  const { resolve, json } = resolver(config, session, request, runtime);
  const result = structuredClone(request);
  result.url = resolve(result.url);
  for (const rows of [result.headers, result.params]) for (const row of rows) if (row.enabled) { row.key = resolve(row.key); row.value = resolve(row.value); }
  if (!['GET', 'HEAD'].includes(result.method) && result.body.mode !== 'none') {
    if (result.body.mode === 'json') {
      // Quoted whole placeholders preserve numbers, booleans, arrays and objects.
      try { result.body.text = JSON.stringify(json(JSON.parse(result.body.text))); }
      catch (error) { if (error instanceof SyntaxError) throw new Error('Use valid JSON; put variable placeholders inside JSON strings.'); throw error; }
    } else result.body.text = resolve(result.body.text);
  }
  if (!request.auth && request.authProfileId) throw new Error('Legacy authentication profile is missing. Select an authentication type in the Auth tab.');
  const auth = request.auth ?? noAuth();
  if (auth.type !== 'none') {
    const stored = session.credentials[credentialKey(config.activeId, `request:${request.id}`)];
    const field = (name: 'token' | 'username' | 'password') => {
      const value = resolve(stored?.[name] ?? auth[name]);
      if (/\{\{|\}\}|%7b%7b/i.test(value)) throw new Error('Unresolved placeholder in authentication.');
      return value;
    };
    let key = 'Authorization', value = '';
    if (auth.type === 'basic') {
      const username = field('username'), password = field('password');
      if (!username || !password) throw new Error('Enter Basic Auth username and password.');
      if (username.includes(':')) throw new Error('Basic Auth username cannot contain a colon.');
      value = `Basic ${btoa(Array.from(new TextEncoder().encode(`${username}:${password}`), b => String.fromCharCode(b)).join(''))}`;
    } else {
      const token = field('token');
      if (!token) throw new Error('Enter a token or API key in the Auth tab.');
      if (auth.type === 'bearer' && expired(token)) throw new Error('Bearer token has expired. Replace it or execute the request that produces it.');
      value = auth.type === 'bearer' ? `Bearer ${token}` : token;
      if (auth.type === 'apiKey') key = resolve(auth.key);
    }
    if (!key.trim()) throw new Error('Authentication key name is required.');
    const rows = auth.type === 'apiKey' && auth.location === 'query' ? result.params : result.headers;
    if (rows === result.params) {
      const url = new URL(result.url); url.searchParams.delete(key); result.url = url.href;
    }
    const filtered = rows.filter(r => r.key.toLowerCase() !== key.toLowerCase());
    filtered.push({ ...pair(), key, value, sensitive: true });
    if (rows === result.params) result.params = filtered; else result.headers = filtered;
  }
  return result;
}
// Response extraction is deliberately data-only: no script evaluation or login semantics.
export function responseValue(json: unknown, path: string): unknown {
  if (!/^[\w-]+(\.[\w-]+)*$/.test(path)) throw new Error('Use a JSON path such as data.access_token.');
  let value = json;
  for (const key of path.split('.')) {
    if (!value || typeof value !== 'object' || !Object.hasOwn(value, key)) throw new Error(`Response path not found: ${path}.`);
    value = (value as Record<string, unknown>)[key];
  }
  return value;
}
export function extractVariables(request: RequestDefinition, json: unknown, session: Session, environment: string): Session {
  const rules = request.extractions ?? [];
  if (!rules.length) return session;
  const runtime = [...(session.runtimes?.[environment] ?? [])];
  const variables = { ...session.variables };
  // Validate every extraction before committing any of them.
  for (const rule of rules) {
    const name = rule.name.trim();
    if (!name || /[{}]/.test(name)) throw new Error('Response variable name is required and cannot contain braces.');
    const value = responseValue(json, rule.path.trim());
    const text = typeof value === 'string' ? value : JSON.stringify(value);
    if (text === undefined) throw new Error(`Response path has no JSON value: ${rule.path}.`);
    const index = runtime.findIndex(row => row.key === name);
    const row = { ...(index < 0 ? pair() : runtime[index]!), key: name, enabled: true, sensitive: rule.sensitive || sensitiveKey(name), value: '' };
    if (row.sensitive) variables[variableKey('runtime', row.id)] = text;
    else { row.value = text; delete variables[variableKey('runtime', row.id)]; }
    if (index < 0) runtime.push(row); else runtime[index] = row;
  }
  return { ...session, variables, runtimes: { ...session.runtimes, [environment]: runtime } };
}

// Compatibility bridge only; profiles are no longer created or selected in the UI.
export function migrateRequests(requests: RequestDefinition[], config: Configuration, session: Session): RequestDefinition[] {
  const migrated = requests.map(source => {
    const request = structuredClone(source);
    if (!request.auth && request.authProfileId) {
      const legacy = config.profiles.find(p => p.id === request.authProfileId);
      if (legacy) {
        const variable = `legacy_${legacy.id}_token`;
        request.auth = { ...noAuth(), type: legacy.type, key: legacy.key, location: legacy.location, token: legacy.type === 'basic' ? '' : `{{ ${variable} }}` };
        for (const env of config.environments) {
          const credentials = session.credentials[credentialKey(env.id, legacy.id)];
          const destination = credentialKey(env.id, `request:${request.id}`);
          if (credentials && legacy.type === 'basic' && !session.credentials[destination]) session.credentials[destination] = { ...credentials };
          if (credentials && legacy.type !== 'basic') {
            const runtime = session.runtimes?.[env.id] ?? [];
            if (!runtime.some(row => row.key === variable)) {
              const row = { ...pair(), key: variable, sensitive: true };
              session.variables[variableKey('runtime', row.id)] = credentials.token;
              session.runtimes = { ...session.runtimes, [env.id]: [...runtime, row] };
            }
          }
        }
        delete request.authProfileId;
      }
    }
    for (const legacy of config.profiles) if (source.extractions === undefined && legacy.loginRequestId === request.id && legacy.type !== 'basic') {
      const id = `legacy:${legacy.id}`;
      request.extractions ??= [];
      if (!request.extractions.some(r => r.id === id)) request.extractions.push({ id, path: legacy.tokenPath, name: `legacy_${legacy.id}_token`, sensitive: true, scope: 'session' });
    }
    return request;
  });
  for (const env of config.environments) for (const legacy of config.profiles) delete session.credentials[credentialKey(env.id, legacy.id)];
  return migrated;
}
