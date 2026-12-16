import { useCallback, useEffect, useRef, useState } from 'react';
import { isSharedRequestDefinition } from '@callio/shared-contracts';
import { AuthError, backendRequest, sessionKey, storedSession } from '../../lib/callio-auth';
import type { RequestDefinition } from '../../lib/client/model';
import { sanitizedRequest } from '../../lib/client/privacy';

type SharedWorkspace = {
  id: string;
  name: string;
  role: 'OWNER' | 'EDITOR' | 'VIEWER';
  version: number;
};
type Folder = { id: string; name: string; parentId: string | null; version: number };
type RequestRow = {
  id: string;
  folderId: string | null;
  name: string;
  method: string;
  version: number;
  definition: unknown;
};
type Snapshot = { version: number; changeSeq: string; folders: Folder[]; requests: RequestRow[] };
type Draft = {
  id: string;
  folderId: string | null;
  baselineFolderId: string | null;
  version: number;
  json: string;
  baseline: string;
};

const isRecord = (value: unknown): value is Record<string, unknown> =>
  value !== null && typeof value === 'object' && !Array.isArray(value);

function validWorkspace(row: unknown): row is SharedWorkspace {
  return (
    isRecord(row) &&
    typeof row.id === 'string' &&
    typeof row.name === 'string' &&
    (row.role === 'OWNER' || row.role === 'EDITOR' || row.role === 'VIEWER') &&
    Number.isSafeInteger(row.version)
  );
}

function validFolder(folder: unknown): folder is Folder {
  return (
    isRecord(folder) &&
    typeof folder.id === 'string' &&
    typeof folder.name === 'string' &&
    (folder.parentId === null || typeof folder.parentId === 'string') &&
    Number.isSafeInteger(folder.version)
  );
}

function validRequest(row: unknown): row is RequestRow {
  return (
    isRecord(row) &&
    typeof row.id === 'string' &&
    typeof row.name === 'string' &&
    typeof row.method === 'string' &&
    (row.folderId === null || typeof row.folderId === 'string') &&
    Number.isSafeInteger(row.version) &&
    isSharedRequestDefinition(row.definition)
  );
}

function workspaceList(value: unknown): SharedWorkspace[] {
  if (!Array.isArray(value) || !(value as unknown[]).every(validWorkspace))
    throw new Error('Invalid workspace list from API.');
  return value as SharedWorkspace[];
}

function content(value: unknown): Snapshot {
  if (
    !value ||
    typeof value !== 'object' ||
    !('folders' in value) ||
    !('requests' in value) ||
    !Array.isArray(value.folders) ||
    !Array.isArray(value.requests) ||
    !('version' in value) ||
    !Number.isSafeInteger(value.version) ||
    !('changeSeq' in value) ||
    typeof value.changeSeq !== 'string' ||
    !(value.folders as unknown[]).every(validFolder) ||
    !(value.requests as unknown[]).every(validRequest)
  )
    throw new Error('Invalid shared workspace data from API.');
  return value as Snapshot;
}

function emptyDefinition() {
  return {
    schemaVersion: 1,
    name: 'New request',
    method: 'GET',
    url: 'https://postman-echo.com/get',
    params: [],
    headers: [],
    variables: [],
    extractions: [],
    body: { mode: 'none', text: '', sensitive: false },
    auth: {
      type: 'none',
      token: '',
      username: '',
      password: '',
      key: 'X-API-Key',
      location: 'header',
    },
    preScript: '',
    postScript: '',
  };
}

