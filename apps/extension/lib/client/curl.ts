import { prepareRequest, type Configuration, type Session } from './context';
import { pair, requestUrl, type RequestDefinition } from './model';
import { responseDisplay, sensitiveKey } from './privacy';

const quote = (text: string) => `'${text.replace(/'/g, `'"'"'`)}'`;
export function curlSnippet(request: RequestDefinition, config: Configuration, session: Session): string {
  // Preparation resolves current values/auth but never requests permission or performs HTTP.
  const prepared = prepareRequest(request, config, session, session.runtimes?.[config.activeId] ?? []);
  const secrets = Object.values(session.variables).concat(Object.values(session.credentials).flatMap(Object.values)).filter(Boolean);
  for (const row of [...prepared.headers, ...prepared.params]) if (row.sensitive || sensitiveKey(row.key)) {
    secrets.push(row.value, row.value.replace(/^(Bearer|Basic)\s+/i, ''));
  }
  const redactionContext = { ...prepared, headers: [...prepared.headers, ...secrets.map(value => ({ ...pair(), value, sensitive: true }))] };
  const scrub = (value: string) => responseDisplay(value, redactionContext);
  const url = requestUrl(prepared);
  for (const key of [...url.searchParams.keys()]) if (sensitiveKey(key) || prepared.params.some(row => row.enabled && row.sensitive && row.key === key)) url.searchParams.set(key, '[REDACTED]');
  const args = ['curl', '--request', quote(prepared.method), '--url', quote(scrub(url.href))];
  const headers = new Headers();
  for (const row of prepared.headers) if (row.enabled && row.key) {
    const scheme = row.key.toLowerCase() === 'authorization' ? row.value.match(/^(Bearer|Basic)\s+/i)?.[1] : undefined;
    headers.append(row.key, row.sensitive || sensitiveKey(row.key) ? `${scheme ? `${scheme} ` : ''}[REDACTED]` : scrub(row.value));
  }
  const hasBody = !['GET', 'HEAD'].includes(prepared.method) && prepared.body.mode !== 'none';
  if (hasBody && !headers.has('content-type')) headers.set('Content-Type', prepared.body.mode === 'json' ? 'application/json' : 'text/plain');
  for (const [key, value] of headers) args.push('--header', quote(`${key}: ${value}`));
  if (hasBody) args.push('--data-raw', quote(prepared.body.sensitive ? '[REDACTED]' : scrub(prepared.body.text)));
  // No redirects/cookies or execution are introduced by snippet generation.
  return args.join(' ');
}
