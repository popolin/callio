import { useEffect, useRef, useState, type Ref } from 'react';
import type { RequestDefinition } from '../../lib/client/model';
import type { Folder } from '../../lib/client/storage';

export function RequestHeader({
  request,
  folders,
  isSaved,
  dirty,
  disabled,
  saving,
  onRename,
  onSave,
  onCopyLink,
  saveButtonRef,
  saveShortcut,
}: {
  request: RequestDefinition;
  folders: Folder[];
  isSaved: boolean;
  dirty: boolean;
  disabled: boolean;
  saving: boolean;
  onRename: (name: string) => Promise<boolean>;
  onSave: (name?: string) => void;
  onCopyLink: () => void;
  saveButtonRef: Ref<HTMLButtonElement>;
  saveShortcut: string;
}) {
  const [editing, setEditing] = useState(false);
  const [name, setName] = useState(request.name);
  const input = useRef<HTMLInputElement>(null);
  const nameButton = useRef<HTMLButtonElement>(null);
  const finished = useRef(false);
  const restoreFocus = useRef(false);
  useEffect(() => {
    if (!editing && !disabled && restoreFocus.current) {
      nameButton.current?.focus();
      restoreFocus.current = false;
    }
  }, [editing, disabled]);
  const path: string[] = [];
  const visited = new Set<string>();
  let parent = request.folderId;
  while (parent && !visited.has(parent)) {
    visited.add(parent);
    const folder = folders.find((row) => row.id === parent);
    if (!folder) break;
    path.unshift(folder.name);
    parent = folder.parentId;
  }
  function valid() {
    if (name.trim()) return true;
    input.current?.setCustomValidity('Enter a request name.');
    input.current?.reportValidity();
    input.current?.focus();
    return false;
  }
  async function confirmRename() {
    if (finished.current || !valid()) return;
    finished.current = true;
    restoreFocus.current = true;
    setEditing(false);
    if (name.trim() !== request.name && !(await onRename(name.trim()))) {
      finished.current = false;
      setEditing(true);
    }
  }
  return (
    <div className="section-title request-header">
      <h2 className="request-breadcrumb" title={[...path, request.name].join(' / ')}>
        <svg
          className="request-kind-icon"
          width="18"
          height="18"
          viewBox="0 0 24 24"
          fill="none"
          stroke="currentColor"
          strokeWidth="1.6"
          aria-hidden="true"
        >
          <circle cx="12" cy="12" r="9" />
          <ellipse cx="12" cy="12" rx="4" ry="9" />
          <path d="M3 12h18" />
        </svg>
        {path.length > 0 && (
          <>
            <span className="breadcrumb-folders">{path.join(' / ')}</span>
            <span className="breadcrumb-separator" aria-hidden="true">
              /
            </span>
          </>
        )}
        {editing ? (
          <input
            ref={input}
            autoFocus
            required
            aria-label="Request name"
            value={name}
            onFocus={(event) => event.currentTarget.select()}
            onChange={(event) => {
              event.currentTarget.setCustomValidity('');
              setName(event.target.value);
            }}
            onBlur={() => {
              void confirmRename();
            }}
            onKeyDown={(event) => {
              if (event.key === 'Enter') {
                event.preventDefault();
                void confirmRename();
              }
              if (event.key === 'Escape') {
                event.preventDefault();
                finished.current = true;
                restoreFocus.current = true;
                setEditing(false);
              }
            }}
          />
        ) : (
          <button
            ref={nameButton}
            className="breadcrumb-name"
            disabled={disabled}
            aria-label={`Rename request ${request.name}`}
            title="Click to rename request"
            onClick={() => {
              finished.current = false;
              setName(request.name);
              setEditing(true);
            }}
          >
            {request.name}
          </button>
        )}
        {dirty && (
          <small className="request-unsaved" title="Unsaved changes" aria-label="Unsaved changes">
            *
          </small>
        )}
      </h2>
      <div className="actions">
        <button
          ref={saveButtonRef}
          disabled={disabled}
          title={`Save (${saveShortcut})`}
          onMouseDown={(event) => {
            if (editing) event.preventDefault();
          }}
          onClick={() => {
            if (editing) {
              if (!valid()) return;
              finished.current = true;
              setEditing(false);
              onSave(name.trim());
            } else onSave();
          }}
        >
          {saving ? 'Saving…' : 'Save'}
        </button>
        <span
          title={
            isSaved ? 'Copy local request link' : 'Save this request before copying its local link'
          }
        >
          <button
            className="icon-button"
            disabled={disabled || !isSaved}
            aria-label={
              isSaved ? 'Copy local request link' : 'Copy local request link (save request first)'
            }
            onClick={onCopyLink}
          >
            <svg
              width="17"
              height="17"
              viewBox="0 0 24 24"
              fill="none"
              stroke="currentColor"
              strokeWidth="1.8"
              strokeLinecap="round"
              aria-hidden="true"
            >
              <path
                d="m10 13 4-4M8 16l-1 1a4 4 0 0 1-6-6l5-5a4 4 0 0 1 6 0m0 12a4 4 0 0 0 6 0l5-5a4 4 0 0 0-6-6l-1 1"
                transform="translate(1 1) scale(.9)"
              />
            </svg>
          </button>
        </span>
      </div>
    </div>
  );
}
