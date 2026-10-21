import React, { useEffect, useRef, useState } from 'react';
import { createRoot } from 'react-dom/client';
import { methods, newRequest, pair, requestUrl, hostPattern, type RequestDefinition, type Pair, type HttpResponse } from '../../lib/client/model';
import { executeHttp } from '../../lib/client/http';
import { deleteRequest, loadRequests, saveRequest } from '../../lib/client/storage';
import { responseDisplay } from '../../lib/client/privacy';
import { Phase0 } from './Phase0';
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
  const [request, setRequest] = useState<RequestDefinition>(newRequest);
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
  const [spike, setSpike] = useState(false);
  const abort = useRef<AbortController | null>(null);
  const busyRef = useRef(false);
  const dirty = baseline ? JSON.stringify(request) !== baseline : true;
  useEffect(() => {
    void loadRequests().then(rows => { setSaved(rows); setReady(true); }).catch(error => setError(String(error)));
    return () => abort.current?.abort();
  }, []);
  function patch(patch: Partial<RequestDefinition>) { setRequest(value => ({ ...value, ...patch })); setNotice(''); }
  function open(next: RequestDefinition, isSaved = false) {
    if (busyRef.current || saving) return;
    const initial = newRequest();
    const pristine = JSON.stringify({ ...request, id: '' }) === JSON.stringify({ ...initial, id: '' });
    if (dirty && !pristine && !confirm('Discard unsaved changes?')) return;
    setRequest(structuredClone(next)); setBaseline(isSaved ? JSON.stringify(next) : ''); setResult(null); setError(''); setNotice('');
  }
  async function send() {
    if (busyRef.current) return;
    setError(''); setNotice(''); setResult(null);
    const snapshot = structuredClone(request);
    const controller = new AbortController();
    abort.current = controller;
    busyRef.current = true; setBusy(true);
    try {
      const url = requestUrl(snapshot);
      // Request directly in the click handler, before any await, preserving user activation.
      const access = browser.permissions.request({ origins: [hostPattern(url)] });
      if (!(await access)) throw new Error('Host permission denied. Allow access to this host to send the request.');
      if (controller.signal.aborted) throw new Error('Request cancelled.');
      const response = await executeHttp(snapshot, controller.signal);
      setResult({ response, request: snapshot }); setResponseTab('Body');
    } catch (error) { setError(responseDisplay(error instanceof Error ? error.message : 'Request failed.', snapshot)); }
    finally { busyRef.current = false; setBusy(false); abort.current = null; }
  }
  async function save() {
    setSaving(true); setError('');
    try {
      if (!request.name.trim()) throw new Error('Give the request a name.');
      requestUrl(request, true);
      const rows = await saveRequest(request);
      setSaved(rows); setBaseline(JSON.stringify(request));
      setNotice('Saved locally. Recognizable secrets become placeholders; raw and sensitive bodies are omitted. Reopening requires re-entering those values.');
    } catch (error) { setError(error instanceof Error ? error.message : 'Could not save request.'); }
    finally { setSaving(false); }
  }
  async function remove() {
    if (!confirm(`Delete “${request.name}” from this device?`)) return;
    setSaving(true); setError('');
    try { setSaved(await deleteRequest(request.id)); setRequest(newRequest()); setBaseline(''); setResult(null); setNotice('Request deleted.'); }
    catch { setError('Could not delete request. Please try again.'); }
    finally { setSaving(false); }
  }
  const display = result ? responseDisplay(responseTab === 'Headers' ? JSON.stringify(result.response.headers, null, 2) : result.response.isJson ? JSON.stringify(result.response.json, null, 2) : result.response.text, result.request) : '';
  return <div className="app">
    <header><div><h1>Callio<span>API CLIENT</span></h1><p className="muted">Your requests. Executed locally.</p></div><button disabled={busy || saving} onClick={() => setSpike(!spike)}>{spike ? 'API client' : 'Phase 0 tools'}</button></header>
    <div hidden={!spike}><Phase0 /></div>
    <div hidden={spike} className="workspace">
      <aside><div className="section-title"><h2>Saved requests <small>{saved.length}</small></h2><button disabled={busy || saving} onClick={() => open(newRequest())}>+ New</button></div>
        {!ready && <p className="muted">Loading local requests…</p>}
        {ready && !saved.length && <p className="muted">Save your first request to keep it here.</p>}
        <nav aria-label="Saved requests">{saved.map(row => <button disabled={busy || saving} className={`saved ${row.id === request.id ? 'selected' : ''}`} key={row.id} onClick={() => open(row, true)}><strong>{row.method}</strong><span>{row.name}</span></button>)}</nav>
      </aside>
      <main>
        <section aria-label="Request editor">
          <div className="section-title"><h2>Request {dirty && <small>· unsaved</small>}</h2><div className="actions"><button disabled={!ready || busy || saving} onClick={save}>{saving ? 'Saving…' : 'Save'}</button>{saved.some(row => row.id === request.id) && <button className="danger" disabled={busy || saving} onClick={remove}>Delete</button>}</div></div>
          <fieldset disabled={busy || saving}>
            <label className="field">Request name<input value={request.name} onChange={e => patch({ name: e.target.value })} /></label>
            <div className="request-line"><select aria-label="HTTP method" value={request.method} onChange={e => patch({ method: e.target.value as RequestDefinition['method'] })}>{methods.map(method => <option key={method}>{method}</option>)}</select><input aria-label="Request URL" type="url" placeholder="https://api.example.com/resource" value={request.url} onChange={e => patch({ url: e.target.value })} /></div>
          </fieldset>
          <div className="send-line"><span className="muted">30s timeout · cookies omitted</span>{busy ? <button className="primary" onClick={() => abort.current?.abort()}>Cancel request</button> : <button className="primary" disabled={saving} onClick={send}>Send request →</button>}</div>
          <div className="tabs" role="tablist" aria-label="Request configuration">{['Params', 'Headers', 'Body'].map(name => <button role="tab" id={`request-tab-${name}`} aria-controls="request-panel" aria-selected={tab === name} key={name} onClick={() => setTab(name)}>{name}</button>)}</div>
          <fieldset disabled={busy || saving} id="request-panel" role="tabpanel" aria-labelledby={`request-tab-${tab}`}>
            {tab === 'Params' && <PairEditor kind="Params" rows={request.params} onChange={params => patch({ params })} />}
            {tab === 'Headers' && <PairEditor kind="Headers" rows={request.headers} onChange={headers => patch({ headers })} />}
            {tab === 'Body' && <div className="body-editor"><label className="field">Body type<select value={request.body.mode} onChange={e => patch({ body: { ...request.body, mode: e.target.value as RequestDefinition['body']['mode'] } })}><option value="none">None</option><option value="json">JSON</option><option value="raw">Raw text</option></select></label>{request.body.mode !== 'none' && <><label className="sensitive"><input type="checkbox" checked={request.body.sensitive} onChange={e => patch({ body: { ...request.body, sensitive: e.target.checked } })} />Sensitive body · omit on save</label><textarea aria-label="Request body" spellCheck={false} placeholder={request.body.mode === 'json' ? '{"message": "Hello from Callio"}' : 'Request text'} value={request.body.text} onChange={e => patch({ body: { ...request.body, text: e.target.value } })} /></>}{['GET', 'HEAD'].includes(request.method) && <p className="muted">{request.method} requests are sent without a body.</p>}</div>}
          </fieldset>
          <p className="muted privacy">Mark private fields Sensitive before saving. Recognizable secrets are also replaced automatically. Raw bodies are never saved. Placeholders must be replaced manually before Send.</p>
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
      </main>
    </div>
  </div>;
}
createRoot(document.getElementById('root')!).render(<App />);
