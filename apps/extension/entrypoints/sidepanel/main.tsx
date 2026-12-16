import React, { useCallback, useEffect, useRef, useState } from 'react';
import { createRoot } from 'react-dom/client';
import {
  methods,
  newRequest,
  pair,
  requestUrl,
  hostPattern,
  type RequestDefinition,
  type Pair,
  type HttpResponse,
} from '../../lib/client/model';
import { executeHttp } from '../../lib/client/http';
import {
  renameRequest,
  loadRequests,
  saveRequest,
  loadFolders,
  loadWorkspaces,
  setActiveWorkspace,
  createWorkspace,
  renameWorkspace,
  duplicateWorkspace,
  deleteWorkspace,
  type Folder,
  type WorkspaceState,
} from '../../lib/client/storage';
import { responseDisplay, sensitiveKey } from '../../lib/client/privacy';
import { RequestHeader } from './RequestHeader';
import { WorkspaceLayout } from './WorkspaceLayout';
import { SavedRequests } from './SavedRequests';
import { SidebarMenu } from './SidebarMenu';
import { RequestAuthEditor } from './RequestAuthEditor';
import { RequestTools } from './RequestTools';
import type { SandboxConsoleEvent } from '../../lib/sandbox';
import { VariableField } from './VariableField';
import { CodeEditor } from './CodeEditor';
import {
  runPreScript,
  runPostScript,
  applyScriptVariables,
  type Assertion,
} from '../../lib/client/scripts';
import { EnvironmentEditor } from './EnvironmentEditor';
import { ContextManager } from './ContextManager';
import { CallioAccount } from './CallioAccount';
import { SharedWorkspaces } from './SharedWorkspaces';
import {
  loadContext,
  saveContext,
  saveSession,
  emptySession,
  prepareRequest,
  migrateRequests,
  responseValue,
  variableKey,
  type Environment,
  type Configuration,
  type Session,
} from '../../lib/client/context';
import './style.css';

