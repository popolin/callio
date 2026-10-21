import type { RequestDefinition } from './model';
export const sensitiveKey = (key: string) => /auth|cookie|token|secret|password|passwd|api[-_ ]?key|credential|session|signature|private[-_ ]?key/i.test(key);
const placeholder = '{{REDACTED}}';
export function redactText(text: string): string {
  return text
    .replace(/-----BEGIN [^-]*PRIVATE KEY-----[\s\S]*?-----END [^-]*PRIVATE KEY-----/g, placeholder)
    .replace(/\b(Bearer|Basic)\s+[^\s"'<>;,]+/gi, '$1 {{REDACTED}}')
    .replace(/\beyJ[A-Za-z0-9_-]+\.[A-Za-z0-9_-]+\.[A-Za-z0-9_-]+\b/g, placeholder)
    .replace(/\b(?:sk-[A-Za-z0-9_-]{16,}|gh[pousr]_[A-Za-z0-9_]+|github_pat_[A-Za-z0-9_]+|AKIA[A-Z0-9]{16})\b/g, placeholder)
    .replace(/((?:["']?)(?:[\w-]*(?:token|secret|password|passwd|api[-_]?key|authorization|cookie|credential|session|signature)[\w-]*)(?:["']?)\s*[:=]\s*)(?:"(?:[^"\\]|\\.)*"|'[^']*'|[^\s&,;}]+)/gi, '$1"{{REDACTED}}"');
}
function redactValue(value: unknown): unknown {
  if (Array.isArray(value)) return value.map(redactValue);
  if (value && typeof value === 'object') return Object.fromEntries(Object.entries(value).map(([key, item]) => [key, sensitiveKey(key) ? placeholder : redactValue(item)]));
  return typeof value === 'string' ? redactText(value) : value;
}
export function safeText(text: string): string {
  try { return JSON.stringify(redactValue(JSON.parse(text)), null, 2); } catch { return redactText(text); }
}
export function sanitizedRequest(request: RequestDefinition): RequestDefinition {
  const clean = structuredClone(request);
  clean.name = redactText(clean.name);
  clean.url = redactText(clean.url);
  try {
    const url = new URL(clean.url);
    url.username = ''; url.password = ''; url.hash = '';
    for (const key of [...url.searchParams.keys()]) if (sensitiveKey(key)) url.searchParams.set(key, placeholder);
    clean.url = url.href;
  } catch { throw new Error('Enter a valid URL before saving.'); }
  for (const rows of [clean.headers, clean.params]) for (const row of rows) {
    row.value = row.sensitive || sensitiveKey(row.key) ? placeholder : redactText(row.value);
  }
  // Arbitrary text cannot be reliably classified. Keep raw payloads in memory only.
  clean.body.text = clean.body.sensitive || clean.body.mode === 'raw' ? '' : safeText(clean.body.text);
  return clean;
}
export function responseDisplay(text: string, request: RequestDefinition): string {
  // Also hide values from sensitive request fields when an echo endpoint repeats them.
  const secrets: string[] = [];
  for (const row of [...request.headers, ...request.params]) if ((row.sensitive || sensitiveKey(row.key)) && row.value) secrets.push(row.value);
  try {
    for (const [key, value] of new URL(request.url).searchParams) if (sensitiveKey(key) && value) secrets.push(value);
  } catch { /* Invalid URLs never execute. */ }
  if (request.body.sensitive && request.body.text) secrets.push(request.body.text);
  const collect = (value: unknown) => {
    if (!value || typeof value !== 'object') return;
    for (const [key, item] of Object.entries(value)) {
      if (sensitiveKey(key) && typeof item === 'string' && item) secrets.push(item);
      else collect(item);
    }
  };
  try { collect(JSON.parse(request.body.text)); } catch { /* Raw text handled above. */ }
  let output = text;
  for (const secret of secrets.sort((a, b) => b.length - a.length)) {
    for (const variant of [secret, JSON.stringify(secret).slice(1, -1), encodeURIComponent(secret)]) output = output.split(variant).join('[REDACTED]');
  }
  return safeText(output);
}
