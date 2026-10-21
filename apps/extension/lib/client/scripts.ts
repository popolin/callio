import { connectSandbox, type SandboxConsoleEvent, type SandboxRunner } from '../sandbox';
import { pair, type RequestDefinition, type HttpResponse } from './model';
import { sensitiveKey } from './privacy';
import { credentialKey, resolver, variableKey, type Configuration, type Session } from './context';

type ScriptOutput = {
  request?: unknown;
  variables?: unknown;
  assertions?: unknown;
  unset?: unknown;
};

// Evaluated only by the existing disposable sandbox worker, never by the panel.
const pmPrelude = `
const pm = (() => {
const unsupported = (path) => new Proxy(() => { throw new Error('Unsupported Postman API: ' + path); }, {
  get: (_target, key) => unsupported(path + '.' + String(key))
});
const names = (source) => new Proxy(source, {
  get: (target, key) => key in target ? target[key] : unsupported('pm.' + String(key))
});
const changed = context.variables;
const removed = context.unset;
const validName = (name) => typeof name === 'string' && !!name.trim() && !/[{}]/.test(name) && !['__proto__', 'constructor', 'prototype'].includes(name);
const get = (source, name) => Object.prototype.hasOwnProperty.call(changed, name) ? changed[name] :
  removed.includes(name) ? undefined : Object.prototype.hasOwnProperty.call(source, name) ? source[name] : undefined;
const set = (name, value) => {
  if (!validName(name) || value === undefined) throw new Error('Postman variable name and value are invalid.');
  changed[name] = value;
  const index = removed.indexOf(name);
  if (index >= 0) removed.splice(index, 1);
};
const unset = (name) => {
  if (!validName(name)) throw new Error('Postman variable name is invalid.');
  delete changed[name];
  if (!removed.includes(name)) removed.push(name);
};
const fail = (message) => { throw new Error(message); };
const expect = (actual) => {
  const compare = {
    equal: (expected) => { if (!Object.is(actual, expected)) fail('Expected values to be equal.'); },
    eql: (expected) => { if (JSON.stringify(actual) !== JSON.stringify(expected)) fail('Expected values to deeply equal.'); },
    include: (expected) => { if (!(typeof actual === 'string' && actual.includes(expected)) && !(Array.isArray(actual) && actual.includes(expected))) fail('Expected value to include the supplied item.'); },
    property: (name) => { if (actual == null || !Object.prototype.hasOwnProperty.call(Object(actual), name)) fail('Expected property ' + name); }
  };
  return names({ to: names({ ...compare, be: names({ true: () => { if (actual !== true) fail('Expected true.'); }, false: () => { if (actual !== false) fail('Expected false.'); }, ok: () => { if (!actual) fail('Expected a truthy value.'); } }), have: names({ property: compare.property }) }) });
};
return names({
  environment: names({ get: (name) => get(context.pmEnvironment, name), set, unset }),
  variables: names({ get: (name) => get(context.pmValues, name), set }),
  test: (name, callback) => {
    if (typeof name !== 'string' || typeof callback !== 'function') throw new Error('pm.test requires a name and synchronous callback.');
    try { const result = callback(); if (result && typeof result.then === 'function') throw new Error('Async pm.test callbacks are unsupported.'); context.assertions.push({ name, passed: true }); }
    catch (error) { const message = String(error?.message ?? error); context.assertions.push({ name, passed: false, message }); console.error('Assertion failed: ' + name + ' — ' + message); }
  },
  expect,
  ...(context.pmResponse ? { response: names({
    json: () => { try { return JSON.parse(context.pmResponse.text); } catch { throw new Error('pm.response.json(): response body is not valid JSON.'); } },
    text: () => context.pmResponse.text,
    code: context.pmResponse.code,
    status: context.pmResponse.status
  }) } : { response: unsupported('pm.response (available after a response only)') })
});
})();
`;

export type Assertion = {
  name: string;
  passed: boolean;
  message?: string;
};
let frame: HTMLIFrameElement | undefined;
let runner: Promise<SandboxRunner> | undefined;

