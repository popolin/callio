import {
  createContext,
  useCallback,
  useContext,
  useEffect,
  useRef,
  useState,
  type CSSProperties,
  type ReactNode,
} from 'react';
import type { RequestDefinition } from '../../lib/client/model';
import type { Configuration, Session } from '../../lib/client/context';
import { curlSnippet } from '../../lib/client/curl';
import { RequestVariables } from './RequestVariables';

export type VariableInspectionContextValue = {
  request: RequestDefinition;
  config: Configuration | null;
  session: Session;
  openVariables: () => void;
};
export const VariableInspectionContext = createContext<VariableInspectionContextValue | null>(null);
export const useVariableInspection = () => useContext(VariableInspectionContext);

export function RequestTools({
  request,
  config,
  session,
  lastExecuted,
  setSession,
  disabled,
  children,
}: {
  request: RequestDefinition;
  config: Configuration | null;
  session: Session;
  lastExecuted: RequestDefinition | null;
  setSession: (session: Session) => void;
  disabled: boolean;
  children: ReactNode;
}) {
  const workspace = useRef<HTMLDivElement>(null);
  const [workspaceWidth, setWorkspaceWidth] = useState(0);
  const [preferredWidth, setPreferredWidth] = useState(360);
  const [widthError, setWidthError] = useState('');
  const widthEdited = useRef(false);
  const drag = useRef<{ x: number; width: number; latest: number } | null>(null);
  const [resizing, setResizing] = useState(false);
  const maxWidth = Math.max(260, Math.min(600, workspaceWidth - 366));
  const drawerWidth = Math.max(260, Math.min(preferredWidth, maxWidth));
  const docked = workspaceWidth >= 320 + 260 + 6 + 40;
  const [active, setActive] = useState<'variables' | 'code' | null>(null);
  const [message, setMessage] = useState('');
  const [showCurrent, setShowCurrent] = useState(false);
  const variablesButton = useRef<HTMLButtonElement>(null);
  const codeButton = useRef<HTMLButtonElement>(null);
  const drawer = useRef<HTMLDivElement>(null);
  useEffect(() => {
    const observer = new ResizeObserver(([entry]) => {
      if (entry) setWorkspaceWidth(entry.contentRect.width);
    });
    if (workspace.current) observer.observe(workspace.current);
    void browser.storage.local
      .get('callio:drawer-width:v1')
      .then((data) => {
        const value = data['callio:drawer-width:v1'];
        if (!widthEdited.current && typeof value === 'number' && Number.isFinite(value))
          setPreferredWidth(Math.max(260, Math.min(value, 600)));
      })
      .catch(() => setWidthError('Could not load the preferred panel width.'));
    return () => observer.disconnect();
  }, []);
  const persistWidth = useCallback((width: number) => {
    widthEdited.current = true;
    setPreferredWidth(width);
    setWidthError('');
    void browser.storage.local
      .set({ 'callio:drawer-width:v1': width })
      .catch(() => setWidthError('Could not save the preferred panel width.'));
  }, []);
  const finishResize = useCallback(() => {
    if (!drag.current) return;
    persistWidth(drag.current.latest);
    drag.current = null;
    setResizing(false);
  }, [persistWidth]);
  const close = useCallback(() => {
    finishResize();
    setActive(null);
    (active === 'variables' ? variablesButton : codeButton).current?.focus();
  }, [active, finishResize]);
  useEffect(() => {
    if (!active) return;
    drawer.current?.focus();
    const escape = (event: KeyboardEvent) => {
      if (
        event.key === 'Escape' &&
        !event.defaultPrevented &&
        !document.querySelector('[role="menu"]')
      ) {
        event.preventDefault();
        close();
      }
    };
    document.addEventListener('keydown', escape);
    return () => document.removeEventListener('keydown', escape);
  }, [active, close]);
  let currentSnippet = '',
    currentError = '',
    executedSnippet = '';
  if (active === 'code' && config) {
    try {
      currentSnippet = curlSnippet(request, config, session);
    } catch (value) {
      currentError = value instanceof Error ? value.message : 'Could not generate snippet.';
    }
    if (lastExecuted) executedSnippet = curlSnippet(request, config, session, lastExecuted);
  }
  const differs = !!lastExecuted && (currentError !== '' || currentSnippet !== executedSnippet);
  const usingExecuted = differs && !showCurrent;
  const snippet = usingExecuted ? executedSnippet : currentSnippet;
  const error = usingExecuted ? '' : currentError;
  return (
    <div
      ref={workspace}
      className={`request-workspace ${active && docked ? 'drawer-docked' : ''} ${resizing ? 'drawer-resizing' : ''}`}
      style={{ '--drawer-width': `${drawerWidth}px` } as CSSProperties}
    >
      <VariableInspectionContext.Provider
        value={{
          request,
          config,
          session,
          openVariables: () => {
            setActive('variables');
            setMessage('');
          },
        }}
      >
        <div className="request-workspace-editor">{children}</div>
      </VariableInspectionContext.Provider>
      <div className="request-tools" role="group" aria-label="Request tools">
        <button
          ref={variablesButton}
          className="icon-button"
          aria-label="Variables"
          title="Variables"
          aria-expanded={active === 'variables'}
          aria-controls={active === 'variables' ? 'request-tool-panel' : undefined}
          onClick={() => {
            if (active === 'variables') close();
            else setActive('variables');
            setMessage('');
          }}
        >
          <svg
            width="18"
            height="18"
            viewBox="0 0 24 24"
            fill="none"
            stroke="currentColor"
            strokeWidth="1.8"
            aria-hidden="true"
          >
            <path d="M8 3H6v6l-3 3 3 3v6h2m8-18h2v6l3 3-3 3v6h-2M10 9l4 6m0-6-4 6" />
          </svg>
        </button>
        <button
          ref={codeButton}
          className="icon-button"
          aria-label="Code Snippet"
          title="Code Snippet (cURL)"
          aria-expanded={active === 'code'}
          aria-controls={active === 'code' ? 'request-tool-panel' : undefined}
          onClick={() => {
            if (active === 'code') close();
            else setActive('code');
            setMessage('');
          }}
        >
          <svg
            width="19"
            height="19"
            viewBox="0 0 24 24"
            fill="none"
            stroke="currentColor"
            strokeWidth="1.8"
            aria-hidden="true"
          >
            <path d="m7 7-5 5 5 5m10-10 5 5-5 5M14 4l-4 16" />
          </svg>
        </button>
      </div>
      {active && docked && (
        <div
          className="drawer-divider"
          role="separator"
          tabIndex={0}
          aria-label="Resize right panel"
          title="Drag to resize panel; use Left/Right arrow keys"
          aria-orientation="vertical"
          aria-controls="request-tool-panel"
          aria-valuemin={260}
          aria-valuemax={Math.floor(maxWidth)}
          aria-valuenow={Math.round(drawerWidth)}
          onPointerDown={(event) => {
            if (event.button !== 0) return;
            event.preventDefault();
            event.currentTarget.focus();
            event.currentTarget.setPointerCapture(event.pointerId);
            widthEdited.current = true;
            drag.current = { x: event.clientX, width: drawerWidth, latest: drawerWidth };
            setResizing(true);
          }}
          onPointerMove={(event) => {
            if (!drag.current) return;
            const width = Math.max(
              260,
              Math.min(maxWidth, drag.current.width + drag.current.x - event.clientX),
            );
            drag.current.latest = width;
            setPreferredWidth(width);
          }}
          onPointerUp={(event) => {
            finishResize();
            if (event.currentTarget.hasPointerCapture(event.pointerId))
              event.currentTarget.releasePointerCapture(event.pointerId);
          }}
          onPointerCancel={finishResize}
          onLostPointerCapture={finishResize}
          onKeyDown={(event) => {
            const step = event.shiftKey ? 50 : 10;
            const next =
              event.key === 'ArrowLeft'
                ? drawerWidth + step
                : event.key === 'ArrowRight'
                  ? drawerWidth - step
                  : event.key === 'Home'
                    ? 260
                    : event.key === 'End'
                      ? maxWidth
                      : null;
            if (next === null) return;
            event.preventDefault();
            const width = Math.max(260, Math.min(next, maxWidth));
            setPreferredWidth(width);
            persistWidth(width);
          }}
        />
      )}
      {active && (
        <div
          ref={drawer}
          tabIndex={-1}
          id="request-tool-panel"
          className="request-tool-panel"
          role="region"
          aria-label={active === 'variables' ? 'Variables' : 'Code Snippet'}
        >
          <div className="section-title">
            <h2>{active === 'variables' ? 'Variables' : 'Code Snippet'}</h2>
            <button
              className="icon-button"
              aria-label="Close request tool panel"
              title="Close drawer (Escape)"
              onClick={close}
            >
              ×
            </button>
          </div>
          <div className="request-drawer-content">
            {widthError && (
              <p className="muted" role="status">
                {widthError}
              </p>
            )}
            {!config ? (
              <p className="muted">Loading request settings…</p>
            ) : active === 'variables' ? (
              <fieldset disabled={disabled}>
                <RequestVariables
                  request={request}
                  config={config}
                  session={session}
                  setSession={setSession}
                />
              </fieldset>
            ) : (
              <>
                <p className="muted">Language: cURL</p>
                <p className="muted">
                  {usingExecuted
                    ? 'Generated from the last executed request.'
                    : 'Generated from the current request configuration.'}
                </p>
                {differs && (
                  <button
                    type="button"
                    onClick={() => {
                      setShowCurrent(!showCurrent);
                      setMessage('');
                    }}
                  >
                    {usingExecuted ? 'Show current configuration' : 'Show last executed request'}
                  </button>
                )}
                {error ? (
                  <p className="message error" role="alert">
                    {error}
                  </p>
                ) : (
                  <>
                    <button
                      className="icon-button"
                      aria-label="Copy cURL"
                      title="Copy cURL"
                      onClick={() => {
                        void navigator.clipboard.writeText(snippet).then(
                          () => setMessage('cURL copied.'),
                          () => setMessage('Clipboard unavailable. Copy the displayed snippet.'),
                        );
                      }}
                    >
                      <svg
                        width="17"
                        height="17"
                        viewBox="0 0 24 24"
                        fill="none"
                        stroke="currentColor"
                        strokeWidth="1.8"
                        aria-hidden="true"
                      >
                        <rect x="8" y="8" width="12" height="13" rx="2" />
                        <path d="M16 8V3H3v13h5" />
                      </svg>
                    </button>
                    <pre className="curl-snippet">{snippet}</pre>
                  </>
                )}
                {message && (
                  <p role="status" className="muted">
                    {message}
                  </p>
                )}
              </>
            )}
          </div>
        </div>
      )}
    </div>
  );
}
