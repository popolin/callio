import type { Configuration, Environment } from '../../lib/client/context';

export function ContextManager({
  config,
  onSelect,
  onNew,
  onEdit,
}: {
  config: Configuration;
  onSelect: (id: string) => void;
  onNew: () => void;
  onEdit: (environment: Environment) => void;
}) {
  const environment = config.environments.find((row) => row.id === config.activeId)!;
  return (
    <section className="sidebar-environments" aria-label="Environment">
      <div className="section-title">
        <h2>Environment</h2>
      </div>
      <div className="environment-selector">
        <select
          aria-label="Environment"
          value={config.activeId}
          onChange={(event) =>
            event.target.value === '__new__' ? onNew() : onSelect(event.target.value)
          }
        >
          {config.environments.map((row) => (
            <option key={row.id} value={row.id}>
              {row.name}
              {row.id === config.defaultId ? ' (default)' : ''}
            </option>
          ))}
          <option value="__new__">+ New Environment</option>
        </select>
        <button
          className="icon-button"
          aria-label={`Edit variables for ${environment.name}`}
          title="View/Edit Variables"
          onClick={() => onEdit(environment)}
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
      </div>
    </section>
  );
}
