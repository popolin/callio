import { useCallback, useEffect, useRef, useState, type ReactNode } from 'react';
import type { RequestDefinition } from '../../lib/client/model';
import {
  deleteRequest,
  descendantIds,
  duplicateFolder,
  duplicateRequest,
  moveRequest,
  moveRequestToWorkspace,
  moveFolderToWorkspace,
  putFolder,
  removeFolder,
  renameRequest,
  type Folder,
  type Workspace,
} from '../../lib/client/storage';
import { SidebarMenu, type SidebarAction } from './SidebarMenu';

const creationItems = [
  { type: 'http', label: 'HTTP Request' },
  { type: 'folder', label: 'Folder' },
] as const;
const dragType = 'application/x-callio-request';

function FolderIcon({ open }: { open: boolean }) {
  return (
    <svg
      className="folder-icon"
      data-icon={open ? 'folder-open' : 'folder'}
      width="16"
      height="16"
      viewBox="0 0 24 24"
      fill="none"
      stroke="currentColor"
      strokeWidth="1.7"
      strokeLinecap="round"
      strokeLinejoin="round"
      aria-hidden="true"
    >
      {open ? (
        <>
          <path d="M3 18V6a2 2 0 0 1 2-2h5l2 3h7a2 2 0 0 1 2 2v2" />
          <path d="M3 20h15a2 2 0 0 0 2-1.5l2-7.5H7l-4 9Z" />
        </>
      ) : (
        <path d="M3 18V6a2 2 0 0 1 2-2h5l2 3h7a2 2 0 0 1 2 2v9a2 2 0 0 1-2 2H5a2 2 0 0 1-2-2Z" />
      )}
    </svg>
  );
}

