const configuredApiUrl: unknown = import.meta.env.WXT_CALLIO_API_URL;
const apiBase = (
  typeof configuredApiUrl === 'string' && configuredApiUrl
    ? configuredApiUrl
    : 'http://localhost:3000'
).replace(/\/$/, '');
export const sessionKey = 'callio:backend-auth:v1';

export type CallioUser = {
  id: string;
  githubId: string;
  githubLogin: string | null;
  displayName: string;
  avatarUrl: string | null;
};

type AuthSession = { token: string; expiresAt: string };

export class AuthError extends Error {
  constructor(
    message: string,
    readonly status?: number,
  ) {
    super(message);
  }
}

async function responseJson(response: Response): Promise<unknown> {
  const payload: unknown = await response.json().catch(() => null);
  if (!response.ok) {
    const message =
      payload && typeof payload === 'object' && 'message' in payload ? payload.message : undefined;
    throw new AuthError(
      typeof message === 'string' ? message : `Callio API returned ${response.status}.`,
      response.status,
    );
  }
  return payload;
}

async function api(path: string, init?: RequestInit): Promise<unknown> {
  try {
    return await responseJson(
      await fetch(`${apiBase}${path}`, {
        ...init,
        headers: { 'Content-Type': 'application/json', ...init?.headers },
        cache: 'no-store',
        signal: AbortSignal.timeout(15_000),
      }),
    );
  } catch (error) {
    if (error instanceof AuthError) throw error;
    throw new AuthError('Callio API is unavailable. Check its address and connection.');
  }
}

function validSession(value: unknown): value is AuthSession {
  return (
    !!value &&
    typeof value === 'object' &&
    'token' in value &&
    typeof value.token === 'string' &&
    /^[A-Za-z0-9_-]{43}$/.test(value.token) &&
    'expiresAt' in value &&
    typeof value.expiresAt === 'string' &&
    Number.isFinite(Date.parse(value.expiresAt))
  );
}

export async function storedSession(): Promise<AuthSession | null> {
  const raw: unknown = (await browser.storage.session.get(sessionKey))[sessionKey];
  if (!validSession(raw)) return null;
  if (Date.parse(raw.expiresAt) <= Date.now()) {
    await browser.storage.session.remove(sessionKey);
    throw new AuthError('Your Callio session expired. Sign in again.', 401);
  }
  return raw;
}

export async function currentUser(session: AuthSession): Promise<CallioUser> {
  const user = await api('/auth/me', {
    headers: { Authorization: `Bearer ${session.token}` },
  });
  if (
    !user ||
    typeof user !== 'object' ||
    !('id' in user) ||
    typeof user.id !== 'string' ||
    !('githubId' in user) ||
    typeof user.githubId !== 'string' ||
    !('displayName' in user) ||
    typeof user.displayName !== 'string' ||
    !('githubLogin' in user) ||
    (user.githubLogin !== null && typeof user.githubLogin !== 'string') ||
    !('avatarUrl' in user) ||
    (user.avatarUrl !== null && typeof user.avatarUrl !== 'string')
  )
    throw new AuthError('Callio returned an invalid user profile.');
  return user as CallioUser;
}

export async function signIn(): Promise<{ session: AuthSession; user: CallioUser }> {
  const origin = new URL(apiBase).origin;
  const permitted = await browser.permissions.contains({ origins: [`${origin}/*`] });
  if (!permitted) {
    const granted = await browser.permissions.request({ origins: [`${origin}/*`] });
    if (!granted) throw new AuthError('Allow access to the Callio API to sign in.');
  }
  let redirect: string | undefined;
  try {
    redirect = await browser.identity.launchWebAuthFlow({
      url: `${apiBase}/auth/github/start`,
      interactive: true,
    });
  } catch (error) {
    const message = error instanceof Error ? error.message : '';
    if (/cancel|closed|abort/i.test(message)) throw new AuthError('Sign in was cancelled.');
    throw new AuthError('GitHub sign in failed. Check the Callio API and try again.');
  }
  if (!redirect) throw new AuthError('GitHub sign in did not return to Callio.');
  const result = new URL(redirect);
  const expected = new URL(browser.identity.getRedirectURL('callio'));
  if (result.origin !== expected.origin || result.pathname !== expected.pathname)
    throw new AuthError('GitHub returned to an unexpected address.');
  if (result.hash) throw new AuthError('GitHub returned an invalid callback.');
  const ticket = result.searchParams.get('ticket');
  if (
    !ticket ||
    !/^[A-Za-z0-9_-]{43}$/.test(ticket) ||
    result.searchParams.getAll('ticket').length !== 1
  )
    throw new AuthError('GitHub sign in did not provide a valid Callio ticket.');
  const exchanged = await api('/auth/exchange', {
    method: 'POST',
    body: JSON.stringify({ ticket }),
  });
  if (!validSession(exchanged)) throw new AuthError('Callio returned an invalid session.');
  await browser.storage.session.set({ [sessionKey]: exchanged });
  let user: CallioUser;
  try {
    user = await currentUser(exchanged);
  } catch (error) {
    if (error instanceof AuthError && error.status === 401) await clearSession();
    throw error;
  }
  return { session: exchanged, user };
}

export async function signOut(): Promise<void> {
  const session = await storedSession().catch(() => null);
  await browser.storage.session.remove(sessionKey);
  if (session)
    await api('/auth/logout', {
      method: 'POST',
      headers: { Authorization: `Bearer ${session.token}` },
    });
}

export async function clearSession(): Promise<void> {
  await browser.storage.session.remove(sessionKey);
}

export async function backendRequest(
  path: string,
  method = 'GET',
  body?: unknown,
): Promise<unknown> {
  const session = await storedSession();
  if (!session) throw new AuthError('Sign in to use shared workspaces.', 401);
  try {
    return await api(path, {
      method,
      headers: { Authorization: `Bearer ${session.token}` },
      ...(body === undefined ? {} : { body: JSON.stringify(body) }),
    });
  } catch (error) {
    if (error instanceof AuthError && error.status === 401) await clearSession();
    throw error;
  }
}
