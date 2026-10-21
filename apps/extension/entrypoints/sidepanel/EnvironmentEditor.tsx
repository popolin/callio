import { useEffect, useRef, useState, type Ref } from 'react';
import { pair, type Pair } from '../../lib/client/model';
import {
  variableKey,
  type Configuration,
  type Environment,
  type Session,
} from '../../lib/client/context';
import { SidebarMenu } from './SidebarMenu';
import { sensitiveKey } from '../../lib/client/privacy';

export function EnvironmentEditor({
  environment,
  config,
  session,
  renameInitially,
  saving,
  onDirty,
  onSave,
  onClose,
  onSetDefault,
  onDuplicate,
  onDelete,
  saveButtonRef,
  saveShortcut,
}: {
  environment: Environment;
  config: Configuration;
  session: Session;
  renameInitially: boolean;
  saving: boolean;
  onSetDefault: (environment: Environment) => void;
  onDuplicate: (environment: Environment) => void;
  onDelete: (environment: Environment) => void;
  onDirty: (dirty: boolean) => void;
  onSave: (environment: Environment, secrets: Record<string, string>) => Promise<boolean>;
  onClose: () => void;
  onClearSession: () => Promise<boolean>;
  saveButtonRef: Ref<HTMLButtonElement>;
  saveShortcut: string;
}) {
  const [draft, setDraft] = useState<Environment>(() => ({
    ...structuredClone(environment),
    variables: environment.variables.map((row) => ({ ...row, enabled: true })),
  }));
  const [secrets, setSecrets] = useState<Record<string, string>>(() =>
    Object.fromEntries(
      environment.variables
        .filter((row) => row.sensitive || sensitiveKey(row.key))
        .flatMap((row) => {
          const value = session.variables[variableKey(environment.id, row.id)];
          return value === undefined ? [] : [[row.id, value]];
        }),
    ),
  );
  const signature = JSON.stringify({ draft, secrets });
  const [baseline, setBaseline] = useState(signature);
  const [renaming, setRenaming] = useState(renameInitially);
  const [name, setName] = useState(environment.name);
  const [menu, setMenu] = useState(false);
  const savedEnvironment = config.environments.find((row) => row.id === environment.id);
  const [error, setError] = useState('');
  const [revealed, setRevealed] = useState<Set<string>>(new Set());
  const cancelName = useRef(false);
  const nameButton = useRef<HTMLButtonElement>(null);
  const saveInFlight = useRef(false);
  useEffect(() => {
    onDirty(
      signature !== baseline ||
        (renaming && name !== draft.name) ||
        !config.environments.some((row) => row.id === draft.id),
    );
  }, [signature, baseline, renaming, name, config.environments, draft.id, draft.name, onDirty]);
  function validateName(value: string) {
    if (!value.trim()) throw new Error('Enter an environment name.');
    if (
      config.environments.some(
        (row) =>
          row.id !== draft.id && row.name.trim().toLowerCase() === value.trim().toLowerCase(),
      )
    )
      throw new Error('An environment with this name already exists.');
  }
  function confirmName(): boolean {
    if (cancelName.current) return false;
    try {
      validateName(name);
      setDraft((value) => ({ ...value, name: name.trim() }));
      setRenaming(false);
      setError('');
      return true;
    } catch (value) {
      setError((value as Error).message);
      return false;
    }
  }
  function patch(row: Pair, changes: Partial<Pair>) {
    setDraft((value) => ({
      ...value,
      variables: value.variables.map((item) =>
        item.id === row.id ? { ...item, ...changes } : item,
      ),
    }));
  }
  async function save() {
    if (saving || saveInFlight.current) return;
    saveInFlight.current = true;
    try {
      const next = { ...draft, name: renaming ? name.trim() : draft.name.trim() };
      validateName(next.name);
      const names = new Set<string>();
      for (const row of next.variables) {
        if (!/^[A-Za-z_][\w.-]*$/.test(row.key))
          throw new Error(
            'Variable names must start with a letter or underscore and contain only letters, numbers, underscores, dots or hyphens.',
          );
        if (names.has(row.key)) throw new Error(`Duplicate variable: ${row.key}.`);
        names.add(row.key);
      }
      if (await onSave(next, secrets)) {
        setDraft(next);
        setRenaming(false);
        setBaseline(JSON.stringify({ draft: next, secrets }));
        setError('');
      }
    } catch (value) {
      setError((value as Error).message);
    } finally {
      saveInFlight.current = false;
    }
  }
  return (
    <section className="environment-editor" aria-label="Environment editor">
      <div className="section-title request-header">
        <h2 className="request-breadcrumb">
          <svg
            width="18"
            height="18"
            viewBox="0 0 24 24"
            fill="none"
            stroke="currentColor"
            strokeWidth="1.8"
            aria-hidden="true"
          >
            <path d="m12 3 9 5-9 5-9-5 9-5Zm-9 9 9 5 9-5M3 16l9 5 9-5" />
          </svg>
          {renaming ? (
            <input
              autoFocus
              aria-label="Environment name"
              value={name}
              onFocus={(event) => {
                cancelName.current = false;
                event.currentTarget.select();
              }}
              onChange={(event) => setName(event.target.value)}
              onBlur={confirmName}
              onKeyDown={(event) => {
                if (event.key === 'Enter') {
                  event.preventDefault();
                  confirmName();
                }
                if (event.key === 'Escape') {
                  event.preventDefault();
                  cancelName.current = true;
                  setName(draft.name);
                  setRenaming(false);
                  requestAnimationFrame(() => nameButton.current?.focus());
                }
              }}
            />
          ) : (
            <button
              ref={nameButton}
              className="breadcrumb-name"
              disabled={saving}
              title="Rename environment"
              onClick={() => {
                setName(draft.name);
                setRenaming(true);
              }}
            >
              {draft.name}
            </button>
          )}
        </h2>
        <div className="actions">
          <button
            ref={saveButtonRef}
            disabled={saving}
            title={`Save (${saveShortcut})`}
            onMouseDown={(event) => event.preventDefault()}
            onClick={() => {
              void save();
            }}
          >
            {saving ? 'Saving…' : 'Save'}
          </button>
          <span title="Environment actions">
            <SidebarMenu
              label={`Actions for environment ${draft.name}`}
              open={menu}
              onToggle={() => setMenu(!menu)}
              onClose={() => setMenu(false)}
              disabled={saving}
              actions={[
                config.defaultId === draft.id
                  ? {
                      label: 'Default environment',
                      icon: (
                        <svg
                          width="14"
                          height="14"
                          viewBox="0 0 24 24"
                          fill="none"
                          stroke="currentColor"
                          strokeWidth="2"
                          strokeLinecap="round"
                          strokeLinejoin="round"
                          aria-hidden="true"
                        >
                          <path d="m5 12 4 4L19 6" />
                        </svg>
                      ),
                      disabled: true,
                      run: () => undefined,
                    }
                  : {
                      label: 'Set as default',
                      disabled: !savedEnvironment,
                      run: () => {
                        if (savedEnvironment) onSetDefault(savedEnvironment);
                      },
                    },
                'separator',
                {
                  label: 'Rename',
                  run: () => {
                    setName(draft.name);
                    setRenaming(true);
                  },
                },
                {
                  label: 'Duplicate',
                  disabled: !savedEnvironment,
                  run: () => {
                    if (savedEnvironment) onDuplicate(savedEnvironment);
                  },
                },
                {
                  label: 'Delete',
                  disabled: !savedEnvironment || config.environments.length === 1,
                  danger: true,
                  run: () => {
                    if (savedEnvironment) onDelete(savedEnvironment);
                  },
                },
              ]}
            />
          </span>
          <button
            className="icon-button"
            aria-label="Close environment editor"
            title="Close environment editor"
            disabled={saving}
            onMouseDown={(event) => event.preventDefault()}
            onClick={onClose}
          >
            ×
          </button>
        </div>
      </div>
      <fieldset disabled={saving}>
        <div className="request-variables">
          <table>
            <thead>
              <tr>
                <th scope="col">Name</th>
                <th scope="col">Value</th>
              </tr>
            </thead>
            <tbody>
              {draft.variables.map((row) => {
                const sensitive = row.sensitive || sensitiveKey(row.key);
                const value = sensitive ? (secrets[row.id] ?? '') : row.value;
                return (
                  <tr key={row.id}>
                    <td>
                      <input
                        aria-label="Variable name"
                        value={row.key}
                        onChange={(event) => {
                          const key = event.target.value,
                            secret = row.sensitive || sensitiveKey(key);
                          if (secret && !sensitive)
                            setSecrets((values) => ({ ...values, [row.id]: row.value }));
                          patch(row, { key, sensitive: secret, value: secret ? '' : row.value });
                        }}
                      />
                    </td>
                    <td>
                      <div className="environment-value-cell">
                        <button
                          className="icon-button environment-sensitivity"
                          aria-label={`Sensitive value for ${row.key || 'variable'}`}
                          aria-pressed={sensitive}
                          disabled={sensitiveKey(row.key)}
                          title={
                            sensitiveKey(row.key)
                              ? 'This variable name requires sensitive storage'
                              : sensitive
                                ? 'Sensitive: click to mark non-sensitive (clears value)'
                                : 'Mark value sensitive'
                          }
                          onClick={() => {
                            if (!sensitive)
                              setSecrets((values) => ({ ...values, [row.id]: row.value }));
                            else
                              setSecrets((values) => {
                                const next = { ...values };
                                delete next[row.id];
                                return next;
                              });
                            setRevealed((values) => {
                              const next = new Set(values);
                              next.delete(row.id);
                              return next;
                            });
                            patch(row, { sensitive: !sensitive, value: '' });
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
                            aria-hidden="true"
                          >
                            <rect x="5" y="10" width="14" height="11" rx="2" />
                            {sensitive ? (
                              <path d="M8 10V6a4 4 0 0 1 8 0v4" />
                            ) : (
                              <path d="M8 10V6a4 4 0 0 1 8 0" />
                            )}
                          </svg>
                        </button>
                        <input
                          aria-label={`Value for ${row.key || 'variable'}`}
                          type={sensitive && !revealed.has(row.id) ? 'password' : 'text'}
                          autoComplete="off"
                          value={value}
                          onChange={(event) =>
                            sensitive
                              ? setSecrets((values) => ({
                                  ...values,
                                  [row.id]: event.target.value,
                                }))
                              : patch(row, { value: event.target.value })
                          }
                        />
                        <span className="environment-reveal-slot">
                          {sensitive && (
                            <button
                              className="icon-button"
                              aria-pressed={revealed.has(row.id)}
                              aria-label={`${revealed.has(row.id) ? 'Hide' : 'Reveal'} ${row.key} value`}
                              title={revealed.has(row.id) ? 'Hide value' : 'Reveal value'}
                              onClick={() =>
                                setRevealed((values) => {
                                  const next = new Set(values);
                                  if (next.has(row.id)) next.delete(row.id);
                                  else next.add(row.id);
                                  return next;
                                })
                              }
                            >
                              <svg
                                width="16"
                                height="16"
                                viewBox="0 0 24 24"
                                fill="none"
                                stroke="currentColor"
                                strokeWidth="1.8"
                                aria-hidden="true"
                              >
                                <path d="M2 12s4-7 10-7 10 7 10 7-4 7-10 7S2 12 2 12Z" />
                                <circle cx="12" cy="12" r="3" />
                                {revealed.has(row.id) && <path d="m3 3 18 18" />}
                              </svg>
                            </button>
                          )}
                        </span>
                        <button
                          className="icon-button environment-row-delete"
                          aria-label={`Remove ${row.key || 'variable'}`}
                          title="Remove variable"
                          onClick={() => {
                            setDraft((value) => ({
                              ...value,
                              variables: value.variables.filter((item) => item.id !== row.id),
                            }));
                            setSecrets((values) => {
                              const next = { ...values };
                              delete next[row.id];
                              return next;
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
                            aria-hidden="true"
                          >
                            <path d="M3 6h18M9 6V3h6v3M6 6l1 15h10l1-15M10 10v7m4-7v7" />
                          </svg>
                        </button>
                      </div>
                    </td>
                  </tr>
                );
              })}
            </tbody>
          </table>
        </div>
        <button
          onClick={() =>
            setDraft((value) => ({ ...value, variables: [...value.variables, pair()] }))
          }
        >
          Add variable
        </button>
      </fieldset>
      {error && (
        <p className="message error" role="alert">
          {error}
        </p>
      )}
      <p className="muted">
        Save applies environment changes. Sensitive values stay in this browser session.
      </p>
    </section>
  );
}