export function SavedRequests({
  requests,
  folders,
  currentId,
  disabled,
  ready,
  onOpen,
  onCreate,
  onMutation,
  onCopyLink,
  collapseControl,
  environmentControls,
  workspaces,
  activeWorkspaceId,
}: {
  collapseControl?: ReactNode;
  environmentControls?: ReactNode;
  workspaces: Workspace[];
  activeWorkspaceId: string;
  requests: RequestDefinition[];
  folders: Folder[];
  currentId: string;
  disabled: boolean;
  ready: boolean;
  onOpen: (request: RequestDefinition) => boolean;
  onCreate: (folderId: string | null) => void;
  onMutation: (action: () => Promise<void>) => Promise<boolean>;
  onCopyLink: (type: 'folder' | 'request', id: string) => void;
}) {
  const [selected, setSelected] = useState<string | null>(null);
  const [collapsed, setCollapsed] = useState<Set<string>>(new Set());
  const [menu, setMenu] = useState<string | null>(null);
  const [editing, setEditing] = useState<{
    type: 'folder' | 'request';
    id: string;
    name: string;
  } | null>(null);
  const [dragging, setDragging] = useState<string | null>(null);
  const [dropTarget, setDropTarget] = useState<string | null>(null);
  const handledLink = useRef<string | null>(null);
  const draggedId = useRef<string | null>(null);
  const suppressClickUntil = useRef(0);
  const cancelRename = useRef(false);
  const restoreFocus = useRef<string | null>(null);
  const itemButtons = useRef(new Map<string, HTMLButtonElement>());
  const sidebar = useRef<HTMLElement>(null);
  const selection = folders.some((f) => f.id === selected) ? selected : null;
  const expandAncestors = useCallback(
    (id: string | null) =>
      setCollapsed((value) => {
        const next = new Set(value);
        while (id) {
          next.delete(id);
          id = folders.find((f) => f.id === id)?.parentId ?? null;
        }
        return next;
      }),
    [folders],
  );
  useEffect(() => {
    if (!editing && !disabled && restoreFocus.current) {
      itemButtons.current.get(restoreFocus.current)?.focus();
      restoreFocus.current = null;
    }
  }, [editing, disabled]);
  useEffect(() => {
    if (!ready) return;
    const navigate = () => {
      if (handledLink.current === location.hash) return;
      const params = new URLSearchParams(location.hash.slice(1));
      const folderId = params.get('folder');
      if (folderId && folders.some((f) => f.id === folderId)) {
        setSelected(folderId);
        expandAncestors(folderId);
      } else if (params.get('request') === currentId && requests.some((r) => r.id === currentId)) {
        setSelected(null);
        expandAncestors(requests.find((r) => r.id === params.get('request'))?.folderId ?? null);
      } else return;
      handledLink.current = location.hash;
      requestAnimationFrame(() =>
        itemButtons.current
          .get(folderId ? `folder:${folderId}` : `request:${currentId}`)
          ?.scrollIntoView({ block: 'nearest' }),
      );
    };
    navigate();
    window.addEventListener('hashchange', navigate);
    return () => window.removeEventListener('hashchange', navigate);
  }, [ready, folders, requests, currentId, expandAncestors]);
  const stopDrag = () => {
    draggedId.current = null;
    setDragging(null);
    setDropTarget(null);
    suppressClickUntil.current = performance.now() + 300;
  };
  useEffect(() => {
    document.addEventListener('dragend', stopDrag);
    document.addEventListener('drop', stopDrag);
    return () => {
      document.removeEventListener('dragend', stopDrag);
      document.removeEventListener('drop', stopDrag);
    };
  }, []);
  const menuProps = (key: string, label: string, actions: SidebarAction[]) => ({
    label,
    actions,
    disabled,
    open: menu === key,
    onToggle: () => setMenu(menu === key ? null : key),
    onClose: () => setMenu(null),
    className: 'item-actions',
  });
  async function create(type: (typeof creationItems)[number]['type'], parent: string | null) {
    if (type === 'http') {
      expandAncestors(parent);
      onCreate(parent);
      return;
    }
    const folder = {
      id: crypto.randomUUID(),
      name: 'New folder',
      parentId: parent,
      workspaceId: activeWorkspaceId,
    };
    if (await onMutation(() => putFolder(folder))) {
      expandAncestors(parent);
      setSelected(folder.id);
      setEditing({ type: 'folder', id: folder.id, name: folder.name });
    }
  }
  const startRename = (type: 'folder' | 'request', item: { id: string; name: string }) =>
    setEditing({ type, id: item.id, name: item.name });
  async function finishRename() {
    if (!editing) return;
    const current = editing;
    if (!current.name.trim()) return; // Keep the input mounted until a valid name or Escape.
    restoreFocus.current = `${current.type}:${current.id}`;
    setEditing(null);
    const original =
      current.type === 'folder'
        ? folders.find((f) => f.id === current.id)
        : requests.find((r) => r.id === current.id);
    if (original && current.name.trim() !== original.name) {
      const success = await onMutation(() =>
        current.type === 'folder'
          ? putFolder({ ...(original as Folder), name: current.name })
          : renameRequest(current.id, current.name),
      );
      if (!success) setEditing(current);
    }
  }
  function renameInput(type: 'folder' | 'request', id: string) {
    return (
      <input
        autoFocus
        required
        aria-label={`${type === 'folder' ? 'Folder' : 'Request'} name`}
        aria-invalid={!editing?.name.trim()}
        value={editing?.name ?? ''}
        onFocus={(event) => {
          cancelRename.current = false;
          event.currentTarget.select();
        }}
        onChange={(event) =>
          setEditing((value) => (value ? { ...value, name: event.target.value } : value))
        }
        onBlur={() => {
          if (cancelRename.current) {
            cancelRename.current = false;
            return;
          }
          void finishRename();
        }}
        onKeyDown={(event) => {
          if (event.key === 'Enter') {
            event.preventDefault();
            if (!editing?.name.trim()) event.currentTarget.reportValidity();
            else event.currentTarget.blur();
          }
          if (event.key === 'Escape') {
            event.preventDefault();
            cancelRename.current = true;
            restoreFocus.current = `${type}:${id}`;
            setEditing(null);
          }
        }}
      />
    );
  }
  async function deleteFolder(folder: Folder) {
    const subtree = descendantIds(folders, folder.id);
    const count = requests.filter((r) => r.folderId && subtree.has(r.folderId)).length;
    if (
      !confirm(
        `Delete “${folder.name}”, ${subtree.size - 1} nested folder(s) and ${count} request(s)? This cannot be undone. Unsaved edits to deleted requests will be discarded.`,
      )
    )
      return;
    if (await onMutation(() => removeFolder(folder.id))) {
      if (selection && subtree.has(selection)) setSelected(folder.parentId);
      sidebar.current?.querySelector<HTMLButtonElement>('[aria-label="Create new item"]')?.focus();
    }
  }
  async function deleteSavedRequest(request: RequestDefinition) {
    if (
      !confirm(
        `Delete request “${request.name}”? This cannot be undone. Any unsaved edits to this request will be discarded.`,
      )
    )
      return;
    if (
      await onMutation(async () => {
        await deleteRequest(request.id);
      })
    )
      sidebar.current?.querySelector<HTMLButtonElement>('[aria-label="Create new item"]')?.focus();
  }
  function contents(parentId: string | null): React.ReactNode {
    return (
      <ul className="folder-list" id={parentId ? `folder-contents-${parentId}` : undefined}>
        {folders
          .filter((f) => f.parentId === parentId)
          .map((folder) => {
            const key = `folder:${folder.id}`;
            const actions: SidebarAction[] = [
              {
                label: 'Add request',
                run: () => {
                  void create('http', folder.id);
                },
              },
              {
                label: 'Add folder',
                run: () => {
                  void create('folder', folder.id);
                },
              },
              'separator',
              { label: 'Rename', run: () => startRename('folder', folder) },
              ...workspaces
                .filter((w) => w.id !== activeWorkspaceId)
                .map((w): SidebarAction => ({
                  label: `Move to ${w.name}`,
                  run: () => {
                    void onMutation(() => moveFolderToWorkspace(folder.id, w.id));
                  },
                })),
              {
                label: 'Duplicate',
                run: () => {
                  void onMutation(() => duplicateFolder(folder.id));
                },
              },
              {
                label: 'Delete',
                danger: true,
                run: () => {
                  void deleteFolder(folder);
                },
              },
              'separator',
              { label: 'Copy link', run: () => onCopyLink('folder', folder.id) },
            ];
            return (
              <li key={folder.id}>
                <div
                  className={`sidebar-row folder-row ${selection === folder.id ? 'is-selected' : ''} ${menu === key ? 'menu-open' : ''} ${dropTarget === folder.id ? 'drop-target' : ''}`}
                  onDragOver={(event) => {
                    if (
                      disabled ||
                      !draggedId.current ||
                      !event.dataTransfer.types.includes(dragType)
                    )
                      return;
                    event.preventDefault();
                    event.stopPropagation();
                    event.dataTransfer.dropEffect = 'move';
                    setDropTarget(folder.id);
                  }}
                  onDragLeave={(event) => {
                    if (!event.currentTarget.contains(event.relatedTarget as Node | null))
                      setDropTarget((value) => (value === folder.id ? null : value));
                  }}
                  onDrop={(event) => {
                    event.preventDefault();
                    event.stopPropagation();
                    const id = event.dataTransfer.getData(dragType);
                    const valid =
                      !disabled && id === draggedId.current && requests.some((r) => r.id === id);
                    stopDrag();
                    if (valid)
                      void onMutation(() => moveRequest(id, folder.id)).then((success) => {
                        if (success) expandAncestors(folder.id);
                      });
                  }}
                >
                  {editing?.type === 'folder' && editing.id === folder.id ? (
                    renameInput('folder', folder.id)
                  ) : (
                    <button
                      ref={(element) => {
                        if (element) itemButtons.current.set(key, element);
                        else itemButtons.current.delete(key);
                      }}
                      disabled={disabled}
                      className="folder-name"
                      aria-expanded={!collapsed.has(folder.id)}
                      aria-controls={
                        !collapsed.has(folder.id) ? `folder-contents-${folder.id}` : undefined
                      }
                      onClick={() => {
                        setSelected(folder.id);
                        setCollapsed((value) => {
                          const next = new Set(value);
                          if (next.has(folder.id)) next.delete(folder.id);
                          else next.add(folder.id);
                          return next;
                        });
                      }}
                    >
                      <FolderIcon open={!collapsed.has(folder.id)} />
                      <span>{folder.name}</span>
                    </button>
                  )}
                  <SidebarMenu {...menuProps(key, `Actions for ${folder.name}`, actions)} />
                </div>
                {!collapsed.has(folder.id) && contents(folder.id)}
              </li>
            );
          })}
        {requests
          .filter(
            (r) =>
              (r.folderId && folders.some((f) => f.id === r.folderId) ? r.folderId : null) ===
              parentId,
          )
          .map((request) => {
            const key = `request:${request.id}`;
            const actions: SidebarAction[] = [
              { label: 'Copy link', run: () => onCopyLink('request', request.id) },
              'separator',
              { label: 'Rename', run: () => startRename('request', request) },
              ...workspaces
                .filter((w) => w.id !== activeWorkspaceId)
                .map((w): SidebarAction => ({
                  label: `Move to ${w.name}`,
                  run: () => {
                    void onMutation(() => moveRequestToWorkspace(request.id, w.id));
                  },
                })),
              {
                label: 'Duplicate',
                run: () => {
                  void onMutation(() => duplicateRequest(request.id));
                },
              },
              {
                label: 'Delete',
                danger: true,
                run: () => {
                  void deleteSavedRequest(request);
                },
              },
            ];
            return (
              <li key={request.id}>
                <div
                  className={`sidebar-row request-row ${currentId === request.id ? 'is-selected' : ''} ${menu === key ? 'menu-open' : ''} ${dragging === request.id ? 'dragging' : ''}`}
                >
                  {editing?.type === 'request' && editing.id === request.id ? (
                    renameInput('request', request.id)
                  ) : (
                    <button
                      ref={(element) => {
                        if (element) itemButtons.current.set(key, element);
                        else itemButtons.current.delete(key);
                      }}
                      draggable={!disabled}
                      onDragStart={(event) => {
                        setMenu(null);
                        draggedId.current = request.id;
                        setDragging(request.id);
                        event.dataTransfer.effectAllowed = 'move';
                        event.dataTransfer.setData(dragType, request.id);
                        event.dataTransfer.setData('text/plain', request.name);
                      }}
                      disabled={disabled}
                      className="saved"
                      aria-current={currentId === request.id ? 'true' : undefined}
                      onClick={() => {
                        if (performance.now() < suppressClickUntil.current) return;
                        if (onOpen(request)) setSelected(null);
                      }}
                    >
                      <strong>{request.method}</strong>
                      <span>{request.name}</span>
                    </button>
                  )}
                  <SidebarMenu {...menuProps(key, `Actions for ${request.name}`, actions)} />
                </div>
              </li>
            );
          })}
      </ul>
    );
  }
  return (
    <>
      <div className="sidebar-top-row">{collapseControl}</div>
      {environmentControls}
      <aside ref={sidebar}>
        <div className="section-title">
          <h2>
            Saved requests <small>{ready ? requests.length : '…'}</small>
          </h2>
          <div className="actions saved-header-actions">
            <SidebarMenu
              label="Create new item"
              icon="+"
              disabled={disabled || !ready}
              actions={creationItems.map((item) => ({
                label: item.label,
                run: () => {
                  void create(item.type, null);
                },
              }))}
              open={menu === 'create'}
              onToggle={() => setMenu(menu === 'create' ? null : 'create')}
              onClose={() => setMenu(null)}
            />
          </div>
        </div>
        {!ready ? (
          <p className="muted">Loading local requests…</p>
        ) : (
          <>
            {!requests.length && !folders.length && (
              <p className="muted">Use + to create a request or folder.</p>
            )}
            <nav aria-label="Saved requests">{contents(null)}</nav>
          </>
        )}
      </aside>
    </>
  );
}
