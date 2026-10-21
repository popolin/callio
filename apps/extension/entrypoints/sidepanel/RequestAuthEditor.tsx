import { noAuth, type RequestAuth, type RequestDefinition } from '../../lib/client/model';
import { credentialKey, type Session } from '../../lib/client/context';
export function RequestAuthEditor({ request, environment, session, setSession, onChange }: { request: RequestDefinition; environment: string; session: Session; setSession: (s: Session) => void; onChange: (auth: RequestAuth) => void }) {
  const auth = request.auth ?? noAuth();
  const key = credentialKey(environment, `request:${request.id}`);
  const credentials = session.credentials[key];
  const field = (name: 'token' | 'username' | 'password', label: string) => <label className="field">{label}<input type="password" autoComplete="off" placeholder="Value or {{ variable_name }}" value={credentials?.[name] ?? auth[name]} onChange={e => {
    const value = e.target.value;
    const next = { token: credentials?.token ?? auth.token, username: credentials?.username ?? auth.username, password: credentials?.password ?? auth.password, [name]: value };
    setSession({ ...session, credentials: { ...session.credentials, [key]: next } });
    onChange({ ...auth, [name]: /^\{\{\s*[^{}]+?\s*\}\}$/.test(value) ? value : '' });
  }} /></label>;
  return <div>
    <label className="field">Authentication<select value={auth.type} onChange={e => {
      const credentials = { ...session.credentials }; delete credentials[key];
      setSession({ ...session, credentials });
      onChange({ ...noAuth(), type: e.target.value as RequestAuth['type'] });
    }}><option value="none">No Auth</option><option value="bearer">Bearer Token</option><option value="basic">Basic Auth</option><option value="apiKey">API Key</option></select></label>
    {!request.auth && request.authProfileId && <p className="message">The previous profile is missing. Choose an authentication type.</p>}
    {auth.type === 'bearer' && field('token', 'Token')}
    {auth.type === 'basic' && <>{field('username', 'Username')}{field('password', 'Password')}</>}
    {auth.type === 'apiKey' && <><label className="field">Key name<input value={auth.key} onChange={e => onChange({ ...auth, key: e.target.value })} /></label>{field('token', 'Value')}<label className="field">Location<select value={auth.location} onChange={e => onChange({ ...auth, location: e.target.value as RequestAuth['location'] })}><option value="header">Header</option><option value="query">Query parameter</option></select></label></>}
    {auth.type !== 'none' && <button onClick={() => {
      const credentials = { ...session.credentials }; delete credentials[key];
      setSession({ ...session, credentials });
      onChange({ ...auth, token: '', username: '', password: '' });
    }}>Clear authentication</button>}
    <p className="muted">Enter a value or a variable such as {'{{ token }}'}. Raw credentials are session-only and isolated by environment. Save the request to preserve session entries.</p>
  </div>;
}
export function ExtractionEditor({ request, onChange }: { request: RequestDefinition; onChange: (rules: NonNullable<RequestDefinition['extractions']>) => void }) {
  const rules = request.extractions ?? [];
  const patch = (id: string, value: Partial<typeof rules[number]>) => onChange(rules.map(r => r.id === id ? { ...r, ...value } : r));
  return <div><p className="muted">After a successful JSON response, extract values for subsequent requests. Session variables are isolated by environment.</p>
    {rules.map(r => <div key={r.id}>
      <label className="field">Response path<input placeholder="data.access_token" value={r.path} onChange={e => patch(r.id, { path: e.target.value })} /></label>
      <label className="field">Variable name<input placeholder="token" value={r.name} onChange={e => patch(r.id, { name: e.target.value })} /></label>
      <label className="sensitive"><input type="checkbox" checked={r.sensitive} onChange={e => patch(r.id, { sensitive: e.target.checked })} />Sensitive</label>
      <label className="field">Scope<select value="session" disabled><option value="session">Session</option></select></label>
      <button onClick={() => onChange(rules.filter(row => row.id !== r.id))}>Remove extraction</button>
    </div>)}
    <button onClick={() => onChange([...rules, { id: crypto.randomUUID(), path: '', name: '', sensitive: true, scope: 'session' }])}>+ Extract response variable</button>
  </div>;
}
