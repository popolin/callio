import { CodeEditor } from './CodeEditor';

type Props = {
  value: string;
  onValueChange: (value: string) => void;
  multiline?: boolean;
  placeholder?: string;
  type?: string;
  autoComplete?: string;
  'aria-label'?: string;
};

export function VariableField({
  value,
  onValueChange,
  multiline = false,
  placeholder,
  type,
  'aria-label': label = 'Variable field',
}: Props) {
  return (
    <CodeEditor
      value={value}
      onChange={onValueChange}
      multiline={multiline}
      variableAware
      masked={type === 'password'}
      placeholder={placeholder}
      aria-label={label}
    />
  );
}
