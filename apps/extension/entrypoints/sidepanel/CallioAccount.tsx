import { useEffect, useState } from 'react';
import {
  AuthError,
  clearSession,
  currentUser,
  signIn,
  signOut,
  sessionKey,
  storedSession,
  type CallioUser,
} from '../../lib/callio-auth';

export function CallioAccount() {
  const [user, setUser] = useState<CallioUser | null>(null);
  const [expiresAt, setExpiresAt] = useState<number | null>(null);
  const [busy, setBusy] = useState(true);
  const [error, setError] = useState('');

  useEffect(() => {
    let active = true;
    let revision = 0;
    async function refresh() {
      const current = ++revision;
      try {
        const session = await storedSession();
        if (!active || current !== revision) return;
        if (!session) {
          setUser(null);
          setExpiresAt(null);
          return;
        }
        setExpiresAt(Date.parse(session.expiresAt));
        const profile = await currentUser(session);
        if (!active || current !== revision) return;
        setUser(profile);
        setError('');
      } catch (failure) {
        if (!active || current !== revision) return;
        if (failure instanceof AuthError && failure.status === 401) {
          await clearSession();
          setUser(null);
          setExpiresAt(null);
        }
        setError(failure instanceof Error ? failure.message : 'Sign in could not be checked.');
      } finally {
        if (active && current === revision) setBusy(false);
      }
    }
    const onStorageChange = (
      changes: Record<string, { oldValue?: unknown; newValue?: unknown }>,
      area: string,
    ) => {
      if (area === 'session' && sessionKey in changes) void refresh();
    };
    browser.storage.onChanged.addListener(onStorageChange);
    const check = window.setInterval(() => void refresh(), 5 * 60_000);
    void refresh();
    return () => {
      active = false;
      revision++;
      window.clearInterval(check);
      browser.storage.onChanged.removeListener(onStorageChange);
    };
  }, []);

  useEffect(() => {
    if (!expiresAt) return;
    const timer = window.setInterval(() => {
      if (Date.now() < expiresAt) return;
      void clearSession();
      setUser(null);
      setExpiresAt(null);
      setError('Your Callio session expired. Sign in again.');
    }, 60_000);
    return () => window.clearInterval(timer);
  }, [expiresAt]);

  async function login() {
    setBusy(true);
    setError('');
    try {
      const result = await signIn();
      setUser(result.user);
      setExpiresAt(Date.parse(result.session.expiresAt));
      setError('');
    } catch (failure) {
      setError(failure instanceof Error ? failure.message : 'Sign in failed.');
    } finally {
      setBusy(false);
    }
  }

  async function logout() {
    setBusy(true);
    setError('');
    setUser(null);
    setExpiresAt(null);
    try {
      await signOut();
    } catch {
      setError(
        'Signed out locally. The API was unavailable, so the server session may remain active until it expires.',
      );
    } finally {
      setBusy(false);
    }
  }

  return (
    <div className="callio-account" aria-live="polite">
      {user ? (
        <>
          <span title={user.githubLogin ? `GitHub: ${user.githubLogin}` : undefined}>
            {user.displayName}
            {user.githubLogin ? ` (@${user.githubLogin})` : ''}
          </span>
          <button type="button" disabled={busy} onClick={() => void logout()}>
            Sign out
          </button>
        </>
      ) : (
        <button type="button" disabled={busy} onClick={() => void login()}>
          {busy ? 'Checking sign in…' : 'Sign in with GitHub'}
        </button>
      )}
      {error && (
        <span className="callio-account-error" role="alert">
          {error}
        </span>
      )}
    </div>
  );
}
