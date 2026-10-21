import { useMemo, useRef, useState } from 'react';
import CodeMirror, { type ReactCodeMirrorRef } from '@uiw/react-codemirror';
import { EditorState, type Extension } from '@codemirror/state';
import { EditorView, keymap } from '@codemirror/view';
import { autocompletion, type CompletionContext } from '@codemirror/autocomplete';
import { javascript } from '@codemirror/lang-javascript';
import { json, jsonParseLinter } from '@codemirror/lang-json';
import { linter } from '@codemirror/lint';
import { useVariableInspection } from './RequestTools';
import { variableExtension } from './variableExtension';

type Language = 'plain' | 'json' | 'javascript';
type Props = {
  value: string;
  onChange: (value: string) => void;
  language?: Language;
  scriptStage?: 'pre' | 'post';
  multiline?: boolean;
  variableAware?: boolean;
  readOnly?: boolean;
  placeholder?: string;
  'aria-label': string;
  masked?: boolean;
};

const postmanApis = [
  'pm.environment.get',
  'pm.environment.set',
  'pm.environment.unset',
  'pm.variables.get',
  'pm.variables.set',
  'pm.response.json',
  'pm.response.text',
  'pm.response.code',
  'pm.response.status',
  'pm.test',
  'pm.expect',
  'console.log',
];

function postmanCompletion(context: CompletionContext, stage: 'pre' | 'post') {
  const word = context.matchBefore(/[\w.]+/);
  if (!word || (!context.explicit && word.text.length < 2)) return null;
  return {
    from: word.from,
    options: postmanApis
      .filter((label) => stage === 'post' || !label.startsWith('pm.response'))
      .map((label) => ({ label, type: 'function' })),
    validFor: /^[\w.]*$/,
  };
}

async function formatSource(value: string, language: 'json' | 'javascript') {
  const [prettier, babel, estree] = await Promise.all([
    import('prettier/standalone'),
    import('prettier/plugins/babel'),
    import('prettier/plugins/estree'),
  ]);
  return prettier.format(value, {
    parser: language === 'json' ? 'json' : 'babel',
    plugins: [babel.default, estree.default],
    singleQuote: language === 'javascript',
  });
}

export function CodeEditor({
  value,
  onChange,
  language = 'plain',
  scriptStage = 'post',
  multiline = false,
  variableAware = false,
  readOnly = false,
  placeholder,
  masked = false,
  'aria-label': label,
}: Props) {
  const editor = useRef<ReactCodeMirrorRef>(null);
  const inspection = useVariableInspection();
  const [formatError, setFormatError] = useState('');
  const extensions = useMemo(() => {
    const items: Extension[] = [EditorView.contentAttributes.of({ 'aria-label': label })];
    if (multiline) items.push(EditorView.lineWrapping);
    else {
      items.push(EditorState.changeFilter.of((transaction) => transaction.newDoc.lines === 1));
      items.push(keymap.of([{ key: 'Enter', run: () => true }]));
    }
    if (language === 'json') items.push(json(), linter(jsonParseLinter()));
    if (language === 'javascript') {
      items.push(
        javascript(),
        autocompletion({ override: [(context) => postmanCompletion(context, scriptStage)] }),
      );
    }
    if (variableAware && inspection) items.push(variableExtension(inspection));
    return items;
  }, [language, multiline, variableAware, inspection, label, scriptStage]);
  async function format() {
    if (language === 'plain' || readOnly) return;
    try {
      const formatted = await formatSource(value, language);
      // Formatting may adjust whitespace, but it must preserve every template expression.
      const references = (text: string) =>
        [...text.matchAll(/\{\{\s*[^{}]+?\s*\}\}/g)].map((m) => m[0]);
      if (JSON.stringify(references(value)) !== JSON.stringify(references(formatted)))
        throw new Error(
          'Formatting would change a variable reference. The editor was left unchanged.',
        );
      const view = editor.current?.view;
      if (view) {
        if (view.state.doc.toString() !== value)
          throw new Error('Content changed while formatting. Try again.');
        const position = Math.min(view.state.selection.main.head, formatted.length);
        view.dispatch({
          changes: { from: 0, to: view.state.doc.length, insert: formatted },
          selection: { anchor: position },
        });
        view.focus();
      } else onChange(formatted);
      setFormatError('');
    } catch (error) {
      setFormatError(error instanceof Error ? error.message : 'Could not format this content.');
    }
  }
  return (
    <div
      className={`code-editor ${multiline ? 'code-editor-multiline' : 'code-editor-single'}${masked ? ' code-editor-masked' : ''}`}
    >
      {language !== 'plain' && !readOnly && (
        <div className="code-editor-actions">
          <button
            type="button"
            onClick={() => void format()}
            aria-label={`Format ${language === 'json' ? 'JSON' : 'JavaScript'}`}
          >
            Format
          </button>
        </div>
      )}
      <CodeMirror
        ref={editor}
        value={value}
        onChange={(next) => {
          setFormatError('');
          onChange(next);
        }}
        extensions={extensions}
        theme="dark"
        basicSetup={{
          lineNumbers: multiline,
          foldGutter: language === 'javascript',
          highlightActiveLine: multiline,
          autocompletion: language === 'json',
        }}
        editable={!readOnly}
        readOnly={readOnly}
        placeholder={placeholder}
        aria-label={label}
      />
      {formatError && (
        <p className="message error" role="alert">
          {formatError}
        </p>
      )}
    </div>
  );
}
