import { ServiceUnavailableException } from '@nestjs/common';

export type AuthSettings = {
  clientId: string;
  clientSecret: string;
  callbackUrl: string;
  extensionRedirectUrl: string;
};

function configuredAuth(): AuthSettings | null {
  const clientId = process.env.GITHUB_CLIENT_ID;
  const clientSecret = process.env.GITHUB_CLIENT_SECRET;
  const callbackUrl = process.env.GITHUB_CALLBACK_URL;
  const extensionRedirectUrl = process.env.EXTENSION_REDIRECT_URL;
  const values = [clientId, clientSecret, callbackUrl, extensionRedirectUrl];
  if (values.every((value) => !value)) return null;
  if (values.some((value) => !value))
    throw new Error('GitHub sign in configuration is incomplete.');
  let callback: URL;
  let extension: URL;
  try {
    callback = new URL(callbackUrl!);
    extension = new URL(extensionRedirectUrl!);
  } catch {
    throw new Error('GitHub sign in URLs are invalid.');
  }
  const extensionId = extension.hostname.split('.')[0];
  if (
    (callback.protocol !== 'https:' &&
      !(
        process.env.NODE_ENV !== 'production' &&
        callback.protocol === 'http:' &&
        callback.hostname === 'localhost'
      )) ||
    extension.protocol !== 'https:' ||
    !/^[a-p]{32}$/.test(extensionId ?? '') ||
    extension.hostname !== `${extensionId}.chromiumapp.org` ||
    extension.pathname !== '/callio' ||
    callback.search ||
    callback.hash ||
    extension.search ||
    extension.hash ||
    process.env.EXTENSION_ORIGIN !== `chrome-extension://${extensionId}`
  )
    throw new Error('GitHub sign in URLs or extension origin are invalid.');
  return {
    clientId: clientId!,
    clientSecret: clientSecret!,
    callbackUrl: callbackUrl!,
    extensionRedirectUrl: extensionRedirectUrl!,
  };
}

export function authSettings(): AuthSettings {
  const settings = configuredAuth();
  if (!settings) throw new ServiceUnavailableException('GitHub sign in is not configured.');
  return settings;
}

export function startupSettings(): { port: number; extensionOrigin: string | null } {
  const databaseUrl = process.env.DATABASE_URL;
  if (!databaseUrl || !/^postgres(?:ql)?:\/\//.test(databaseUrl))
    throw new Error('DATABASE_URL must be a PostgreSQL URL.');
  const port = Number(process.env.PORT ?? 3000);
  if (!Number.isInteger(port) || port < 1 || port > 65535)
    throw new Error('PORT must be between 1 and 65535.');
  const extensionOrigin = process.env.EXTENSION_ORIGIN;
  if (extensionOrigin && !/^chrome-extension:\/\/[a-p]{32}$/.test(extensionOrigin))
    throw new Error('EXTENSION_ORIGIN must name one Chrome extension.');
  const auth = configuredAuth();
  if (process.env.NODE_ENV === 'production' && !auth)
    throw new Error('GitHub sign in must be configured in production.');
  return { port, extensionOrigin: extensionOrigin ?? null };
}
