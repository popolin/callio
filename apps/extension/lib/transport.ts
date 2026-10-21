// Shared by the feasibility spike and the API client. All traffic stays local.
export function fetchLocal(url: URL, options: RequestInit): Promise<Response> {
  return fetch(url, { ...options, credentials: 'omit', redirect: 'error', cache: 'no-store' });
}
