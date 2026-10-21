import { useEffect, useRef, useState, type CSSProperties, type ReactNode } from 'react';

const storageKey = 'callio:workspace-layout:v1';
export function WorkspaceLayout({
  hidden,
  sidebar,
  children,
}: {
  hidden: boolean;
  sidebar: (collapseControl: ReactNode) => ReactNode;
  children: ReactNode;
}) {
  const root = useRef<HTMLDivElement>(null);
  const [available, setAvailable] = useState(0);
  const [preferred, setPreferred] = useState(260);
  const [collapsed, setCollapsed] = useState(false);
  const [resizing, setResizing] = useState(false);
  const [error, setError] = useState('');
  const edited = useRef(false);
  const drag = useRef<{ x: number; width: number; latest: number } | null>(null);
  const stacked = available < 566;
  const maximum = Math.max(180, Math.min(420, available - 382));
  const width = Math.max(180, Math.min(preferred, maximum));
  useEffect(() => {
    const observer = new ResizeObserver(([entry]) => {
      if (entry) setAvailable(entry.contentRect.width);
    });
    if (root.current) observer.observe(root.current);
    void browser.storage.local
      .get(storageKey)
      .then((data) => {
        const value = data[storageKey] as
          { sidebarWidth?: number; sidebarCollapsed?: boolean } | undefined;
        if (edited.current || !value) return;
        if (typeof value.sidebarWidth === 'number' && Number.isFinite(value.sidebarWidth))
          setPreferred(Math.max(180, Math.min(420, value.sidebarWidth)));
        if (typeof value.sidebarCollapsed === 'boolean') setCollapsed(value.sidebarCollapsed);
      })
      .catch(() => setError('Could not load sidebar layout preferences.'));
    return () => observer.disconnect();
  }, []);
  function persist(sidebarWidth: number, sidebarCollapsed: boolean) {
    edited.current = true;
    setError('');
    void browser.storage.local
      .set({ [storageKey]: { sidebarWidth, sidebarCollapsed } })
      .catch(() => setError('Could not save sidebar layout preferences.'));
  }
  function finishResize() {
    if (!drag.current) return;
    persist(drag.current.latest, collapsed);
    drag.current = null;
    setResizing(false);
  }
  function toggle() {
    finishResize();
    setCollapsed(!collapsed);
    persist(preferred, !collapsed);
    requestAnimationFrame(() =>
      root.current
        ?.querySelector<HTMLButtonElement>(
          collapsed
            ? '[aria-label="Collapse Saved Requests"]'
            : '[aria-label="Expand Saved Requests"]',
        )
        ?.focus(),
    );
  }
  return (
    <div
      ref={root}
      hidden={hidden}
      className={`workspace ${collapsed ? 'sidebar-collapsed' : ''} ${stacked ? 'sidebar-stacked' : ''} ${resizing ? 'sidebar-resizing' : ''}`}
      style={{ '--sidebar-width': `${width}px` } as CSSProperties}
    >
      <div className="sidebar-shell" hidden={collapsed} id="saved-requests-sidebar">
        {sidebar(
          <button
            className="icon-button"
            aria-label="Collapse Saved Requests"
            title="Collapse Saved Requests"
            aria-expanded="true"
            aria-controls="saved-requests-sidebar"
            onClick={toggle}
          >
            <svg
              width="17"
              height="17"
              viewBox="0 0 24 24"
              fill="none"
              stroke="currentColor"
              strokeWidth="1.8"
              strokeLinecap="round"
              strokeLinejoin="round"
              aria-hidden="true"
            >
              <rect x="3" y="3" width="18" height="18" rx="2" />
              <path d="M9 3v18m7-12-3 3 3 3" />
            </svg>
          </button>,
        )}
      </div>
      {collapsed && (
        <div className="sidebar-rail">
          <button
            className="icon-button sidebar-restore"
            aria-label="Expand Saved Requests"
            title="Expand Saved Requests"
            aria-expanded="false"
            aria-controls="saved-requests-sidebar"
            onClick={toggle}
          >
            <svg
              width="17"
              height="17"
              viewBox="0 0 24 24"
              fill="none"
              stroke="currentColor"
              strokeWidth="1.8"
              strokeLinecap="round"
              strokeLinejoin="round"
              aria-hidden="true"
            >
              <rect x="3" y="3" width="18" height="18" rx="2" />
              <path d="M9 3v18m4-12 3 3-3 3" />
            </svg>
          </button>
        </div>
      )}
      {!collapsed && !stacked && (
        <div
          className="sidebar-divider"
          role="separator"
          tabIndex={0}
          aria-label="Resize Saved Requests"
          title="Drag to resize; use Left/Right arrow keys"
          aria-orientation="vertical"
          aria-controls="saved-requests-sidebar"
          aria-valuemin={180}
          aria-valuemax={Math.floor(maximum)}
          aria-valuenow={Math.round(width)}
          onPointerDown={(event) => {
            if (event.button !== 0) return;
            event.preventDefault();
            event.stopPropagation();
            event.currentTarget.focus();
            event.currentTarget.setPointerCapture(event.pointerId);
            edited.current = true;
            drag.current = { x: event.clientX, width, latest: width };
            setResizing(true);
          }}
          onPointerMove={(event) => {
            if (!drag.current) return;
            const next = Math.max(
              180,
              Math.min(maximum, drag.current.width + event.clientX - drag.current.x),
            );
            drag.current.latest = next;
            setPreferred(next);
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
                ? width - step
                : event.key === 'ArrowRight'
                  ? width + step
                  : event.key === 'Home'
                    ? 180
                    : event.key === 'End'
                      ? maximum
                      : null;
            if (next === null) return;
            event.preventDefault();
            const value = Math.max(180, Math.min(maximum, next));
            setPreferred(value);
            persist(value, collapsed);
          }}
        />
      )}
      <div className="workspace-content">
        {error && (
          <p className="message error" role="status">
            {error}
          </p>
        )}
        {children}
      </div>
    </div>
  );
}
