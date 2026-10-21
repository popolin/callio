import { prepareRequest, type Configuration, type Session } from './context';
import { requestUrl, type RequestDefinition } from './model';

const quote = (text: string) => `'${text.replace(/'/g, `'"'"'`)}'`;
export function curlSnippet(
  request: RequestDefinition,
  config: Configuration,
  session: Session,
  executed?: RequestDefinition,
): string {
  // A completed request already contains the values used by HTTP execution.
  const prepared =
    executed ?? prepareRequest(request, config, session, session.runtimes?.[config.activeId] ?? []);
  const url = requestUrl(prepared);
  const args = ['curl', '--request', quote(prepared.method), '--url', quote(url.href)];
  const headers = new Headers();
  for (const row of prepared.headers)
    if (row.enabled && row.key) headers.append(row.key, row.value);
  const hasBody = !['GET', 'HEAD'].includes(prepared.method) && prepared.body.mode !== 'none';
  if (hasBody && !headers.has('content-type'))
    headers.set('Content-Type', prepared.body.mode === 'json' ? 'application/json' : 'text/plain');
  if (
    /\{\{|%7b%7b/i.test(
      url.href + JSON.stringify([...headers]) + (hasBody ? prepared.body.text : ''),
    )
  )
    throw new Error('Unresolved placeholders remain in the request.');
  for (const [key, value] of headers) args.push('--header', quote(`${key}: ${value}`));
  if (hasBody) args.push('--data-raw', quote(prepared.body.text));
  // No redirects/cookies or execution are introduced by snippet generation.
  return args.join(' ');
}
