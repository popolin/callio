import type { RequestDefinition } from './model';
export const sensitiveKey = (key: string) =>
  /auth|cookie|token|secret|password|passwd|api[-_ ]?key|credential|session|signature|private[-_ ]?key/i.test(
    key,
  );
const placeholder = '{{REDACTED}}'; // Legacy/display redaction only; never saved as executable input.
const legacyMarker = /\{\{\s*REDACTED\s*\}\}/g;
const reference = (value: string) => /^\{\{\s*(?!REDACTED\s*\}\})[^{}]+?\s*\}\}$/.test(value);
const headerReference = (value: string) =>
  reference(value) || /^(?:Bearer|Basic) \{\{\s*(?!REDACTED\s*\}\})[^{}]+?\s*\}\}$/.test(value);
export function redactText(text: string): string {
  const templates: string[] = [];
  const masked = text.replace(/\{\{[^{}]+\}\}/g, (value) => {
    templates.push(value);
    return `CALLIOVAR${templates.length - 1}END`;
  });
  return masked
    .replace(/-----BEGIN [^-]*PRIVATE KEY-----[\s\S]*?-----END [^-]*PRIVATE KEY-----/g, placeholder)
    .replace(/\b(Bearer|Basic)\s+[^\s"'<>;,]+/gi, (match, scheme: string) =>
      /^(Bearer|Basic) CALLIOVAR\d+END$/i.test(match) ? match : `${scheme} {{REDACTED}}`,
    )
    .replace(/\beyJ[A-Za-z0-9_-]+\.[A-Za-z0-9_-]+\.[A-Za-z0-9_-]+\b/g, placeholder)
    .replace(
      /\b(?:sk-[A-Za-z0-9_-]{16,}|gh[pousr]_[A-Za-z0-9_]+|github_pat_[A-Za-z0-9_]+|AKIA[A-Z0-9]{16})\b/g,
      placeholder,
    )
    .replace(
      /((?:["']?)(?:[\w-]*(?:token|secret|password|passwd|api[-_]?key|authorization|cookie|credential|session|signature)[\w-]*)(?:["']?)\s*[:=]\s*)(?:"(?:[^"\\]|\\.)*"|'[^']*'|[^\s&,;}]+)/gi,
      (match, prefix: string) =>
        /^["']?(?:Bearer |Basic )?CALLIOVAR\d+END["']?$/.test(match.slice(prefix.length))
          ? match
          : `${prefix}"{{REDACTED}}"`,
    )
    .replace(/CALLIOVAR(\d+)END/g, (_, index) => templates[Number(index)]!);
}
function templateOrBlank(value: unknown): string {
  return typeof value === 'string' && headerReference(value) ? value : '';
}
function redactValue(value: unknown): unknown {
  if (Array.isArray(value)) return value.map(redactValue);
  if (value && typeof value === 'object')
    return Object.fromEntries(
      Object.entries(value).map(([key, item]) => [
        key,
        sensitiveKey(key) ? templateOrBlank(item) : redactValue(item),
      ]),
    );
  return typeof value === 'string' ? redactText(value) : value;
}
export function safeText(text: string): string {
  try {
    return JSON.stringify(redactValue(JSON.parse(text)), null, 2);
  } catch {
    return redactText(text);
  }
}
export function sanitizedRequest(request: RequestDefinition): RequestDefinition {
  const clean = structuredClone(request);
  clean.name = redactText(clean.name).replace(legacyMarker, '');
  clean.url = clean.url.replace(legacyMarker, '');
  // Parse a masked URL so a variable may supply the origin without URL encoding templates.
  const templates: string[] = [];
  const masked = clean.url.replace(/\{\{[^{}]+\}\}/g, (value) => {
    templates.push(value);
    return `CALLIOVAR${templates.length - 1}END`;
  });
  if (!/^https?:\/\//i.test(masked) && !/^CALLIOVAR\d+END/.test(masked))
    throw new Error('Enter an HTTP(S) URL or a variable URL.');
  clean.url = masked
    .replace(
      /([?&])([^=&]+)=([^&]*)/g,
      (_match: string, sep: string, key: string, value: string) =>
        `${sep}${key}=${sensitiveKey(key) && !/^CALLIOVAR\d+END$/.test(value) ? '' : value}`,
    )
    .replace(/CALLIOVAR(\d+)END/g, (_, index) => templates[Number(index)]!);
  if (redactText(clean.url) !== clean.url)
    throw new Error('The URL contains a secret. Use a variable reference before saving.');
  if (/^https?:\/\/[^/]*@/i.test(clean.url)) throw new Error('Do not save credentials in URLs.');
  for (const rows of [clean.headers, clean.params])
    for (const row of rows) {
      row.value =
        row.sensitive || sensitiveKey(row.key)
          ? templateOrBlank(row.value)
          : redactText(row.value).replace(legacyMarker, '');
    }
  if (clean.variables)
    for (const row of clean.variables)
      row.value = row.sensitive || sensitiveKey(row.key) ? '' : redactText(row.value);
  if (clean.auth) {
    // Only a complete variable reference is a durable credential definition.
    // Raw and mixed literal/template inputs stay exclusively in session storage.
    for (const field of ['token', 'username', 'password'] as const) {
      if (!reference(clean.auth[field])) clean.auth[field] = '';
    }
  }
  // Request payloads are user-authored data. Keep JSON and raw text unchanged,
  // including names such as admin_token and variable references.
  return clean;
}
export function withoutLegacyMarkers(request: RequestDefinition): RequestDefinition {
  const clean = structuredClone(request);
  clean.url = clean.url.replace(legacyMarker, '');
  for (const rows of [clean.headers, clean.params, clean.variables ?? []])
    for (const row of rows)
      row.value = row.value.includes(placeholder) ? '' : row.value.replace(legacyMarker, '');
  clean.body.text = clean.body.text.replace(legacyMarker, '');
  if (clean.auth)
    for (const field of ['token', 'username', 'password'] as const)
      clean.auth[field] = clean.auth[field].replace(legacyMarker, '');
  return clean;
}
export function responseDisplay(text: string, request: RequestDefinition): string {
  // Also hide values from sensitive request fields when an echo endpoint repeats them.
  const secrets: string[] = [];
  for (const row of [...request.headers, ...request.params])
    if ((row.sensitive || sensitiveKey(row.key)) && row.value) secrets.push(row.value);
  try {
    for (const [key, value] of new URL(request.url).searchParams)
      if (sensitiveKey(key) && value) secrets.push(value);
  } catch {
    /* Invalid URLs never execute. */
  }
  if (request.body.sensitive && request.body.text) secrets.push(request.body.text);
  const collect = (value: unknown) => {
    if (!value || typeof value !== 'object') return;
    for (const [key, item] of Object.entries(value)) {
      if (sensitiveKey(key) && typeof item === 'string' && item) secrets.push(item);
      else collect(item);
    }
  };
  try {
    collect(JSON.parse(request.body.text));
  } catch {
    /* Raw text handled above. */
  }
  let output = text;
  for (const secret of secrets.sort((a, b) => b.length - a.length)) {
    for (const variant of [secret, JSON.stringify(secret).slice(1, -1), encodeURIComponent(secret)])
      output = output.split(variant).join('[REDACTED]');
  }
  return safeText(output);
}