function scriptValues(config: Configuration, session: Session, request: RequestDefinition) {
  const runtime = session.runtimes?.[config.activeId] ?? [];
  const resolve = resolver(config, session, request, runtime).resolve;
  const read = (rows: ReturnType<typeof pair>[], scope: string) =>
    Object.fromEntries(
      rows
        .filter((row) => row.enabled && row.key)
        .flatMap((row) => {
          const raw =
            row.sensitive || sensitiveKey(row.key)
              ? session.variables[variableKey(scope, row.id)]
              : row.value;
          if (raw === undefined) return [];
          try {
            return [[row.key, resolve(raw)]];
          } catch {
            return [];
          }
        }),
    );
  const environment = {
    ...read(
      config.environments.find((row) => row.id === config.activeId)?.variables ?? [],
      config.activeId,
    ),
    ...read(runtime, 'runtime'),
  };
  const values = {
    ...read(config.globals, 'global'),
    ...environment,
    ...read(request.variables ?? [], `request:${request.id}`),
    ...read(
      session.requestOverrides?.[credentialKey(config.activeId, request.id)] ?? [],
      `override:${config.activeId}:${request.id}`,
    ),
    ...read(runtime, 'runtime'),
  };
  return { environment, values };
}

function run(
  script: string,
  context: unknown,
  onConsole?: (entry: SandboxConsoleEvent) => void,
): Promise<ScriptOutput> {
  if (!runner) {
    frame = document.createElement('iframe');
    frame.hidden = true;
    frame.title = 'Isolated request scripts';
    frame.src = browser.runtime.getURL('/sandbox.html');
    runner = new Promise((resolve, reject) => {
      frame!.onload = () => connectSandbox(frame!).then(resolve, reject);
      frame!.onerror = () => reject(new Error('Script sandbox failed to load.'));
    });
    document.body.append(frame);
  }
  return runner.then((execute) => execute(script, context, onConsole) as Promise<ScriptOutput>);
}

export async function runPreScript(
  script: string,
  request: RequestDefinition,
  config: Configuration,
  session: Session,
  onConsole?: (entry: SandboxConsoleEvent) => void,
): Promise<{ request: RequestDefinition; variables: Record<string, unknown>; unset: string[] }> {
  const runtime = session.runtimes?.[config.activeId] ?? [];
  const resolve = resolver(config, session, request, runtime).resolve;
  const safeRows = [
    ...config.globals,
    ...(config.environments.find((row) => row.id === config.activeId)?.variables ?? []),
    ...(request.variables ?? []),
    ...runtime,
  ].filter((row) => row.enabled && row.key && !row.sensitive && !sensitiveKey(row.key));
  const safeValues = new Map(safeRows.map((row) => [row.key, row.value]));
  const canRead = (name: string, chain: string[] = []): boolean => {
    if (!safeValues.has(name) || chain.includes(name)) return false;
    return [...safeValues.get(name)!.matchAll(/\{\{\s*([^{}]+?)\s*\}\}/g)].every((match) =>
      canRead(match[1]!.trim(), [...chain, name]),
    );
  };
  const visible = Object.fromEntries(
    [...safeValues.keys()]
      .filter((name) => canRead(name))
      .map((name) => [name, resolve(safeValues.get(name)!)]),
  );
  const pmValues = scriptValues(config, session, request);
  const context = {
    request: {
      method: request.method,
      url: request.url,
      params: structuredClone(request.params),
      headers: request.headers.filter((row) => !row.sensitive && !sensitiveKey(row.key)),
      body: request.body.sensitive ? { ...request.body, text: '' } : structuredClone(request.body),
    },
    values: visible,
    variables: {} as Record<string, unknown>,
    unset: [] as string[],
    pmEnvironment: pmValues.environment,
    pmValues: pmValues.values,
    assertions: [] as Assertion[],
  };
  // The sandbox receives no auth configuration or session data.
  const output = await run(`${pmPrelude}\n${script}\nreturn context;`, context, onConsole);
  if (!output || typeof output !== 'object')
    throw new Error('Pre-request script returned invalid data.');
  const changed = output.request as typeof context.request;
  if (
    !changed ||
    typeof changed !== 'object' ||
    changed.method !== request.method ||
    typeof changed.url !== 'string' ||
    !Array.isArray(changed.params) ||
    !Array.isArray(changed.headers) ||
    !changed.body ||
    typeof changed.body !== 'object'
  )
    throw new Error('Pre-request script returned an invalid request.');
  if (new URL(changed.url).origin !== new URL(request.url).origin)
    throw new Error('Pre-request scripts cannot change the request host.');
  const rows = (value: unknown): value is typeof request.params =>
    Array.isArray(value) &&
    value.every((item: unknown) => {
      if (!item || typeof item !== 'object') return false;
      const row = item as Record<string, unknown>;
      return (
        row &&
        typeof row.key === 'string' &&
        typeof row.value === 'string' &&
        typeof row.enabled === 'boolean'
      );
    });
  if (
    !rows(changed.params) ||
    !rows(changed.headers) ||
    !['none', 'json', 'raw'].includes(changed.body.mode) ||
    typeof changed.body.text !== 'string'
  )
    throw new Error('Pre-request script returned invalid request fields.');
  const variables = checkVariables(output.variables);
  const unset = checkUnset(output.unset);
  const safeHeaders = changed.headers.map((row) => ({
    ...pair(),
    key: row.key,
    value: row.value,
    enabled: row.enabled,
    sensitive: !!row.sensitive || sensitiveKey(row.key),
  }));
  return {
    request: {
      ...request,
      url: changed.url,
      params: changed.params.map((row) => ({
        ...pair(),
        key: row.key,
        value: row.value,
        enabled: row.enabled,
        sensitive: !!row.sensitive || sensitiveKey(row.key),
      })),
      headers: [
        ...request.headers.filter((row) => row.sensitive || sensitiveKey(row.key)),
        ...safeHeaders,
      ],
      body: { ...request.body, mode: changed.body.mode, text: changed.body.text },
    },
    variables,
    unset,
  };
}

