import { noAuth, type RequestAuth, type RequestDefinition } from '../../lib/client/model';
import { credentialKey, type Session } from '../../lib/client/context';
import { VariableField } from './VariableField';
export function RequestAuthEditor({
  request,
  environment,
  session,
  setSession,
  onChange,
}: {
  request: RequestDefinition;
  environment: string;
  session: Session;
  setSession: (s: Session) => void;
  onChange: (auth: RequestAuth) => void;
}) {
  const auth = request.auth ?? noAuth();
  const key = credentialKey(environment, `request:${request.id}`);
  const credentials = session.credentials[key];
  const field = (name: 'token' | 'username' | 'password', label: string) => (
    <label className="field">
      {label}
      <VariableField
        type={auth.type === 'bearer' && name === 'token' ? 'text' : 'password'}
        autoComplete="off"
        placeholder="Value or {{ variable_name }}"
        value={credentials?.[name] ?? auth[name]}
        onValueChange={(value) => {
          const next = {
            token: credentials?.token ?? auth.token,
            username: credentials?.username ?? auth.username,
            password: credentials?.password ?? auth.password,
            [name]: value,
          };
          setSession({ ...session, credentials: { ...session.credentials, [key]: next } });
          onChange({ ...auth, [name]: /^\{\{\s*[^{}]+?\s*\}\}$/.test(value) ? value : '' });
        }}
      />
    </label>
  );
  return (
    <div>
      <label className="field">
        Authentication
        <select
          value={auth.type}
          onChange={(e) => {
            const credentials = { ...session.credentials };
            delete credentials[key];
            setSession({ ...session, credentials });
            onChange({ ...noAuth(), type: e.target.value as RequestAuth['type'] });
          }}
        >
          <option value="none">No Auth</option>
          <option value="bearer">Bearer Token</option>
          <option value="basic">Basic Auth</option>
          <option value="apiKey">API Key</option>
        </select>
      </label>
      {!request.auth && request.authProfileId && (
        <p className="message">The previous profile is missing. Choose an authentication type.</p>
      )}
      {auth.type === 'bearer' && field('token', 'Token')}
      {auth.type === 'bearer' && !credentials?.token && !auth.token && (
        <p className="muted">
          No token is available in this browser session. Enter a token or variable reference.
        </p>
      )}
      {auth.type === 'basic' && (
        <>
          {field('username', 'Username')}
          {field('password', 'Password')}
        </>
      )}
      {auth.type === 'apiKey' && (
        <>
          <label className="field">
            Key name
            <VariableField
              value={auth.key}
              onValueChange={(value) => onChange({ ...auth, key: value })}
            />
          </label>
          {field('token', 'Value')}
          <label className="field">
            Location
            <select
              value={auth.location}
              onChange={(e) =>
                onChange({ ...auth, location: e.target.value as RequestAuth['location'] })
              }
            >
              <option value="header">Header</option>
              <option value="query">Query parameter</option>
            </select>
          </label>
        </>
      )}
      <p className="muted">
        Enter a value or a variable such as {'{{ token }}'}. Raw credentials are session-only and
        isolated by environment. Save the request to preserve session entries.
      </p>
    </div>
  );
}