function PairEditor({
  rows,
  onChange,
  kind,
}: {
  rows: Pair[];
  onChange: (rows: Pair[]) => void;
  kind: string;
}) {
  const update = (id: string, patch: Partial<Pair>) =>
    onChange(rows.map((row) => (row.id === id ? { ...row, ...patch } : row)));
  return (
    <div className="pairs">
      {rows.length === 0 && <p className="muted">No {kind.toLowerCase()} yet.</p>}
      {rows.map((row, index) => (
        <div className="pair" key={row.id}>
          <input
            type="checkbox"
            aria-label={`Enable ${kind} ${index + 1}`}
            checked={row.enabled}
            onChange={(e) => update(row.id, { enabled: e.target.checked })}
          />
          <VariableField
            aria-label={`${kind} key ${index + 1}`}
            placeholder="Key"
            value={row.key}
            onValueChange={(value) => update(row.id, { key: value })}
          />
          <VariableField
            aria-label={`${kind} value ${index + 1}`}
            placeholder="Value"
            type={row.sensitive ? 'password' : 'text'}
            value={row.value}
            onValueChange={(value) => update(row.id, { value })}
          />
          <button
            title="Remove row"
            aria-label={`Remove ${kind} ${index + 1}`}
            onClick={() => onChange(rows.filter((item) => item.id !== row.id))}
          >
            ×
          </button>
          <label className="sensitive">
            <input
              type="checkbox"
              checked={row.sensitive}
              onChange={(e) => update(row.id, { sensitive: e.target.checked })}
            />
            Sensitive · replace on save
          </label>
        </div>
      ))}
      <button onClick={() => onChange([...rows, pair()])}>
        + Add {kind === 'Params' ? 'parameter' : 'header'}
      </button>
    </div>
  );
}
function App() {
  const saveShortcut = /Mac|iPhone|iPad|iPod/.test(navigator.platform) ? '⌘S' : 'Ctrl+S';
  const requestSaveButton = useRef<HTMLButtonElement>(null);
  const environmentSaveButton = useRef<HTMLButtonElement>(null);
  const requestSaveInFlight = useRef(false);
  type ConsoleEntry = {
    id: string;
    runId: string;
    timestamp: number;
    level: 'log' | 'info' | 'warn' | 'error' | 'debug';
    stage: 'pre-request' | 'post-response';
    message: string;
  };
  const [environmentEditor, setEnvironmentEditor] = useState<{
    environment: Environment;
    rename: boolean;
    instance: string;
  } | null>(null);
  const environmentDirty = useRef(false);
  const [config, setConfig] = useState<Configuration | null>(null);
  const [session, setSession] = useState<Session>(emptySession);
  const runtime = config ? (session.runtimes?.[config.activeId] ?? []) : [];
  const [request, setRequest] = useState<RequestDefinition>(newRequest);
  const [folders, setFolders] = useState<Folder[]>([]);
  const [saved, setSaved] = useState<RequestDefinition[]>([]);
  const [workspaceState, setWorkspaceState] = useState<WorkspaceState | null>(null);
  const [workspaceMenu, setWorkspaceMenu] = useState<'switch' | 'actions' | null>(null);
  const activeWorkspaceId = workspaceState?.activeId ?? '';
  const [baseline, setBaseline] = useState('');
  const [ready, setReady] = useState(false);
  const [tab, setTab] = useState('Params');
  const [expandedScripts, setExpandedScripts] = useState({ pre: false, post: false });
  const [responseTab, setResponseTab] = useState('Body');
  const [result, setResult] = useState<{
    response: HttpResponse;
    request: RequestDefinition;
    executed: RequestDefinition;
    environmentId: string;
  } | null>(null);
  const [assertions, setAssertions] = useState<Assertion[]>([]);
  const [consoleEntries, setConsoleEntries] = useState<ConsoleEntry[]>([]);
  const runIdRef = useRef<string | null>(null);
  const [busy, setBusy] = useState(false);
  const [saving, setSaving] = useState(false);
  const [error, setError] = useState('');
  const [notice, setNotice] = useState('');
  const abort = useRef<AbortController | null>(null);
  const busyRef = useRef(false);
  const sidebarBusy = useRef(false);
  const handledLink = useRef<string | null>(null);
  const dirty = baseline ? JSON.stringify(request) !== baseline : true;
  const pristineDraft =
    !baseline &&
    JSON.stringify({ ...request, id: '', workspaceId: undefined, folderId: null }) ===
      JSON.stringify({ ...newRequest(), id: '', workspaceId: undefined });
  const hasPreScript = !!request.preScript?.trim();
  const hasPostScript = !!request.postScript?.trim();
  const configuredTabs: Record<string, boolean> = {
    Params: request.params.some((row) => row.enabled && !!row.key.trim()),
    Headers: request.headers.some((row) => row.enabled && !!row.key.trim()),
    Body: request.body.mode !== 'none' && !!request.body.text.trim(),
    Auth: !!request.auth && request.auth.type !== 'none',
    Scripts: hasPreScript || hasPostScript,
  };
  const legacyRules =
    request.extractions ??
    config?.profiles
      .filter((profile) => profile.loginRequestId === request.id && profile.type !== 'basic')
      .map((profile) => ({
        path: profile.tokenPath,
        name: `legacy_${profile.id}_token`,
        sensitive: true,
      })) ??
    [];
  useEffect(() => {
    const onKeyDown = (event: KeyboardEvent) => {
      const mac = saveShortcut === '⌘S';
      if (
        event.key.toLowerCase() !== 's' ||
        event.altKey ||
        event.shiftKey ||
        (mac ? !event.metaKey || event.ctrlKey : !event.ctrlKey || event.metaKey)
      )
        return;
      event.preventDefault();
      event.stopPropagation();
      if (event.repeat || event.isComposing) return;
      const button = environmentEditor ? environmentSaveButton.current : requestSaveButton.current;
      if (button && !button.disabled) button.click();
    };
    window.addEventListener('keydown', onKeyDown, true);
    return () => window.removeEventListener('keydown', onKeyDown, true);
  }, [environmentEditor, saveShortcut]);
  useEffect(() => {
    void loadWorkspaces()
      .then(async (workspaceState) => {
        const [rows, [config, session], folders] = await Promise.all([
          loadRequests(),
          loadContext(),
          loadFolders(),
        ]);
        const migrated = migrateRequests(rows, config, session);
        await saveSession(session);
        setSaved(migrated);
        setFolders(folders);
        setWorkspaceState(workspaceState);
        setConfig(config);
        setSession(session);
        setReady(true);
      })
      .catch((error) => setError(String(error)));
    return () => abort.current?.abort();
  }, []);
  function patch(patch: Partial<RequestDefinition>) {
    setRequest((value) => ({ ...value, ...patch }));
    setNotice('');
  }
  const open = useCallback(
    (next: RequestDefinition, isSaved = false) => {
      if (busyRef.current || saving) return false;
      const pristine =
        !baseline &&
        JSON.stringify({ ...request, id: '', workspaceId: undefined, folderId: null }) ===
          JSON.stringify({ ...newRequest(), id: '', workspaceId: undefined });
      if (dirty && !pristine && !confirm('Discard unsaved changes?')) return false;
      setRequest(structuredClone(next));
      setExpandedScripts({ pre: false, post: false });
      setBaseline(isSaved ? JSON.stringify(next) : '');
      setResult(null);
      runIdRef.current = null;
      setConsoleEntries([]);
      setError('');
      setNotice('');
      return true;
    },
    [saving, request, dirty, baseline],
  );
  useEffect(() => {
    if (!ready) return;
    const navigate = () => {
      if (handledLink.current === location.hash || busyRef.current || saving) return;
      const params = new URLSearchParams(location.hash.slice(1));
      const id = params.get('request');
      if (id) {
        const target = saved.find((row) => row.id === id);
        if (!target) {
          setError('This local request link is unavailable on this installation.');
          return;
        }
        if (!open(target, true)) return;
        handledLink.current = location.hash;
        if (target.workspaceId && target.workspaceId !== activeWorkspaceId)
          void setActiveWorkspace(target.workspaceId)
            .then(setWorkspaceState)
            .catch((error: unknown) => setError(String(error)));
      } else if (params.has('folder')) {
        const target = folders.find((folder) => folder.id === params.get('folder'));
        if (!target) setError('This local folder link is unavailable on this installation.');
        else if (target.workspaceId && target.workspaceId !== activeWorkspaceId) {
          if (dirty && !pristineDraft && !confirm('Discard unsaved changes?')) return;
          void setActiveWorkspace(target.workspaceId)
            .then((next) => {
              setWorkspaceState(next);
              setRequest({ ...newRequest(), workspaceId: next.activeId });
              setBaseline('');
              setResult(null);
              handledLink.current = location.hash;
            })
            .catch((error: unknown) => setError(String(error)));
        } else handledLink.current = location.hash;
      }
    };
    navigate();
    window.addEventListener('hashchange', navigate);
    return () => window.removeEventListener('hashchange', navigate);
  }, [ready, saved, folders, saving, busy, open, activeWorkspaceId, dirty, pristineDraft]);
  async function copyLocalLink(type: 'folder' | 'request', id: string) {
    const url = new URL(browser.runtime.getURL('/sidepanel.html'));
    url.hash = new URLSearchParams({ [type]: id }).toString();
    try {
      await navigator.clipboard.writeText(url.href);
      setNotice(
        'Local link copied. It opens only in this Chrome installation with this saved data.',
      );
    } catch {
      setError('Could not copy the local link. Clipboard access is unavailable.');
    }
  }
  async function mutateSidebar(action: () => Promise<void>): Promise<boolean> {
    if (busyRef.current || saving || sidebarBusy.current) return false;
    sidebarBusy.current = true;
    setSaving(true);
    setError('');
    try {
      await action();
      const [rows, nextFolders] = await Promise.all([loadRequests(), loadFolders()]);
      setWorkspaceState(await loadWorkspaces());
      setSaved(config ? migrateRequests(rows, config, session) : rows);
      setFolders(nextFolders);
      const persisted = rows.find((row) => row.id === request.id);
      if (
        (!persisted && saved.some((row) => row.id === request.id)) ||
        (persisted && persisted.workspaceId !== activeWorkspaceId)
      ) {
        setRequest(newRequest());
        setBaseline('');
        setResult(null);
        runIdRef.current = null;
        setConsoleEntries([]);
      } else {
        const folderId = persisted
          ? (persisted.folderId ?? null)
          : nextFolders.some((f) => f.id === request.folderId)
            ? request.folderId!
            : null;
        const renamed =
          persisted && saved.find((row) => row.id === request.id)?.name !== persisted.name;
        const patch = {
          folderId,
          workspaceId: persisted?.workspaceId ?? activeWorkspaceId,
          ...(persisted ? { revision: persisted.revision } : {}),
          ...(renamed ? { name: persisted.name } : {}),
        };
        setRequest((value) => ({ ...value, ...patch }));
        if (baseline) setBaseline(JSON.stringify({ ...JSON.parse(baseline), ...patch }));
      }
      return true;
    } catch (error) {
      setError(error instanceof Error ? error.message : 'Could not update saved items.');
      return false;
    } finally {
      sidebarBusy.current = false;
      setSaving(false);
    }
  }
  function editEnvironment(environment: Environment, rename = false) {
    if (
      environmentEditor &&
      environmentDirty.current &&
      !confirm('Discard unsaved environment changes?')
    )
      return;
    environmentDirty.current = false;
    setEnvironmentEditor({ environment, rename, instance: crypto.randomUUID() });
  }
  function closeEnvironment() {
    if (environmentDirty.current && !confirm('Discard unsaved environment changes?')) return;
    setEnvironmentEditor(null);
    environmentDirty.current = false;
  }
  function uniqueEnvironmentName(base: string) {
    let name = base,
      suffix = 2;
    while (config?.environments.some((env) => env.name.toLowerCase() === name.toLowerCase()))
      name = `${base} ${suffix++}`;
    return name;
  }
  async function persistEnvironmentConfiguration(
    next: Configuration,
    secrets: Session,
  ): Promise<boolean> {
    setSaving(true);
    setError('');
    try {
      await saveContext(next, secrets);
      setConfig(next);
      setSession(secrets);
      return true;
    } catch {
      setError('Could not save environment settings. Your edits are retained.');
      return false;
    } finally {
      setSaving(false);
    }
  }
  function parseKeyScope(key: string): string {
    const parsed: unknown = JSON.parse(key);
    return Array.isArray(parsed) && typeof parsed[0] === 'string' ? parsed[0] : '';
  }
  function keyBelongsToEnvironment(key: string, id: string): boolean {
    return parseKeyScope(key) === id;
  }
  async function saveEnvironment(
    environment: Environment,
    secrets: Record<string, string>,
  ): Promise<boolean> {
    if (!config) return false;
    const nextSession = { ...session, variables: { ...session.variables } };
    for (const key of Object.keys(nextSession.variables))
      if (keyBelongsToEnvironment(key, environment.id)) delete nextSession.variables[key];
    const clean = structuredClone(environment);
    for (const row of clean.variables)
      if (row.sensitive || sensitiveKey(row.key)) {
        row.sensitive = true;
        row.value = '';
        if (secrets[row.id] !== undefined)
          nextSession.variables[variableKey(environment.id, row.id)] = secrets[row.id]!;
      }
    const environments = config.environments.some((env) => env.id === clean.id)
      ? config.environments.map((env) => (env.id === clean.id ? clean : env))
      : [...config.environments, clean];
    return persistEnvironmentConfiguration(
      { ...config, environments, activeId: clean.id },
      nextSession,
    );
  }
  async function setDefaultEnvironment(environment: Environment) {
    if (
      !config ||
      config.defaultId === environment.id ||
      !config.environments.some((row) => row.id === environment.id)
    )
      return;
    await persistEnvironmentConfiguration({ ...config, defaultId: environment.id }, session);
  }
  async function duplicateEnvironment(environment: Environment) {
    if (!config) return;
    const copy = {
      ...structuredClone(environment),
      id: crypto.randomUUID(),
      name: uniqueEnvironmentName(`${environment.name} Copy`),
      variables: environment.variables.map((row) => ({
        ...row,
        id: crypto.randomUUID(),
        value: row.sensitive || sensitiveKey(row.key) ? '' : row.value,
      })),
    };
    await persistEnvironmentConfiguration(
      { ...config, environments: [...config.environments, copy], activeId: copy.id },
      session,
    );
  }
  async function deleteEnvironment(environment: Environment) {
    if (!config || config.environments.length === 1) return;
    if (
      !confirm(
        `Delete environment “${environment.name}” and its session credentials? Unsaved edits to this environment will be discarded.`,
      )
    )
      return;
    const environments = config.environments.filter((env) => env.id !== environment.id);
    const next = structuredClone(session);
    for (const key of Object.keys(next.credentials))
      if (keyBelongsToEnvironment(key, environment.id)) delete next.credentials[key];
    for (const row of next.runtimes?.[environment.id] ?? [])
      delete next.variables[variableKey('runtime', row.id)];
    if (next.runtimes) delete next.runtimes[environment.id];
    for (const key of Object.keys(next.requestOverrides ?? {}))
      if (keyBelongsToEnvironment(key, environment.id)) delete next.requestOverrides![key];
    for (const key of Object.keys(next.variables)) {
      const scope = parseKeyScope(key);
      if (scope === environment.id || scope.startsWith(`override:${environment.id}:`))
        delete next.variables[key];
    }
    if (
      await persistEnvironmentConfiguration(
        {
          ...config,
          environments,
          activeId: config.activeId === environment.id ? environments[0]!.id : config.activeId,
          defaultId: config.defaultId === environment.id ? environments[0]!.id : config.defaultId,
        },
        next,
      )
    ) {
      if (environmentEditor?.environment.id === environment.id) {
        setEnvironmentEditor(null);
        environmentDirty.current = false;
      }
    }
  }
  async function clearSession() {
    if (!confirm('Clear all Phase 2 session secrets and runtime variables?')) return false;
    try {
      const empty = emptySession();
      await saveSession(empty);
      setSession(empty);
      setResult(null);
      setNotice('Session cleared.');
      return true;
    } catch {
      setError('Could not clear session storage.');
      return false;
    }
  }
  async function send() {
    if (busyRef.current) return;
    setError('');
    setNotice('');
    setResult(null);
    setAssertions([]);
    const runId = crypto.randomUUID();
    runIdRef.current = runId;
    setConsoleEntries([]);
    let scriptStage: ConsoleEntry['stage'] | null = null;
    const capture = (stage: ConsoleEntry['stage']) => (event: SandboxConsoleEvent) => {
      if (runIdRef.current !== runId) return;
      if (event.clear) {
        setConsoleEntries([]);
        return;
      }
      if (!event.level || event.message === undefined) return;
      setConsoleEntries((entries) => [
        ...entries,
        {
          id: crypto.randomUUID(),
          runId,
          timestamp: event.timestamp ?? Date.now(),
          level: event.level!,
          stage,
          message: event.message!,
        },
      ]);
    };
    if (!config) {
      setError('Settings are not loaded.');
      return;
    }
    let snapshot = structuredClone(request);
    const environmentId = config.activeId;
    const controller = new AbortController();
    abort.current = controller;
    busyRef.current = true;
    setBusy(true);
    try {
      if (!request.preScript?.trim()) snapshot = prepareRequest(request, config, session, runtime);
      const url = requestUrl(snapshot, !!request.preScript?.trim());
      if (/\{\{|%7b%7b/i.test(url.hostname))
        throw new Error('Resolve the request host before running a pre-request script.');
      // Request directly in the click handler, before any await, preserving user activation.
      const access = browser.permissions.request({ origins: [hostPattern(url)] });
      if (!(await access))
        throw new Error('Host permission denied. Allow access to this host to send the request.');
      if (controller.signal.aborted) throw new Error('Request cancelled.');
      let currentSession = session;
      if (request.preScript?.trim()) {
        scriptStage = 'pre-request';
        const pre = await runPreScript(
          request.preScript,
          request,
          config,
          currentSession,
          capture('pre-request'),
        );
        scriptStage = null;
        currentSession = applyScriptVariables(
          currentSession,
          environmentId,
          pre.variables,
          pre.unset,
        );
        snapshot = prepareRequest(
          pre.request,
          config,
          currentSession,
          currentSession.runtimes?.[environmentId] ?? [],
        );
        if (requestUrl(snapshot).origin !== url.origin)
          throw new Error('Pre-request scripts cannot change the request host.');
      }
      await saveContext(config, currentSession);
      setSession(currentSession);
      if (controller.signal.aborted) throw new Error('Request cancelled.');
      const response = await executeHttp(snapshot, controller.signal);
      const secrets = Object.values(currentSession.variables).concat(
        Object.values(currentSession.credentials).flatMap((c) => Object.values(c).filter(Boolean)),
      );
      const collectSecret = (value: unknown) => {
        const text = typeof value === 'string' ? value : JSON.stringify(value);
        if (text) secrets.push(text);
        if (value && typeof value === 'object') Object.values(value).forEach(collectSecret);
      };
      // Include leaves so pretty-printing an extracted object cannot reveal its values.
      for (const text of Object.values(currentSession.variables)) {
        try {
          const value: unknown = JSON.parse(text);
          if (value && typeof value === 'object') collectSecret(value);
        } catch {
          /* Ordinary string secret. */
        }
      }
      // Saved legacy rules no longer write variables, but their explicit sensitive
      // paths still protect echoed response content.
      for (const rule of legacyRules)
        if (rule.sensitive || sensitiveKey(rule.name)) {
          try {
            collectSecret(responseValue(response.json, rule.path.trim()));
          } catch {
            /* A missing legacy path has no value to mask. */
          }
        }
      setResult({
        response,
        executed: snapshot,
        environmentId,
        request: {
          ...snapshot,
          headers: [
            ...snapshot.headers,
            ...secrets.map((value) => ({ ...pair(), value, sensitive: true })),
          ],
        },
      });
      setResponseTab('Body');
      if (request.postScript?.trim()) {
        scriptStage = 'post-response';
        const post = await runPostScript(
          request.postScript,
          response,
          request,
          config,
          currentSession,
          capture('post-response'),
        );
        scriptStage = null;
        currentSession = applyScriptVariables(
          currentSession,
          environmentId,
          post.variables,
          post.unset,
        );
        await saveSession(currentSession);
        setSession(currentSession);
        setAssertions(post.assertions);
      }
    } catch (error) {
      if (scriptStage) {
        capture(scriptStage)({
          level: 'error',
          message: error instanceof Error ? error.message : String(error),
          timestamp: Date.now(),
        });
        setResponseTab('Console');
      }
      setError(
        responseDisplay(error instanceof Error ? error.message : 'Request failed.', snapshot),
      );
    } finally {
      busyRef.current = false;
      setBusy(false);
      abort.current = null;
    }
  }
  async function renameCurrentRequest(name: string): Promise<boolean> {
    if (!saved.some((row) => row.id === request.id)) {
      patch({ name });
      return true;
    }
    return mutateSidebar(() => renameRequest(request.id, name));
  }
  async function changeWorkspace(id: string) {
    if (!workspaceState || id === workspaceState.activeId || busy || saving) return;
    if (dirty && !pristineDraft && !confirm('Discard unsaved changes?')) return;
    try {
      setWorkspaceState(await setActiveWorkspace(id));
      setRequest({ ...newRequest(), workspaceId: id });
      setBaseline('');
      setResult(null);
      setConsoleEntries([]);
      setAssertions([]);
      setError('');
    } catch (error) {
      setError(String(error));
    }
  }
  async function workspaceAction(action: () => Promise<WorkspaceState>) {
    if (busy || saving) return;
    if (dirty && !pristineDraft && !confirm('Discard unsaved changes?')) return;
    try {
      setSaving(true);
      const next = await action();
      const [rows, nextFolders, [, freshSession]] = await Promise.all([
        loadRequests(),
        loadFolders(),
        loadContext(),
      ]);
      setWorkspaceState(next);
      setSaved(config ? migrateRequests(rows, config, freshSession) : rows);
      setFolders(nextFolders);
      setSession(freshSession);
      setRequest({ ...newRequest(), workspaceId: next.activeId });
      setBaseline('');
      setResult(null);
      setConsoleEntries([]);
      setAssertions([]);
      setError('');
    } catch (error) {
      // A local write may have completed before a later session write failed.
      try {
        const [next, rows, nextFolders, [, freshSession]] = await Promise.all([
          loadWorkspaces(),
          loadRequests(),
          loadFolders(),
          loadContext(),
        ]);
        setWorkspaceState(next);
        setSaved(config ? migrateRequests(rows, config, freshSession) : rows);
        setFolders(nextFolders);
        setSession(freshSession);
      } catch {
        /* Preserve the original error. */
      }
      setError(String(error));
    } finally {
      setSaving(false);
    }
  }
  async function renameActiveWorkspace(name: string) {
    if (!workspaceState || busy || saving) return;
    try {
      setWorkspaceState(await renameWorkspace(workspaceState.activeId, name));
      setError('');
    } catch (error) {
      setError(String(error));
    }
  }
  async function save(name?: string) {
    if (!ready || busyRef.current || saving || requestSaveInFlight.current) return;
    requestSaveInFlight.current = true;
    const snapshot = name === undefined ? request : { ...request, name };
    if (name !== undefined) patch({ name });
    setSaving(true);
    setError('');
    try {
      if (!snapshot.name.trim()) throw new Error('Give the request a name.');
      // URLs may begin with a variable; saving validates their template form.
      if (config) await saveContext(config, session);
      const rows = await saveRequest({
        ...snapshot,
        workspaceId: snapshot.workspaceId ?? activeWorkspaceId,
      });
      setSaved(config ? migrateRequests(rows, config, session) : rows);
      const persisted = rows.find((row) => row.id === snapshot.id);
      const savedSnapshot = { ...snapshot, revision: persisted?.revision };
      setRequest(savedSnapshot);
      setBaseline(JSON.stringify(savedSnapshot));
      setNotice('');
    } catch (error) {
      setError(error instanceof Error ? error.message : 'Could not save request.');
    } finally {
      requestSaveInFlight.current = false;
      setSaving(false);
    }
  }
  const display = result
    ? responseDisplay(
        responseTab === 'Headers'
          ? JSON.stringify(result.response.headers, null, 2)
          : result.response.isJson
            ? JSON.stringify(result.response.json, null, 2)
            : result.response.text,
        result.request,
      )
    : '';
  return (
    <div className="app">
      <header className="app-header">
        <h1>
          Callio<span>API CLIENT</span>
        </h1>
        {workspaceState && (
          <div className="header-workspace">
            <SidebarMenu
              label="Switch workspace"
              icon={
                <span className="workspace-name">
                  {workspaceState.workspaces.find((w) => w.id === workspaceState.activeId)?.name}
                </span>
              }
              actions={workspaceState.workspaces.map((w) => ({
                label: w.name,
                run: () => {
                  void changeWorkspace(w.id);
                },
              }))}
              disabled={busy || saving}
              open={workspaceMenu === 'switch'}
              onToggle={() => setWorkspaceMenu(workspaceMenu === 'switch' ? null : 'switch')}
              onClose={() => setWorkspaceMenu(null)}
              className="workspace-switch"
            />
            <SidebarMenu
              label="Workspace actions"
              actions={[
                {
                  label: 'New',
                  run: () => {
                    void workspaceAction(() => createWorkspace());
                  },
                },
                {
                  label: 'Rename',
                  run: () => {
                    const name = prompt(
                      'Workspace name',
                      workspaceState.workspaces.find((w) => w.id === workspaceState.activeId)?.name,
                    );
                    if (name !== null) void renameActiveWorkspace(name);
                  },
                },
                {
                  label: 'Duplicate',
                  run: () => {
                    void workspaceAction(() => duplicateWorkspace(workspaceState.activeId));
                  },
                },
                'separator',
                {
                  label: 'Delete',
                  danger: true,
                  disabled: workspaceState.workspaces.length === 1,
                  run: () => {
                    const id = workspaceState.activeId;
                    const count = saved.filter((r) => r.workspaceId === id).length;
                    const folderCount = folders.filter((f) => f.workspaceId === id).length;
                    if (
                      confirm(
                        `Delete this workspace, ${folderCount} folder(s) and ${count} request(s)? This cannot be undone.`,
                      )
                    )
                      void workspaceAction(() => deleteWorkspace(id));
                  },
                },
              ]}
              disabled={busy || saving}
              open={workspaceMenu === 'actions'}
              onToggle={() => setWorkspaceMenu(workspaceMenu === 'actions' ? null : 'actions')}
              onClose={() => setWorkspaceMenu(null)}
            />
          </div>
        )}
      </header>
      <CallioAccount />
      <SharedWorkspaces
        localRequest={request}
        onOpenLocalCopy={(copy) => {
          open({ ...copy, workspaceId: activeWorkspaceId });
        }}
      />
      <WorkspaceLayout
        hidden={false}
        sidebar={(collapseControl) => (
          <SavedRequests
            workspaces={workspaceState?.workspaces ?? []}
            activeWorkspaceId={activeWorkspaceId}
            collapseControl={collapseControl}
            environmentControls={
              config && (
                <fieldset className="sidebar-environment-controls" disabled={busy || saving}>
                  <ContextManager
                    config={config}
                    onSelect={(id) => {
                      void persistEnvironmentConfiguration({ ...config, activeId: id }, session);
                    }}
                    onNew={() =>
                      editEnvironment(
                        {
                          id: crypto.randomUUID(),
                          name: uniqueEnvironmentName('New environment'),
                          variables: [],
                        },
                        true,
                      )
                    }
                    onEdit={(environment) => editEnvironment(environment)}
                  />
                </fieldset>
              )
            }
            requests={saved.filter((r) => r.workspaceId === activeWorkspaceId)}
            folders={folders.filter((f) => f.workspaceId === activeWorkspaceId)}
            currentId={request.id}
            disabled={busy || saving || !!environmentEditor}
            ready={ready}
            onOpen={(row) => open(row, true)}
            onCreate={(folderId) => {
              open({ ...newRequest(), folderId, workspaceId: activeWorkspaceId });
            }}
            onMutation={mutateSidebar}
            onCopyLink={(type, id) => {
              void copyLocalLink(type, id);
            }}
          />
        )}
      >
        <main>
          {environmentEditor && config && (
            <div className="central-environment-editor">
              <EnvironmentEditor
                key={environmentEditor.instance}
                environment={environmentEditor.environment}
                config={config}
                session={session}
                renameInitially={environmentEditor.rename}
                saving={saving}
                onDirty={(dirty) => {
                  environmentDirty.current = dirty;
                }}
                onSave={saveEnvironment}
                saveButtonRef={environmentSaveButton}
                saveShortcut={saveShortcut}
                onClose={closeEnvironment}
                onClearSession={clearSession}
                onSetDefault={(environment) => {
                  void setDefaultEnvironment(environment);
                }}
                onDuplicate={(environment) => {
                  void duplicateEnvironment(environment);
                }}
                onDelete={(environment) => {
                  void deleteEnvironment(environment);
                }}
              />
            </div>
          )}
          <div hidden={!!environmentEditor}>
            <RequestTools
              request={request}
              config={config}
              session={session}
              lastExecuted={
                result?.executed.id === request.id && result.environmentId === config?.activeId
                  ? result.executed
                  : null
              }
              setSession={setSession}
              disabled={busy || saving}
            >
              <section className="request-editor" aria-label="Request editor">
                <RequestHeader
                  key={request.id}
                  request={request}
                  folders={folders}
                  isSaved={saved.some((row) => row.id === request.id)}
                  dirty={dirty}
                  disabled={!ready || busy || saving}
                  saving={saving}
                  onRename={renameCurrentRequest}
                  onSave={(name) => {
                    void save(name);
                  }}
                  saveButtonRef={requestSaveButton}
                  saveShortcut={saveShortcut}
                  onCopyLink={() => {
                    void copyLocalLink('request', request.id);
                  }}
                />
                <div className="request-editor-main">
                  <fieldset disabled={busy || saving}>
                    <div className="request-line">
                      <select
                        aria-label="HTTP method"
                        value={request.method}
                        onChange={(e) =>
                          patch({ method: e.target.value as RequestDefinition['method'] })
                        }
                      >
                        {methods.map((method) => (
                          <option key={method}>{method}</option>
                        ))}
                      </select>
                      <VariableField
                        aria-label="Request URL"
                        type="url"
                        placeholder="https://api.example.com/resource"
                        value={request.url}
                        onValueChange={(value) => patch({ url: value })}
                      />
                    </div>
                  </fieldset>
                  <div className="send-line">
                    <span className="muted">30s timeout · cookies omitted</span>
                    {busy ? (
                      <button className="primary" onClick={() => abort.current?.abort()}>
                        Cancel request
                      </button>
                    ) : (
                      <button
                        className="primary"
                        disabled={saving || !ready}
                        onClick={() => {
                          void send();
                        }}
                      >
                        Send request →
                      </button>
                    )}
                  </div>
                  <div className="tabs" role="tablist" aria-label="Request configuration">
                    {['Params', 'Headers', 'Body', 'Auth', 'Scripts'].map((name) => (
                      <button
                        role="tab"
                        id={`request-tab-${name}`}
                        aria-controls="request-panel"
                        aria-selected={tab === name}
                        key={name}
                        onClick={() => setTab(name)}
                      >
                        {name}
                        {configuredTabs[name] && (
                          <span className="content-dot" aria-hidden="true" />
                        )}
                      </button>
                    ))}
                  </div>
                  {legacyRules.length > 0 && tab !== 'Scripts' && (
                    <p className="message" role="status">
                      This request has retired extraction rules that no longer run. See Scripts for
                      migration details.
                    </p>
                  )}
                  <fieldset
                    disabled={busy || saving}
                    id="request-panel"
                    role="tabpanel"
                    aria-labelledby={`request-tab-${tab}`}
                  >
                    {tab === 'Auth' && config && (
                      <RequestAuthEditor
                        request={request}
                        environment={config.activeId}
                        session={session}
                        setSession={setSession}
                        onChange={(auth) => patch({ auth, authProfileId: undefined })}
                      />
                    )}
                    {tab === 'Scripts' && (
                      <div className="script-sections">
                        {legacyRules.length > 0 && (
                          <p className="message" role="status">
                            Legacy extraction rules are retained but no longer run. Move them to a
                            Post-response script:{' '}
                            {legacyRules
                              .map(
                                (rule) =>
                                  `${rule.path} → ${rule.name}${rule.sensitive ? ' (sensitive)' : ''}`,
                              )
                              .join(', ')}
                            .
                          </p>
                        )}
                        {(
                          [
                            {
                              key: 'pre',
                              title: 'Pre-request',
                              field: 'preScript',
                              configured: hasPreScript,
                            },
                            {
                              key: 'post',
                              title: 'Post-response',
                              field: 'postScript',
                              configured: hasPostScript,
                            },
                          ] as const
                        ).map(({ key, title, field, configured }) => (
                          <div className="script-section" key={key}>
                            <button
                              type="button"
                              className="script-section-toggle"
                              aria-expanded={expandedScripts[key]}
                              aria-controls={`script-editor-${key}`}
                              onClick={() =>
                                setExpandedScripts((value) => ({ ...value, [key]: !value[key] }))
                              }
                            >
                              <span className="script-chevron" aria-hidden="true">
                                ▸
                              </span>
                              <span>{title}</span>
                              {configured && <span className="content-dot" aria-hidden="true" />}
                            </button>
                            <div id={`script-editor-${key}`} hidden={!expandedScripts[key]}>
                              <CodeEditor
                                aria-label={`${title} script`}
                                language="javascript"
                                scriptStage={key}
                                multiline
                                value={request[field] ?? ''}
                                onChange={(value) => patch({ [field]: value })}
                              />
                            </div>
                          </div>
                        ))}
                      </div>
                    )}
                    {tab === 'Params' && (
                      <PairEditor
                        kind="Params"
                        rows={request.params}
                        onChange={(params) => patch({ params })}
                      />
                    )}
                    {tab === 'Headers' && (
                      <PairEditor
                        kind="Headers"
                        rows={request.headers}
                        onChange={(headers) => patch({ headers })}
                      />
                    )}
                    {tab === 'Body' && (
                      <div className="body-editor">
                        <label className="field">
                          Body type
                          <select
                            value={request.body.mode}
                            onChange={(e) =>
                              patch({
                                body: {
                                  ...request.body,
                                  mode: e.target.value as RequestDefinition['body']['mode'],
                                },
                              })
                            }
                          >
                            <option value="none">None</option>
                            <option value="json">JSON</option>
                            <option value="raw">Raw text</option>
                          </select>
                        </label>
                        {request.body.mode !== 'none' && (
                          <CodeEditor
                            multiline
                            variableAware
                            language={request.body.mode === 'json' ? 'json' : 'plain'}
                            aria-label="Request body"
                            placeholder={
                              request.body.mode === 'json'
                                ? '{"message": "Hello from Callio"}'
                                : 'Request text'
                            }
                            value={request.body.text}
                            onChange={(value) => patch({ body: { ...request.body, text: value } })}
                          />
                        )}
                        {['GET', 'HEAD'].includes(request.method) && (
                          <p className="muted">
                            {request.method} requests are sent without a body.
                          </p>
                        )}
                      </div>
                    )}
                  </fieldset>
                </div>
              </section>
              {error && (
                <p className="message error" role="alert">
                  {error}
                </p>
              )}
              {notice && (
                <p className="message" role="status">
                  {notice}
                </p>
              )}
              <section aria-label="Response" aria-busy={busy}>
                {assertions.length > 0 && (
                  <div aria-label="Script assertions">
                    <h3>Assertions</h3>
                    {assertions.map((row, index) => (
                      <p key={index} className={row.passed ? 'good' : 'bad'}>
                        {row.passed ? 'PASS' : 'FAIL'}: {row.name}
                        {row.message ? ` — ${row.message}` : ''}
                      </p>
                    ))}
                  </div>
                )}
                <div className="section-title">
                  <h2>Response</h2>
                  {result && responseTab !== 'Console' && (
                    <button
                      onClick={() => {
                        void navigator.clipboard.writeText(display).then(
                          () => setNotice('Redacted response copied.'),
                          () =>
                            setError(
                              'Clipboard unavailable. Select and copy the displayed response.',
                            ),
                        );
                      }}
                    >
                      Copy
                    </button>
                  )}
                </div>
                {busy && (
                  <p role="status" className="muted">
                    Sending request…
                  </p>
                )}
                {result && (
                  <>
                    <div className="metrics">
                      <strong className={result.response.status >= 400 ? 'bad' : 'good'}>
                        {result.response.status} {result.response.statusText}
                      </strong>
                      <span>{Math.round(result.response.duration)} ms</span>
                      <span>{result.response.size.toLocaleString()} B</span>
                    </div>
                    {result.response.warning && (
                      <p className="message">{result.response.warning}</p>
                    )}
                  </>
                )}
                <div className="tabs" role="tablist" aria-label="Response format">
                  {['Body', 'Headers', 'Console'].map((name) => (
                    <button
                      role="tab"
                      id={`response-tab-${name}`}
                      aria-controls="response-panel"
                      aria-selected={responseTab === name}
                      key={name}
                      onClick={() => setResponseTab(name)}
                    >
                      {name}
                    </button>
                  ))}
                </div>
                {responseTab === 'Console' ? (
                  <div
                    id="response-panel"
                    role="tabpanel"
                    aria-labelledby="response-tab-Console"
                    className="script-console"
                  >
                    <div className="script-console-actions">
                      <button
                        type="button"
                        className="icon-button script-console-clear"
                        aria-label="Clear Console"
                        title="Clear Console"
                        onClick={() => setConsoleEntries([])}
                        disabled={!consoleEntries.length}
                      >
                        <svg viewBox="0 0 24 24" aria-hidden="true" fill="none">
                          <path d="M4 7h16M10 4h4m-8 3 1 13h10l1-13M10 10v7m4-7v7" />
                        </svg>
                      </button>
                    </div>
                    <div className="script-console-output" aria-live="polite">
                      {consoleEntries.length ? (
                        consoleEntries.map((entry) => (
                          <div
                            className={`script-console-entry level-${entry.level}`}
                            key={entry.id}
                          >
                            <div className="script-console-meta">
                              <time dateTime={new Date(entry.timestamp).toISOString()}>
                                {new Date(entry.timestamp).toLocaleTimeString()}
                              </time>
                              <span>{entry.stage}</span>
                              <span className="script-console-severity">
                                {(entry.level === 'warn' || entry.level === 'error') && (
                                  <span aria-hidden="true">
                                    {entry.level === 'warn' ? '⚠' : '●'}
                                  </span>
                                )}
                                {entry.level}
                              </span>
                            </div>
                            <pre className="script-console-message">{entry.message}</pre>
                          </div>
                        ))
                      ) : (
                        <p className="muted">No script output for this request.</p>
                      )}
                    </div>
                  </div>
                ) : !result ? (
                  <div
                    id="response-panel"
                    role="tabpanel"
                    aria-labelledby={`response-tab-${responseTab}`}
                    className="empty"
                  >
                    <strong>Ready when you are</strong>
                    <p>Send a request to inspect its response.</p>
                  </div>
                ) : (
                  <>
                    <pre
                      id="response-panel"
                      role="tabpanel"
                      aria-labelledby={`response-tab-${responseTab}`}
                    >
                      {display || '(empty response)'}
                    </pre>
                    <p className="muted privacy">
                      Recognizable secrets are redacted in this view and in copied text. Responses
                      are never saved.
                    </p>
                  </>
                )}
              </section>
            </RequestTools>
          </div>
        </main>
      </WorkspaceLayout>
    </div>
  );
}
createRoot(document.getElementById('root')!).render(<App />);
