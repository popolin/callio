import {
  useCallback,
  useEffect,
  useId,
  useLayoutEffect,
  useRef,
  useState,
  type ReactNode,
} from 'react';
import { createPortal } from 'react-dom';
export type SidebarAction =
  | { label: string; icon?: ReactNode; run: () => void; danger?: boolean; disabled?: boolean }
  | 'separator';

export function SidebarMenu({
  label,
  icon = (
    <svg width="18" height="18" viewBox="0 0 24 24" fill="currentColor" aria-hidden="true">
      <circle cx="5" cy="12" r="2" />
      <circle cx="12" cy="12" r="2" />
      <circle cx="19" cy="12" r="2" />
    </svg>
  ),
  actions,
  disabled,
  open,
  onToggle,
  onClose,
  className = '',
}: {
  label: string;
  icon?: ReactNode;
  actions: SidebarAction[];
  disabled: boolean;
  open: boolean;
  onToggle: () => void;
  onClose: () => void;
  className?: string;
}) {
  const id = useId();
  const trigger = useRef<HTMLButtonElement>(null);
  const panel = useRef<HTMLDivElement>(null);
  const [position, setPosition] = useState({ top: 0, left: 0 });
  const close = useCallback(
    (restore = false) => {
      onClose();
      if (restore) trigger.current?.focus();
    },
    [onClose],
  );
  useLayoutEffect(() => {
    if (!open) return;
    const anchor = trigger.current!.getBoundingClientRect();
    const menu = panel.current!.getBoundingClientRect();
    setPosition({
      left: Math.max(6, Math.min(anchor.right - menu.width, window.innerWidth - menu.width - 6)),
      top: Math.max(6, Math.min(anchor.bottom + 4, window.innerHeight - menu.height - 6)),
    });
    panel.current?.querySelector<HTMLButtonElement>('button:not(:disabled)')?.focus();
  }, [open]);
  useEffect(() => {
    if (!open) return;
    const outside = (event: Event) => {
      if (
        !panel.current?.contains(event.target as Node) &&
        !trigger.current?.contains(event.target as Node)
      )
        close();
    };
    const escape = (event: KeyboardEvent) => {
      if (event.key === 'Escape') {
        event.preventDefault();
        event.stopPropagation();
        close(true);
      }
    };
    const scroll = (event: Event) => {
      if (!panel.current?.contains(event.target as Node)) close();
    };
    document.addEventListener('pointerdown', outside);
    document.addEventListener('focusin', outside);
    document.addEventListener('keydown', escape);
    window.addEventListener('resize', scroll);
    document.addEventListener('scroll', scroll, true);
    return () => {
      document.removeEventListener('pointerdown', outside);
      document.removeEventListener('focusin', outside);
      document.removeEventListener('keydown', escape);
      window.removeEventListener('resize', scroll);
      document.removeEventListener('scroll', scroll, true);
    };
  }, [open, close]);
  useEffect(() => {
    if (disabled && open) onClose();
  }, [disabled, open, onClose]);
  return (
    <>
      <button
        ref={trigger}
        className={`icon-button ${className}`}
        disabled={disabled}
        aria-label={label}
        aria-haspopup="menu"
        aria-expanded={open}
        aria-controls={open ? id : undefined}
        onClick={(event) => {
          event.stopPropagation();
          onToggle();
        }}
        onKeyDown={(event) => {
          if (event.key === 'ArrowDown' || event.key === 'ArrowUp') {
            event.preventDefault();
            if (!open) onToggle();
          }
        }}
      >
        {icon}
      </button>
      {open &&
        createPortal(
          <div
            ref={panel}
            id={id}
            role="menu"
            aria-label={label}
            className="sidebar-context-menu"
            style={position}
            onClick={(event) => event.stopPropagation()}
            onKeyDown={(event) => {
              const buttons = [
                ...event.currentTarget.querySelectorAll<HTMLButtonElement>('button:not(:disabled)'),
              ];
              const index = buttons.indexOf(document.activeElement as HTMLButtonElement);
              let next: number | undefined;
              if (event.key === 'ArrowDown') next = (index + 1) % buttons.length;
              if (event.key === 'ArrowUp') next = (index - 1 + buttons.length) % buttons.length;
              if (event.key === 'Home') next = 0;
              if (event.key === 'End') next = buttons.length - 1;
              if (next !== undefined) {
                event.preventDefault();
                buttons[next]?.focus();
              }
              // The portal is outside document order. Tab exits beside the owning trigger.
              if (event.key === 'Tab') {
                close(true);
              }
            }}
          >
            {actions.map((action, index) =>
              action === 'separator' ? (
                <div role="separator" className="sidebar-menu-separator" key={index} />
              ) : (
                <button
                  key={action.label}
                  role="menuitem"
                  disabled={action.disabled}
                  tabIndex={-1}
                  className={action.danger ? 'danger' : ''}
                  onClick={() => {
                    close(true);
                    action.run();
                  }}
                >
                  {action.icon}
                  {action.label}
                </button>
              ),
            )}
          </div>,
          document.body,
        )}
    </>
  );
}
