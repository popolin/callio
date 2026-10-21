import React, { useEffect, useRef, useState } from 'react';
import { createRoot } from 'react-dom/client';
import { methods, newRequest, pair, requestUrl, hostPattern, type RequestDefinition, type Pair, type HttpResponse } from '../../lib/client/model';
import { executeHttp } from '../../lib/client/http';
import { renameRequest, loadRequests, saveRequest, loadFolders, type Folder } from '../../lib/client/storage';
import { responseDisplay, sensitiveKey } from '../../lib/client/privacy';
import { RequestHeader } from './RequestHeader';
import { WorkspaceLayout } from './WorkspaceLayout';
import { SavedRequests } from './SavedRequests';
import { RequestAuthEditor, ExtractionEditor } from './RequestAuthEditor';
import { RequestTools } from './RequestTools';
import { EnvironmentEditor } from './EnvironmentEditor';
import { ContextManager } from './ContextManager';
import { loadContext, saveContext, saveSession, emptySession, prepareRequest, extractVariables, migrateRequests, responseValue, variableKey, type Environment, type Configuration, type Session } from '../../lib/client/context';
import './style.css';

function PairEditor({ rows, onChange, kind }: { rows: Pair[]; onChange: (rows: Pair[]) => void; kind: string }) {
  const update = (id: string, patch: Partial<Pair>) => onChange(rows.map(row => row.id === id ? { ...row, ...patch } : row));
  return <div className="pairs">
    {rows.length === 0 && <p className="muted">No {kind.toLowerCase()} yet.</p>}
    {rows.map((row, index) => <div className="pair" key={row.id}>
      <input type="checkbox" aria-label={`Enable ${kind} ${index + 1}`} checked={row.enabled} onChange={e => update(row.id, { enabled: e.target.checked })} />
      <input aria-label={`${kind} key ${index + 1}`} placeholder="Key" value={row.key} onChange={e => update(row.id, { key: e.target.value })} />
      <input aria-label={`${kind} value ${index + 1}`} placeholder="Value" type={row.sensitive ? 'password' : 'text'} value={row.value} onChange={e => update(row.id, { value: e.target.value })} />
      <button title="Remove row" aria-label={`Remove ${kind} ${index + 1}`} onClick={() => onChange(rows.filter(item => item.id !== row.id))}>×</button>
      <label className="sensitive"><input type="checkbox" checked={row.sensitive} onChange={e => update(row.id, { sensitive: e.target.checked })} />Sensitive · replace on save</label>
    </div>)}
    <button onClick={() => onChange([...rows, pair()])}>+ Add {kind === 'Params' ? 'parameter' : 'header'}</button>
  </div>;
}
function App() {
  const [environmentEditor, setEnvironmentEditor] = useState<{ environment: Environment; rename: boolean; instance: string } | null>(null);
  const environmentDirty = useRef(false);
  const [config, setConfig] = useState<Configuration | null>(null);
  const [session, setSession] = useState<Session>(emptySession);
  const runtime = config ? session.runtimes?.[config.activeId] ?? [] : [];
  const [request, setRequest] = useState<RequestDefinition>(newRequest);
  const [folders, setFolders] = useState<Folder[]>([]);
  const [saved, setSaved] = useState<RequestDefinition[]>([]);
  const [baseline, setBaseline] = useState('');
  const [ready, setReady] = useState(false);
  const [tab, setTab] = useState('Params');
  const [responseTab, setResponseTab] = useState('Body');
  const [result, setResult] = useState<{ response: HttpResponse; request: RequestDefinition } | null>(null);
  const [busy, setBusy] = useState(false);
  const [saving, setSaving] = useState(false);
  const [error, setError] = useState('');
  const [notice, setNotice] = useState('');
  const abort = useRef<AbortController | null>(null);
  const busyRef = useRef(false);
  const sidebarBusy = useRef(false);
  const handledLink = useRef<string | null>(null);
  const dirty = baseline ? JSON.stringify(request) !== baseline : true;
  useEffect(() => {
    void Promise.all([loadRequests(), loadContext(), loadFolders()]).then(async ([rows, [config, session], folders]) => { const migrated = migrateRequests(rows, config, session); await saveSession(session); setSaved(migrated); setFolders(folders); setConfig(config); setSession(session); setReady(true); }).catch(error => setError(String(error)));
    return () => abort.current?.abort();
  }, []);
  function patch(patch: Partial<RequestDefinition>) { setRequest(value => ({ ...value, ...patch })); setNotice(''); }
  function open(next: RequestDefinition, isSaved = false) {
    if (busyRef.current || saving) return false;
    const initial = newRequest();
    const pristine = JSON.stringify({ ...request, id: '' }) === JSON.stringify({ ...initial, id: '' });
    if (dirty && !pristine && !confirm('Discard unsaved changes?')) return false;
    setRequest(structuredClone(next)); setBaseline(isSaved ? JSON.stringify(next) : ''); setResult(null); setError(''); setNotice('');
    return true;
  }
  useEffect(() => {
    if (!ready) return;
    const navigate = () => {
      if (handledLink.current === location.hash || busyRef.current || saving) return;
      handledLink.current = location.hash;
      const params = new URLSearchParams(location.hash.slice(1));
      const id = params.get('request');
      if (id) {
        const target = saved.find(row => row.id === id);
        if (!target) { setError('This local request link is unavailable on this installation.'); return; }
        open(target, true);
      } else if (params.has('folder')) {
        if (!folders.some(folder => folder.id === params.get('folder'))) setError('This local folder link is unavailable on this installation.');
      }
    };
    navigate(); window.addEventListener('hashchange', navigate);
    return () => window.removeEventListener('hashchange', navigate);
  }, [ready, saved, folders, request, baseline, saving, busy]);
  async function copyLocalLink(type: 'folder' | 'request', id: string) {
    const url = new URL(browser.runtime.getURL('/sidepanel.html'));
    url.hash = new URLSearchParams({ [type]: id }).toString();
    try { await navigator.clipboard.writeText(url.href); setNotice('Local link copied. It opens only in this Chrome installation with this saved data.'); }
    catch { setError('Could not copy the local link. Clipboard access is unavailable.'); }
  }
  async function mutateSidebar(action: () => Promise<void>): Promise<boolean> {
    if (busyRef.current || saving || sidebarBusy.current) return false;
    sidebarBusy.current = true;
    setSaving(true); setError('');
    try {
      await action();
      const [rows, nextFolders] = await Promise.all([loadRequests(), loadFolders()]);
      setSaved(config ? migrateRequests(rows, config, session) : rows); setFolders(nextFolders);
      const persisted = rows.find(row => row.id === request.id);
      if (!persisted && saved.some(row => row.id === request.id)) {
        setRequest(newRequest()); setBaseline(''); setResult(null);
      } else {
        const folderId = persisted ? persisted.folderId ?? null : nextFolders.some(f => f.id === request.folderId) ? request.folderId! : null;
        const renamed = persisted && saved.find(row => row.id === request.id)?.name !== persisted.name;
        const patch = { folderId, ...(renamed ? { name: persisted.name } : {}) };
        setRequest(value => ({ ...value, ...patch }));
        if (baseline) setBaseline(JSON.stringify({ ...JSON.parse(baseline), ...patch }));
      }
      return true;
    } catch (error) { setError(error instanceof Error ? error.message : 'Could not update saved items.'); return false; }
    finally { sidebarBusy.current = false; setSaving(false); }
  }
  function editEnvironment(environment: Environment, rename = false) {
    if (environmentEditor && environmentDirty.current && !confirm('Discard unsaved environment changes?')) return;
    environmentDirty.current = false;
    setEnvironmentEditor({ environment, rename, instance: crypto.randomUUID() });
  }
  function closeEnvironment() {
    if (environmentDirty.current && !confirm('Discard unsaved environment changes?')) return;
    setEnvironmentEditor(null); environmentDirty.current = false;
  }
  function uniqueEnvironmentName(base: string) {
    let name = base, suffix = 2;
    while (config?.environments.some(env => env.name.toLowerCase() === name.toLowerCase())) name = `${base} ${suffix++}`;
    return name;
  }
  async function persistEnvironmentConfiguration(next: Configuration, secrets: Session): Promise<boolean> {
    setSaving(true); setError('');
    try { await saveContext(next, secrets); setConfig(next); setSession(secrets); return true; }
    catch { setError('Could not save environment settings. Your edits are retained.'); return false; }
    finally { setSaving(false); }
  }
  async function saveEnvironment(environment: Environment, secrets: Record<string, string>): Promise<boolean> {
    if (!config) return false;
    const nextSession = { ...session, variables: { ...session.variables } };
    for (const key of Object.keys(nextSession.variables)) if (JSON.parse(key)[0] === environment.id) delete nextSession.variables[key];
    const clean = structuredClone(environment);
    for (const row of clean.variables) if (row.sensitive || sensitiveKey(row.key)) {
      row.sensitive = true; row.value = '';
      if (secrets[row.id] !== undefined) nextSession.variables[variableKey(environment.id, row.id)] = secrets[row.id]!;
    }
    const environments = config.environments.some(env => env.id === clean.id) ? config.environments.map(env => env.id === clean.id ? clean : env) : [...config.environments, clean];
    return persistEnvironmentConfiguration({ ...config, environments, activeId: clean.id }, nextSession);
  }
  async function setDefaultEnvironment(environment: Environment) {
    if (!config || config.defaultId === environment.id || !config.environments.some(row => row.id === environment.id)) return;
    await persistEnvironmentConfiguration({ ...config, defaultId: environment.id }, session);
  }
  async function duplicateEnvironment(environment: Environment) {
    if (!config) return;
    const copy = { ...structuredClone(environment), id: crypto.randomUUID(), name: uniqueEnvironmentName(`${environment.name} Copy`), variables: environment.variables.map(row => ({ ...row, id: crypto.randomUUID(), value: row.sensitive || sensitiveKey(row.key) ? '' : row.value })) };
    await persistEnvironmentConfiguration({ ...config, environments: [...config.environments, copy], activeId: copy.id }, session);
  }
  async function deleteEnvironment(environment: Environment) {
    if (!config || config.environments.length === 1) return;
    if (!confirm(`Delete environment “${environment.name}” and its session credentials? Unsaved edits to this environment will be discarded.`)) return;
    const environments = config.environments.filter(env => env.id !== environment.id);
    const next = structuredClone(session);
    for (const key of Object.keys(next.credentials)) if (JSON.parse(key)[0] === environment.id) delete next.credentials[key];
    for (const row of next.runtimes?.[environment.id] ?? []) delete next.variables[variableKey('runtime', row.id)];
    if (next.runtimes) delete next.runtimes[environment.id];
    for (const key of Object.keys(next.requestOverrides ?? {})) if (JSON.parse(key)[0] === environment.id) delete next.requestOverrides![key];
    for (const key of Object.keys(next.variables)) {
      const scope = JSON.parse(key)[0] as string;
      if (scope === environment.id || scope.startsWith(`override:${environment.id}:`)) delete next.variables[key];
    }
    if (await persistEnvironmentConfiguration({ ...config, environments, activeId: config.activeId === environment.id ? environments[0]!.id : config.activeId, defaultId: config.defaultId === environment.id ? environments[0]!.id : config.defaultId }, next)) {
      if (environmentEditor?.environment.id === environment.id) { setEnvironmentEditor(null); environmentDirty.current = false; }
    }
  }
  async function clearSession() {
    if (!confirm('Clear all Phase 2 session secrets and runtime variables?')) return false;
    try { const empty = emptySession(); await saveSession(empty); setSession(empty); setResult(null); setNotice('Session cleared.'); return true; }
    catch { setError('Could not clear session storage.'); return false; }
  }
  async function send() {
    if (busyRef.current) return;
    setError(''); setNotice(''); setResult(null);
    if (!config) { setError('Settings are not loaded.'); return; }
    let snapshot = structuredClone(request);
    const environmentId = config.activeId;
    const controller = new AbortController();
    abort.current = controller;
    busyRef.current = true; setBusy(true);
    try {
      snapshot = prepareRequest(request, config, session, runtime);
      const url = requestUrl(snapshot);
      // Request directly in the click handler, before any await, preserving user activation.
      const access = browser.permissions.request({ origins: [hostPattern(url)] });
      if (!(await access)) throw new Error('Host permission denied. Allow access to this host to send the request.');
      if (controller.signal.aborted) throw new Error('Request cancelled.');
      await saveContext(config, session);
      if (controller.signal.aborted) throw new Error('Request cancelled.');
      const response = await executeHttp(snapshot, controller.signal);
      const secrets = Object.values(session.variables).concat(Object.values(session.credentials).flatMap(c => Object.values(c).filter(Boolean)));
      const collectSecret = (value: unknown) => {
        const text = typeof value === 'string' ? value : JSON.stringify(value);
        if (text) secrets.push(text);
        if (value && typeof value === 'object') Object.values(value).forEach(collectSecret);
      };
      // Include leaves so pretty-printing an extracted object cannot reveal its values.
      for (const text of Object.values(session.variables)) {
        try { const value: unknown = JSON.parse(text); if (value && typeof value === 'object') collectSecret(value); } catch { /* Ordinary string secret. */ }
      }
      for (const rule of request.extractions ?? []) if (rule.sensitive || sensitiveKey(rule.name)) {
        try { collectSecret(responseValue(response.json, rule.path.trim())); } catch { /* Missing paths produce an extraction error below. */ }
      }
      setResult({ response, request: { ...snapshot, headers: [...snapshot.headers, ...secrets.map(value => ({ ...pair(), value, sensitive: true }))] } });
      setResponseTab('Body');
      if (request.extractions?.length) {
        if (response.status < 200 || response.status >= 300) throw new Error(`Response variables were not extracted: HTTP ${response.status}.`);
        if (!response.isJson) throw new Error('Response variables require a valid JSON response.');
        const next = extractVariables(request, response.json, session, environmentId);
        await saveSession(next); setSession(next);
        setNotice('Response variables saved in this environment session.');
      }
    } catch (error) { setError(responseDisplay(error instanceof Error ? error.message : 'Request failed.', snapshot)); }
    finally { busyRef.current = false; setBusy(false); abort.current = null; }
  }
  async function renameCurrentRequest(name: string): Promise<boolean> {
    if (!saved.some(row => row.id === request.id)) { patch({ name }); return true; }
    return mutateSidebar(() => renameRequest(request.id, name));
  }
  async function save(name?: string) {
    const snapshot = name === undefined ? request : { ...request, name };
    if (name !== undefined) patch({ name });
    setSaving(true); setError('');
    try {
      if (!snapshot.name.trim()) throw new Error('Give the request a name.');
      // URLs may begin with a variable; saving validates their template form.
      if (config) await saveContext(config, session);
      const rows = await saveRequest(snapshot);
      setSaved(config ? migrateRequests(rows, config, session) : rows); setBaseline(JSON.stringify(snapshot));
      setNotice('Saved locally. Auth references are preserved; raw credentials stay in this browser session. Raw and sensitive bodies are omitted.');
    } catch (error) { setError(error instanceof Error ? error.message : 'Could not save request.'); }
    finally { setSaving(false); }
  }
  const display = result ? responseDisplay(responseTab === 'Headers' ? JSON.stringify(result.response.headers, null, 2) : result.response.isJson ? JSON.stringify(result.response.json, null, 2) : result.response.text, result.request) : '';
  return <div className="app">
    <header className="app-header"><h1>Callio<span>API CLIENT</span></h1></header>
    <WorkspaceLayout hidden={false} sidebar={collapseControl => <SavedRequests collapseControl={collapseControl} environmentControls={config && <fieldset className="sidebar-environment-controls" disabled={busy || saving}><ContextManager config={config} onSelect={id => { void persistEnvironmentConfiguration({ ...config, activeId: id }, session); }} onNew={() => editEnvironment({ id: crypto.randomUUID(), name: uniqueEnvironmentName('New environment'), variables: [] }, true)} onEdit={environment => editEnvironment(environment)} /></fieldset>} requests={saved} folders={folders} currentId={request.id} disabled={busy || saving || !!environmentEditor} ready={ready} onOpen={row => open(row, true)} onCreate={folderId => { open({ ...newRequest(), folderId }); }} onMutation={mutateSidebar} onCopyLink={(type, id) => { void copyLocalLink(type, id); }} />}>
      <main>
        {environmentEditor && config && <div className="central-environment-editor"><EnvironmentEditor key={environmentEditor.instance} environment={environmentEditor.environment} config={config} session={session} renameInitially={environmentEditor.rename} saving={saving} onDirty={dirty => { environmentDirty.current = dirty; }} onSave={saveEnvironment} onClose={closeEnvironment} onClearSession={clearSession} onSetDefault={environment => { void setDefaultEnvironment(environment); }} onDuplicate={environment => { void duplicateEnvironment(environment); }} onDelete={environment => { void deleteEnvironment(environment); }} /></div>}
        <div hidden={!!environmentEditor}>
        <RequestTools request={request} config={config} session={session} setSession={setSession} disabled={busy || saving}>
        <section className="request-editor" aria-label="Request editor">
          <RequestHeader key={request.id} request={request} folders={folders} isSaved={saved.some(row => row.id === request.id)} dirty={dirty} disabled={!ready || busy || saving} saving={saving} onRename={renameCurrentRequest} onSave={name => { void save(name); }} onCopyLink={() => { void copyLocalLink('request', request.id); }} />
          <div className="request-editor-main">
          <fieldset disabled={busy || saving}>
            <div className="request-line"><select aria-label="HTTP method" value={request.method} onChange={e => patch({ method: e.target.value as RequestDefinition['method'] })}>{methods.map(method => <option key={method}>{method}</option>)}</select><input aria-label="Request URL" type="url" placeholder="https://api.example.com/resource" value={request.url} onChange={e => patch({ url: e.target.value })} /></div>
          </fieldset>
          <div className="send-line"><span className="muted">30s timeout · cookies omitted</span>{busy ? <button className="primary" onClick={() => abort.current?.abort()}>Cancel request</button> : <button className="primary" disabled={saving || !ready} onClick={() => { void send(); }}>Send request →</button>}</div>
          <div className="tabs" role="tablist" aria-label="Request configuration">{['Params', 'Headers', 'Body', 'Auth', 'Extract'].map(name => <button role="tab" id={`request-tab-${name}`} aria-controls="request-panel" aria-selected={tab === name} key={name} onClick={() => setTab(name)}>{name}</button>)}</div>
          <fieldset disabled={busy || saving} id="request-panel" role="tabpanel" aria-labelledby={`request-tab-${tab}`}>
            {tab === 'Auth' && config && <RequestAuthEditor request={request} environment={config.activeId} session={session} setSession={setSession} onChange={auth => patch({ auth, authProfileId: undefined })} />}
            {tab === 'Extract' && <ExtractionEditor request={request} onChange={extractions => patch({ extractions })} />}
            {tab === 'Params'  && <PairEditor kind="Params" rows={request.params} onChange={params => patch({ params })} />}
            {tab === 'Headers' && <PairEditor kind="Headers" rows={request.headers} onChange={headers => patch({ headers })} />}
            {tab === 'Body' && <div className="body-editor"><label className="field">Body type<select value={request.body.mode} onChange={e => patch({ body: { ...request.body, mode: e.target.value as RequestDefinition['body']['mode'] } })}><option value="none">None</option><option value="json">JSON</option><option value="raw">Raw text</option></select></label>{request.body.mode !== 'none' && <><label className="sensitive"><input type="checkbox" checked={request.body.sensitive} onChange={e => patch({ body: { ...request.body, sensitive: e.target.checked } })} />Sensitive body · omit on save</label><textarea aria-label="Request body" spellCheck={false} placeholder={request.body.mode === 'json' ? '{"message": "Hello from Callio"}' : 'Request text'} value={request.body.text} onChange={e => patch({ body: { ...request.body, text: e.target.value } })} /></>}{['GET', 'HEAD'].includes(request.method) && <p className="muted">{request.method} requests are sent without a body.</p>}</div>}
          </fieldset>
          <p className="muted privacy">Mark private fields Sensitive before saving. Recognizable secrets are also replaced automatically. Raw bodies are never saved. Use {'{{name}}'} variables. Runtime &gt; Request &gt; Environment &gt; Global. Put JSON placeholders inside strings to preserve whole-value JSON types.</p>
          </div>
        </section>
        {error && <p className="message error" role="alert">{error}</p>}{notice && <p className="message" role="status">{notice}</p>}
        <section aria-label="Response" aria-busy={busy}>
          <div className="section-title"><h2>Response</h2>{result && <button onClick={() => { void navigator.clipboard.writeText(display).then(() => setNotice('Redacted response copied.'), () => setError('Clipboard unavailable. Select and copy the displayed response.')); }}>Copy</button>}</div>
          {busy ? <p role="status" className="muted">Sending request…</p> : !result ? <div className="empty"><strong>Ready when you are</strong><p>Send a request to inspect its response.</p></div> : <>
            <div className="metrics"><strong className={result.response.status >= 400 ? 'bad' : 'good'}>{result.response.status} {result.response.statusText}</strong><span>{Math.round(result.response.duration)} ms</span><span>{result.response.size.toLocaleString()} B</span></div>
            {result.response.warning && <p className="message">{result.response.warning}</p>}
            <div className="tabs" role="tablist" aria-label="Response format">{['Body', 'Headers'].map(name => <button role="tab" id={`response-tab-${name}`} aria-controls="response-panel" aria-selected={responseTab === name} key={name} onClick={() => setResponseTab(name)}>{name}</button>)}</div>
            <pre id="response-panel" role="tabpanel" aria-labelledby={`response-tab-${responseTab}`}>{display || '(empty response)'}</pre><p className="muted privacy">Recognizable secrets are redacted in this view and in copied text. Responses are never saved.</p>
          </>}
        </section>
        </RequestTools>
        </div>
      </main>
    </WorkspaceLayout>
  </div>;
}
createRoot(document.getElementById('root')!).render(<App />);
