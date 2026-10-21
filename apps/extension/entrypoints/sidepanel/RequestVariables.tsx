import { pair, type Pair, type RequestDefinition } from '../../lib/client/model';
import {
  credentialKey,
  resolver,
  variableKey,
  type Configuration,
  type Session,
} from '../../lib/client/context';
import { sensitiveKey } from '../../lib/client/privacy';

type Variable = {
  name: string;
  value: string | undefined;
  sensitive: boolean;
  source: 'Request' | 'Environment' | 'Global';
  runtime?: boolean;
};
export function RequestVariables({
  request,
  config,
  session,
  setSession,
}: {
  request: RequestDefinition;
  config: Configuration;
  session: Session;
  setSession: (session: Session) => void;
}) {
  const key = credentialKey(config.activeId, request.id);
  const overrideScope = `override:${config.activeId}:${request.id}`;
  const overrides = session.requestOverrides?.[key] ?? [];
  const runtime = session.runtimes?.[config.activeId] ?? [];
  const variables = new Map<string, Variable>();
  function add(rows: Pair[], scope: string, source: Variable['source'], isRuntime = false) {
    for (const row of rows)
      if (row.enabled && row.key) {
        const sensitive = row.sensitive || sensitiveKey(row.key);
        variables.set(row.key, {
          name: row.key,
          value: sensitive ? session.variables[variableKey(scope, row.id)] : row.value,
          sensitive,
          source,
          runtime: isRuntime,
        });
      }
  }
  add(
    config.environments.find((env) => env.id === config.activeId)?.variables ?? [],
    config.activeId,
    'Environment',
  );
  add(request.variables ?? [], `request:${request.id}`, 'Request');
  add(overrides, overrideScope, 'Request');
  for (const row of runtime) if (variables.has(row.key)) add([row], 'runtime', 'Request', true);
  function references(text: string, sensitive = false) {
    for (const match of text.matchAll(/\{\{\s*([^{}]+?)\s*\}\}/g)) {
      const name = match[1]!.trim();
      if (!variables.has(name)) {
        // Referenced runtime values are readable, without listing unrelated runtime/global state.
        const row = runtime.find((item) => item.enabled && item.key === name);
        if (row) add([row], 'runtime', 'Request', true);
        else {
          try {
            resolver(config, session, request, runtime).resolve(`{{${name}}}`);
            continue;
          } catch {
            /* Missing reference needs an input. */
          }
          variables.set(name, {
            name,
            value: undefined,
            source: 'Request',
            sensitive: sensitive || sensitiveKey(name),
          });
        }
      }
      if (sensitive) variables.get(name)!.sensitive = true;
    }
  }
  // Only placeholder references become rows; HTTP field names/literals never do.
  references(request.url);
  for (const row of [...request.params, ...request.headers])
    if (row.enabled) {
      references(row.key);
      references(row.value, row.sensitive || sensitiveKey(row.key));
    }
  if (request.body.mode !== 'none') references(request.body.text, request.body.sensitive);
  if (request.auth && request.auth.type !== 'none') {
    const credentials =
      session.credentials[credentialKey(config.activeId, `request:${request.id}`)];
    for (const field of request.auth.type === 'basic'
      ? (['username', 'password'] as const)
      : (['token'] as const))
      references(credentials?.[field] ?? request.auth[field], true);
    if (request.auth.type === 'apiKey') references(request.auth.key);
  }
  // Include dependencies of variable templates without duplicating names or looping.
  for (const variable of variables.values())
    if (variable.value !== undefined) references(variable.value);
  const engine = resolver(config, session, request, runtime);
  function update(variable: Variable, value: string, sensitive = variable.sensitive) {
    const existing = overrides.find((row) => row.key === variable.name);
    const row = {
      ...(existing ?? pair()),
      key: variable.name,
      enabled: true,
      sensitive,
      value: sensitive ? '' : value,
    };
    const values = { ...session.variables };
    const secretKey = variableKey(overrideScope, row.id);
    if (sensitive) values[secretKey] = value;
    else delete values[secretKey];
    setSession({
      ...session,
      variables: values,
      requestOverrides: {
        ...session.requestOverrides,
        [key]: [...overrides.filter((item) => item.key !== variable.name), row],
      },
    });
  }
  return (
    <div className="request-variables">
      <p className="muted">
        Edits are temporary request overrides for this environment. Runtime values take precedence.
        Environment values stay unchanged.
      </p>
      <table>
        <thead>
          <tr>
            <th scope="col">Name</th>
            <th scope="col">Value</th>
          </tr>
        </thead>
        <tbody>
          {[...variables.values()].map((variable) => {
            const override = overrides.find((row) => row.key === variable.name);
            const sensitive = variable.sensitive || !!override?.sensitive;
            const value = override
              ? override.sensitive || sensitiveKey(override.key)
                ? (session.variables[variableKey(overrideScope, override.id)] ?? '')
                : override.value
              : (variable.value ?? '');
            let issue = '';
            try {
              engine.resolve(`{{${variable.name}}}`);
            } catch (error) {
              issue =
                error instanceof Error && error.message.startsWith('Circular')
                  ? 'Circular reference'
                  : 'Unresolved';
            }
            return (
              <tr key={variable.name}>
                <td>
                  <span className="variable-name">{variable.name}</span>
                  <small>
                    {override ? 'Request · temporary override' : variable.source}
                    {variable.runtime ? ' · Runtime' : ''}
                  </small>
                  <label className="variable-sensitive">
                    <input
                      type="checkbox"
                      aria-label={`Mark ${variable.name} sensitive`}
                      checked={sensitive}
                      disabled={variable.sensitive}
                      onChange={(event) => update(variable, value, event.target.checked)}
                    />
                    Sensitive
                  </label>
                </td>
                <td>
                  <input
                    aria-label={`Value for ${variable.name}`}
                    type={sensitive ? 'password' : 'text'}
                    autoComplete="off"
                    spellCheck={false}
                    placeholder={issue ? 'Provide a value' : 'Value'}
                    value={value}
                    aria-invalid={!!issue}
                    onChange={(event) => update(variable, event.target.value, sensitive)}
                  />
                  {override && variable.runtime && <small>Runtime value takes precedence.</small>}
                  {issue && <small className="variable-unresolved">{issue}</small>}
                  {override && (
                    <button
                      className="icon-button variable-reset"
                      aria-label={`Reset override for ${variable.name}`}
                      title="Reset request override"
                      onClick={() => {
                        const values = { ...session.variables };
                        delete values[variableKey(overrideScope, override.id)];
                        setSession({
                          ...session,
                          variables: values,
                          requestOverrides: {
                            ...session.requestOverrides,
                            [key]: overrides.filter((row) => row.key !== variable.name),
                          },
                        });
                      }}
                    >
                      <svg
                        width="15"
                        height="15"
                        viewBox="0 0 24 24"
                        fill="none"
                        stroke="currentColor"
                        strokeWidth="1.8"
                        strokeLinecap="round"
                        strokeLinejoin="round"
                        aria-hidden="true"
                      >
                        <path d="M3 10a9 9 0 1 1 1 8M3 4v6h6" />
                      </svg>
                    </button>
                  )}
                </td>
              </tr>
            );
          })}
        </tbody>
      </table>
      {!variables.size && (
        <p className="muted">
          No variables. Reference a variable using {'{{ variable_name }}'} in this request.
        </p>
      )}
    </div>
  );
}
