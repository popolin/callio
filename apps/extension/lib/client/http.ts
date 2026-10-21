import { hostPattern, requestUrl, type HttpResponse, type RequestDefinition } from './model';
import { fetchLocal } from '../transport';

// The Phase 0 transport policy: local fetch, no cookies or redirects, bounded time.
export async function executeHttp(
  request: RequestDefinition,
  signal: AbortSignal,
): Promise<HttpResponse> {
  const url = requestUrl(request);
  if (!(await browser.permissions.contains({ origins: [hostPattern(url)] })))
    throw new Error('Host access is missing. Click Send and allow access to this host.');
  const headers = new Headers();
  for (const row of request.headers)
    if (row.enabled && row.key) {
      if (/^(cookie|host|content-length|origin|referer|connection|proxy-.*|sec-.*)$/i.test(row.key))
        throw new Error(`Chrome controls the ${row.key} header; remove it before sending.`);
      headers.append(row.key, row.value);
    }
  const canBody = request.method !== 'GET' && request.method !== 'HEAD';
  const body = canBody && request.body.mode !== 'none' ? request.body.text : undefined;
  if (body !== undefined && request.body.mode === 'json') {
    try {
      JSON.parse(body);
    } catch {
      throw new Error('Request body is not valid JSON.');
    }
    if (!headers.has('content-type')) headers.set('Content-Type', 'application/json');
  }
  if (body !== undefined && request.body.mode === 'raw' && !headers.has('content-type'))
    headers.set('Content-Type', 'text/plain');
  if (/\{\{|%7b%7b/i.test(url.href + JSON.stringify([...headers]) + (body ?? '')))
    throw new Error('Unresolved placeholders remain in the request.');
  const controller = new AbortController();
  const abort = () => controller.abort();
  signal.addEventListener('abort', abort, { once: true });
  if (signal.aborted) controller.abort();
  let timedOut = false;
  const timer = setTimeout(() => {
    timedOut = true;
    controller.abort();
  }, 30000);
  const start = performance.now();
  try {
    const response = await fetchLocal(url, {
      method: request.method,
      headers,
      body,
      signal: controller.signal,
    });
    const bytes = await response.arrayBuffer();
    const text = new TextDecoder().decode(bytes);
    let json: unknown = null;
    let isJson = false;
    let warning: string | undefined;
    try {
      json = JSON.parse(text);
      isJson = true;
    } catch {
      if (text && response.headers.get('content-type')?.includes('json'))
        warning = 'Response declares JSON but could not be parsed. Showing text.';
    }
    return {
      status: response.status,
      statusText: response.statusText,
      duration: performance.now() - start,
      size: bytes.byteLength,
      headers: Object.fromEntries(response.headers),
      text,
      json,
      isJson,
      warning,
    };
  } catch (error) {
    if (timedOut) throw new Error('Request timed out after 30 seconds.');
    if (signal.aborted) throw new Error('Request cancelled.');
    if (error instanceof TypeError)
      throw new Error(
        'Network request failed. Check the endpoint, TLS, host access, and connectivity. Redirects are blocked; use the final URL.',
      );
    throw error;
  } finally {
    clearTimeout(timer);
    signal.removeEventListener('abort', abort);
  }
}
