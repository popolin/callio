import { autocompletion, type CompletionContext } from '@codemirror/autocomplete';
import { StateEffect, StateField, type Extension } from '@codemirror/state';
import {
  Decoration,
  EditorView,
  ViewPlugin,
  hoverTooltip,
  keymap,
  showTooltip,
  type DecorationSet,
  type Tooltip,
} from '@codemirror/view';
import { resolver } from '../../lib/client/context';
import type { VariableInspectionContextValue } from './RequestTools';

const expression = /\{\{\s*([^{}]+?)\s*\}\}/g;
type Reference = { from: number; to: number; name: string };

function referenceAt(text: string, position: number): Reference | null {
  for (const match of text.matchAll(expression)) {
    const from = match.index;
    const to = from + match[0].length;
    if (position >= from && position <= to) return { from, to, name: match[1]!.trim() };
  }
  return null;
}

function tooltip(reference: Reference, inspection: VariableInspectionContextValue): Tooltip {
  return {
    pos: reference.from,
    end: reference.to,
    above: false,
    create() {
      const dom = document.createElement('div');
      dom.className = 'variable-popover cm-variable-popover';
      dom.setAttribute('role', 'dialog');
      dom.setAttribute('aria-label', `Variable ${reference.name}`);
      const value = document.createElement('div');
      value.className = 'variable-popover-value';
      value.tabIndex = 0;
      const source = document.createElement('small');
      const footer = document.createElement('div');
      footer.className = 'variable-popover-footer';
      const action = document.createElement('button');
      action.type = 'button';
      action.textContent = 'Variables in request';
      action.addEventListener('click', inspection.openVariables);
      const update = () => {
        const config = inspection.config;
        if (!config) return;
        const state = resolver(
          config,
          inspection.session,
          inspection.request,
          inspection.session.runtimes?.[config.activeId] ?? [],
        ).inspect(reference.name);
        value.textContent = state.value ?? 'Unresolved variable';
        const environment = config.environments.find((row) => row.id === config.activeId)?.name;
        source.textContent = `${state.source ?? 'Unresolved variable'}${(state.source === 'Environment' || state.source === 'Runtime') && environment ? ` · ${environment}` : ''}`;
      };
      update();
      footer.append(source, action);
      dom.append(value, footer);
      return { dom };
    },
  };
}

export function variableExtension(inspection: VariableInspectionContextValue): Extension {
  const inspect = (name: string) => {
    const config = inspection.config;
    return config
      ? resolver(
          config,
          inspection.session,
          inspection.request,
          inspection.session.runtimes?.[config.activeId] ?? [],
        ).inspect(name).value !== undefined
      : false;
  };
  const decorations = ViewPlugin.fromClass(
    class {
      decorations: DecorationSet;
      constructor(view: EditorView) {
        this.decorations = this.build(view);
      }
      update(update: { view: EditorView; docChanged: boolean; viewportChanged: boolean }) {
        if (update.docChanged || update.viewportChanged) this.decorations = this.build(update.view);
      }
      build(view: EditorView) {
        const marks = [];
        for (const { from, to } of view.visibleRanges) {
          const text = view.state.doc.sliceString(from, to);
          for (const match of text.matchAll(expression)) {
            const name = match[1]!.trim();
            marks.push(
              Decoration.mark({
                class: inspect(name) ? 'cm-variable-resolved' : 'cm-variable-missing',
              }).range(from + match.index, from + match.index + match[0].length),
            );
          }
        }
        return Decoration.set(marks, true);
      }
    },
    { decorations: (plugin) => plugin.decorations },
  );
  const setKeyboardTip = StateEffect.define<Reference | null>();
  const keyboardTip = StateField.define<Reference | null>({
    create: () => null,
    update(value, transaction) {
      if (transaction.docChanged) return null;
      for (const effect of transaction.effects) if (effect.is(setKeyboardTip)) return effect.value;
      return value;
    },
    provide: (field) =>
      showTooltip.from(field, (value) => (value ? tooltip(value, inspection) : null)),
  });
  const complete = (context: CompletionContext) => {
    const before = context.state.doc.sliceString(0, context.pos);
    const match = /\{\{\s*([\w.-]*)$/.exec(before);
    if (!match) return null;
    const config = inspection.config;
    if (!config) return null;
    const names = new Set<string>();
    for (const rows of [
      config.globals,
      config.environments.find((row) => row.id === config.activeId)?.variables ?? [],
      inspection.request.variables ?? [],
      inspection.session.requestOverrides?.[
        JSON.stringify([config.activeId, inspection.request.id])
      ] ?? [],
      inspection.session.runtimes?.[config.activeId] ?? [],
    ])
      for (const row of rows) if (row.enabled && row.key) names.add(row.key);
    return {
      from: context.pos - match[1]!.length,
      options: [...names].map((name) => ({
        label: name,
        type: 'variable',
        apply: (view: EditorView, _completion: unknown, from: number, to: number) => {
          const suffix = view.state.doc.sliceString(to, to + 2);
          view.dispatch({
            changes: { from, to, insert: `${name}${suffix === '}}' ? '' : ' }}'}` },
          });
        },
      })),
      validFor: /^[\w.-]*$/,
    };
  };
  return [
    decorations,
    hoverTooltip((view, position) => {
      const reference = referenceAt(view.state.doc.toString(), position);
      return reference ? tooltip(reference, inspection) : null;
    }),
    keyboardTip,
    keymap.of([
      {
        key: 'Alt-ArrowDown',
        run: (view) => {
          const reference = referenceAt(view.state.doc.toString(), view.state.selection.main.head);
          if (!reference) return false;
          view.dispatch({ effects: setKeyboardTip.of(reference) });
          return true;
        },
      },
      {
        key: 'Escape',
        run: (view) => {
          if (!view.state.field(keyboardTip)) return false;
          view.dispatch({ effects: setKeyboardTip.of(null) });
          return true;
        },
      },
    ]),
    autocompletion({ override: [complete], activateOnTyping: true }),
  ];
}