export function SharedWorkspaces({
  onOpenLocalCopy,
  localRequest,
}: {
  onOpenLocalCopy: (request: RequestDefinition) => void;
  localRequest: RequestDefinition;
}) {
  const [signedIn, setSignedIn] = useState(false);
  const [workspaces, setWorkspaces] = useState<SharedWorkspace[]>([]);
  const [selected, setSelected] = useState<string | null>(null);
  const [snapshot, setSnapshot] = useState<Snapshot | null>(null);
  const [draft, setDraft] = useState<Draft | null>(null);
  const draftRef = useRef<Draft | null>(null);
  const [review, setReview] = useState<{
    payload: string;
    signature: string;
    workspaceId: string;
  } | null>(null);
  const [remoteChanged, setRemoteChanged] = useState(false);
  const [busy, setBusy] = useState(false);
  const [message, setMessage] = useState('');
  const workspace = workspaces.find((row) => row.id === selected);
  const writable = !!workspace && workspace.role !== 'VIEWER';
  const dirty =
    !!draft && (draft.json !== draft.baseline || draft.folderId !== draft.baselineFolderId);

  useEffect(() => {
    draftRef.current = draft;
  }, [draft]);

  const loadList = useCallback(async () => {
    const session = await storedSession();
    if (!session) {
      setSignedIn(false);
      setWorkspaces([]);
      setSelected(null);
      setSnapshot(null);
      setDraft(null);
      return;
    }
    setSignedIn(true);
    setWorkspaces(workspaceList(await backendRequest('/workspaces')));
  }, []);

  const refresh = useCallback(async (id: string, preserveDraft = true) => {
    let next: Snapshot;
    try {
      next = content(await backendRequest(`/workspaces/${id}/content`));
    } catch (error) {
      if (error instanceof AuthError && (error.status === 401 || error.status === 403)) {
        setSnapshot(null);
        setDraft(null);
        setSelected(null);
        if (error.status === 401) setSignedIn(false);
      }
      throw error;
    }
    setSnapshot(next);
    if (preserveDraft) {
      const current = draftRef.current;
      if (current) {
        const remote = next.requests.find((row) => row.id === current.id);
        if (current.json !== current.baseline || current.folderId !== current.baselineFolderId) {
          if (remote?.version !== current.version) setRemoteChanged(true);
        } else if (!remote) setDraft(null);
        else {
          const json = JSON.stringify(remote.definition, null, 2);
          setDraft({
            id: remote.id,
            folderId: remote.folderId,
            baselineFolderId: remote.folderId,
            version: remote.version,
            json,
            baseline: json,
          });
        }
      }
    } else {
      setDraft(null);
      setRemoteChanged(false);
    }
  }, []);

  useEffect(() => {
    const accountChanged = () => {
      void loadList().catch((error: unknown) =>
        setMessage(error instanceof Error ? error.message : 'Could not load shared workspaces.'),
      );
    };
    const sessionChanged = (
      changes: Record<string, { oldValue?: unknown; newValue?: unknown }>,
      area: string,
    ) => {
      if (area === 'session' && sessionKey in changes) accountChanged();
    };
    accountChanged();
    browser.storage.onChanged.addListener(sessionChanged);
    return () => browser.storage.onChanged.removeListener(sessionChanged);
  }, [loadList]);

  useEffect(() => {
    if (!selected || !signedIn) return;
    const initial = window.setTimeout(() => {
      void refresh(selected).catch((error: unknown) =>
        setMessage(error instanceof Error ? error.message : 'Could not load shared content.'),
      );
    }, 0);
    const timer = window.setInterval(() => {
      void refresh(selected).catch((error: unknown) =>
        setMessage(
          error instanceof Error
            ? error.message
            : 'Shared workspace is offline. Unsaved changes were kept.',
        ),
      );
    }, 20_000);
    return () => {
      window.clearTimeout(initial);
      window.clearInterval(timer);
    };
  }, [selected, signedIn, refresh]);

  async function run(action: () => Promise<void>) {
    setBusy(true);
    setMessage('');
    try {
      await action();
    } catch (error) {
      if (error instanceof AuthError && error.status === 409)
        setMessage(
          'Conflict: another user changed this item. Your draft is kept. Refresh and compare before saving.',
        );
      else
        setMessage(error instanceof Error ? error.message : 'Shared workspace operation failed.');
    } finally {
      setBusy(false);
    }
  }

  async function createWorkspace() {
    const name = prompt('Shared workspace name');
    if (!name?.trim()) return;
    await run(async () => {
      const value = (await backendRequest('/workspaces', 'POST', {
        name: name.trim(),
      })) as SharedWorkspace;
      await loadList();
      setSelected(value.id);
    });
  }

  async function createFolder(parentId: string | null = null) {
    if (!selected) return;
    const name = prompt('Folder name');
    if (!name?.trim()) return;
    await run(async () => {
      await backendRequest(`/workspaces/${selected}/folders`, 'POST', {
        id: crypto.randomUUID(),
        name: name.trim(),
        parentId,
      });
      await refresh(selected);
    });
  }

  async function editFolder(folder: Folder) {
    if (!selected) return;
    const name = prompt('Folder name', folder.name);
    if (name === null) return;
    const parentId = prompt('Parent folder ID (blank for root)', folder.parentId ?? '');
    if (parentId === null) return;
    await run(async () => {
      await backendRequest(`/workspaces/${selected}/folders/${folder.id}`, 'PATCH', {
        version: folder.version,
        name,
        parentId: parentId || null,
      });
      await refresh(selected);
    });
  }

  async function deleteFolder(folder: Folder) {
    if (
      !selected ||
      !snapshot ||
      !confirm(`Delete ${folder.name} and its contents from the shared workspace?`)
    )
      return;
    await run(async () => {
      await backendRequest(`/workspaces/${selected}/folders/${folder.id}`, 'DELETE', {
        version: folder.version,
        workspaceVersion: snapshot.version,
      });
      await refresh(selected);
    });
  }

  async function duplicateFolder(folder: Folder) {
    if (!selected) return;
    await run(async () => {
      await backendRequest(`/workspaces/${selected}/folders/${folder.id}/duplicate`, 'POST');
      await refresh(selected);
    });
  }

  function selectRequest(row: RequestRow) {
    if (dirty && !confirm('Discard unsaved shared request changes?')) return;
    const json = JSON.stringify(row.definition, null, 2);
    setDraft({
      id: row.id,
      folderId: row.folderId,
      baselineFolderId: row.folderId,
      version: row.version,
      json,
      baseline: json,
    });
    setRemoteChanged(false);
  }

  function createRequest() {
    if (dirty && !confirm('Discard unsaved shared request changes?')) return;
    const json = JSON.stringify(emptyDefinition(), null, 2);
    setDraft({
      id: crypto.randomUUID(),
      folderId: null,
      baselineFolderId: null,
      version: 0,
      json,
      baseline: '',
    });
    setRemoteChanged(false);
  }

  function prepareLocalRequest() {
    if (dirty && !confirm('Discard unsaved shared request changes?')) return;
    let source: RequestDefinition;
    try {
      source = sanitizedRequest(localRequest);
    } catch (error) {
      setMessage(
        error instanceof Error ? error.message : 'Local request cannot be prepared for sharing.',
      );
      return;
    }
    const definition = {
      schemaVersion: 1,
      name: source.name,
      method: source.method,
      url: source.url,
      params: source.params,
      headers: source.headers,
      variables: source.variables ?? [],
      extractions: source.extractions ?? [],
      body: source.body,
      auth: source.auth ?? {
        type: 'none',
        token: '',
        username: '',
        password: '',
        key: 'X-API-Key',
        location: 'header',
      },
      preScript: source.preScript ?? '',
      postScript: source.postScript ?? '',
    };
    const json = JSON.stringify(definition, null, 2);
    setDraft({
      id: crypto.randomUUID(),
      folderId: null,
      baselineFolderId: null,
      version: 0,
      json,
      baseline: '',
    });
    setRemoteChanged(false);
  }

  function reviewRequest() {
    if (!selected || !draft) return;
    let definition: unknown;
    try {
      definition = JSON.parse(draft.json) as unknown;
    } catch {
      setMessage('The shared request definition must be valid JSON.');
      return;
    }
    const outgoing = {
      id: draft.id,
      folderId: draft.folderId,
      version: draft.version,
      definition,
      reviewed: true,
    };
    setReview({
      payload: JSON.stringify(outgoing, null, 2),
      signature: JSON.stringify([draft.id, draft.folderId, draft.version, draft.json]),
      workspaceId: selected,
    });
  }

  async function publishReviewed() {
    if (
      !selected ||
      !draft ||
      review?.workspaceId !== selected ||
      review.signature !== JSON.stringify([draft.id, draft.folderId, draft.version, draft.json])
    ) {
      setReview(null);
      setMessage('The draft changed after review. Review the current payload again.');
      return;
    }
    const outgoing: unknown = JSON.parse(review.payload) as unknown;
    await run(async () => {
      await backendRequest(
        draft.version === 0
          ? `/workspaces/${selected}/requests`
          : `/workspaces/${selected}/requests/${draft.id}`,
        draft.version === 0 ? 'POST' : 'PATCH',
        outgoing,
      );
      setReview(null);
      await refresh(selected, false);
    });
  }

  async function deleteRequest() {
    if (!selected || !draft || draft.version === 0 || !confirm('Delete this shared request?'))
      return;
    await run(async () => {
      await backendRequest(`/workspaces/${selected}/requests/${draft.id}`, 'DELETE', {
        version: draft.version,
      });
      await refresh(selected, false);
    });
  }

  async function duplicateRequest() {
    if (!selected || !draft || draft.version === 0) return;
    await run(async () => {
      await backendRequest(`/workspaces/${selected}/requests/${draft.id}/duplicate`, 'POST');
      await refresh(selected);
    });
  }

  function openLocalCopy() {
    if (!draft || draft.version === 0) return;
    const row = snapshot?.requests.find((item) => item.id === draft.id);
    if (!row) return;
    const definition = row.definition as {
      name: string;
      method: RequestDefinition['method'];
      url: string;
      params: RequestDefinition['params'];
      headers: RequestDefinition['headers'];
      variables: RequestDefinition['variables'];
      extractions: RequestDefinition['extractions'];
      body: RequestDefinition['body'];
      auth: RequestDefinition['auth'];
      preScript: string;
      postScript: string;
    };
    onOpenLocalCopy({
      id: crypto.randomUUID(),
      type: 'http',
      folderId: null,
      name: definition.name,
      method: definition.method,
      url: definition.url,
      params: definition.params,
      headers: definition.headers,
      variables: definition.variables,
      extractions: definition.extractions,
      body: definition.body,
      auth: definition.auth,
      preScript: definition.preScript,
      postScript: definition.postScript,
    });
  }

  return (
    <section className="shared-workspaces">
      <div className="section-title">
        <h2>Shared workspaces</h2>
        {signedIn && (
          <button disabled={busy} onClick={() => void run(loadList)}>
            Refresh list
          </button>
        )}
      </div>
      {!signedIn ? (
        <p className="muted">
          Sign in above to use shared workspaces. Local workspaces remain available.
        </p>
      ) : (
        <>
          <div className="actions">
            <select
              aria-label="Shared workspace"
              value={selected ?? ''}
              disabled={busy}
              onChange={(event) => {
                if (dirty && !confirm('Discard unsaved shared request changes?')) return;
                setSelected(event.target.value || null);
                setSnapshot(null);
                setDraft(null);
              }}
            >
              <option value="">Select shared workspace</option>
              {workspaces.map((row) => (
                <option key={row.id} value={row.id}>
                  {row.name} ({row.role})
                </option>
              ))}
            </select>
            <button disabled={busy} onClick={() => void createWorkspace()}>
              New shared workspace
            </button>
            {selected && (
              <button disabled={busy} onClick={() => void run(() => refresh(selected))}>
                Refresh content
              </button>
            )}
          </div>
          {snapshot && selected && (
            <>
              <p className="muted">
                Change sequence {snapshot.changeSeq}.{' '}
                {writable ? 'Changes publish only after confirmation.' : 'Read only.'}
              </p>
              <div className="actions">
                <button disabled={busy || !writable} onClick={() => void createFolder()}>
                  New folder
                </button>
                <button disabled={busy || !writable} onClick={createRequest}>
                  New request
                </button>
                <button disabled={busy || !writable} onClick={prepareLocalRequest}>
                  Prepare current local request for sharing
                </button>
              </div>
              <div className="shared-list">
                {snapshot.folders.map((folder) => (
                  <div key={folder.id}>
                    <span>📁 {folder.name}</span>
                    {writable && (
                      <>
                        <button disabled={busy} onClick={() => void createFolder(folder.id)}>
                          Add child
                        </button>
                        <button disabled={busy} onClick={() => void editFolder(folder)}>
                          Edit / move
                        </button>
                        <button disabled={busy} onClick={() => void duplicateFolder(folder)}>
                          Duplicate
                        </button>
                        <button disabled={busy} onClick={() => void deleteFolder(folder)}>
                          Delete
                        </button>
                      </>
                    )}
                  </div>
                ))}
                {snapshot.requests.map((row) => (
                  <button key={row.id} className="saved" onClick={() => selectRequest(row)}>
                    {row.method} {row.name}
                    {row.folderId
                      ? ` · ${snapshot.folders.find((folder) => folder.id === row.folderId)?.name ?? 'folder'}`
                      : ''}
                  </button>
                ))}
              </div>
              {draft && (
                <div className="shared-draft">
                  <label className="field">
                    Folder
                    <select
                      disabled={!writable || busy}
                      value={draft.folderId ?? ''}
                      onChange={(event) =>
                        setDraft({ ...draft, folderId: event.target.value || null })
                      }
                    >
                      <option value="">Root</option>
                      {snapshot.folders.map((folder) => (
                        <option key={folder.id} value={folder.id}>
                          {folder.name}
                        </option>
                      ))}
                    </select>
                  </label>
                  <label className="field">
                    Shared request definition JSON
                    <textarea
                      rows={16}
                      spellCheck={false}
                      disabled={!writable || busy}
                      value={draft.json}
                      onChange={(event) => setDraft({ ...draft, json: event.target.value })}
                    />
                  </label>
                  {remoteChanged && (
                    <p className="callio-account-error">
                      This request changed remotely. Your draft is kept; compare it before
                      publishing.
                    </p>
                  )}
                  {dirty && <p className="muted">Unsaved changes</p>}
                  {draft.version > 0 && (
                    <button disabled={busy} onClick={openLocalCopy}>
                      Open unsaved local copy to run
                    </button>
                  )}
                  {writable && (
                    <div className="actions">
                      <button disabled={busy || remoteChanged} onClick={reviewRequest}>
                        Review and publish
                      </button>
                      <button
                        disabled={busy || draft.version === 0}
                        onClick={() => void deleteRequest()}
                      >
                        Delete request
                      </button>
                      <button
                        disabled={busy || draft.version === 0}
                        onClick={() => void duplicateRequest()}
                      >
                        Duplicate request
                      </button>
                    </div>
                  )}
                  {review?.workspaceId === selected &&
                    review.signature ===
                      JSON.stringify([draft.id, draft.folderId, draft.version, draft.json]) && (
                      <div className="shared-review">
                        <p>
                          Review every field below. Bodies, scripts, URLs, and ordinary headers may
                          contain private values.
                        </p>
                        <textarea
                          aria-label="Exact shared payload"
                          readOnly
                          rows={18}
                          value={review.payload}
                        />
                        <div className="actions">
                          <button
                            disabled={busy || remoteChanged}
                            onClick={() => void publishReviewed()}
                          >
                            Confirm publish to workspace
                          </button>
                          <button disabled={busy} onClick={() => setReview(null)}>
                            Cancel
                          </button>
                        </div>
                      </div>
                    )}
                </div>
              )}
            </>
          )}
        </>
      )}
      {message && (
        <p role="alert" className="callio-account-error">
          {message}
        </p>
      )}
    </section>
  );
}