export async function runPostScript(
  script: string,
  response: HttpResponse,
  request: RequestDefinition,
  config: Configuration,
  session: Session,
  onConsole?: (entry: SandboxConsoleEvent) => void,
): Promise<{ variables: Record<string, unknown>; unset: string[]; assertions: Assertion[] }> {
  const pmValues = scriptValues(config, session, request);
  const context = {
    response: {
      status: response.status,
      statusText: response.statusText,
      headers: response.headers,
      body: response.isJson ? response.json : response.text,
    },
    variables: {} as Record<string, unknown>,
    unset: [] as string[],
    pmEnvironment: pmValues.environment,
    pmValues: pmValues.values,
    pmResponse: { text: response.text, code: response.status, status: response.statusText },
    assertions: [] as Assertion[],
  };
  const output = await run(
    `${pmPrelude}\nconst assert = (name, condition, message) => { context.assertions.push({ name, passed: !!condition, message }); if (!condition) console.error('Assertion failed: ' + name + (message ? ' — ' + message : '')); };\n${script}\nreturn { variables: context.variables, unset: context.unset, assertions: context.assertions };`,
    context,
    onConsole,
  );
  if (!output || typeof output !== 'object')
    throw new Error('Post-response script returned invalid data.');
  const assertions: unknown = output.assertions;
  if (
    !Array.isArray(assertions) ||
    !assertions.every((item: unknown) => {
      if (!item || typeof item !== 'object') return false;
      const row = item as Record<string, unknown>;
      return (
        row &&
        typeof row.name === 'string' &&
        typeof row.passed === 'boolean' &&
        (row.message === undefined || typeof row.message === 'string')
      );
    })
  )
    throw new Error('Post-response script returned invalid assertions.');
  return {
    variables: checkVariables(output.variables),
    unset: checkUnset(output.unset),
    assertions: assertions as Assertion[],
  };
}

function checkUnset(value: unknown): string[] {
  if (
    !Array.isArray(value) ||
    value.length > 100 ||
    !value.every((name: unknown) => typeof name === 'string' && !!name.trim() && !/[{}]/.test(name))
  )
    throw new Error('Script variable removals are invalid.');
  return value as string[];
}

function checkVariables(value: unknown): Record<string, unknown> {
  if (!value || typeof value !== 'object' || Array.isArray(value))
    throw new Error('Script variables must be an object.');
  const entries = Object.entries(value);
  if (
    entries.length > 100 ||
    entries.some(
      ([name, item]) =>
        !name.trim() ||
        /[{}]/.test(name) ||
        item === undefined ||
        JSON.stringify(item)?.length > 100_000,
    )
  )
    throw new Error('Script variables are invalid or too large.');
  return Object.fromEntries(entries);
}

export function applyScriptVariables(
  session: Session,
  environment: string,
  values: Record<string, unknown>,
  unset: string[] = [],
): Session {
  const removed = new Set(unset);
  const runtime = (session.runtimes?.[environment] ?? []).filter((row) => !removed.has(row.key));
  const variables = { ...session.variables };
  for (const row of session.runtimes?.[environment] ?? [])
    if (removed.has(row.key)) delete variables[variableKey('runtime', row.id)];
  for (const [name, value] of Object.entries(values)) {
    const index = runtime.findIndex((row) => row.key === name);
    const row = {
      ...(index < 0 ? pair() : runtime[index]!),
      key: name,
      enabled: true,
      sensitive: sensitiveKey(name),
      value: '',
    };
    const text = typeof value === 'string' ? value : JSON.stringify(value);
    if (row.sensitive) variables[variableKey('runtime', row.id)] = text;
    else {
      row.value = text;
      delete variables[variableKey('runtime', row.id)];
    }
    if (index < 0) runtime.push(row);
    else runtime[index] = row;
  }
  return { ...session, variables, runtimes: { ...session.runtimes, [environment]: runtime } };
}
