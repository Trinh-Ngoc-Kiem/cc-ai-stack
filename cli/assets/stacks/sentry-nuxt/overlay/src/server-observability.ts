// Called once by the Nitro plugin. An empty SENTRY_DSN leaves error reporting off.
import * as Sentry from '@sentry/node';
import { sentryOptions } from './sentry-options';

type Options = NonNullable<Parameters<typeof Sentry.init>[0]>;
export type ErrorHooks = { hooks: { hook: (name: 'error', listener: (error: Error) => void) => unknown } };

export function observeServer(nitroApp: ErrorHooks, dsn = process.env.SENTRY_DSN, options: Options = {}): boolean {
  if (!dsn) return false;
  Sentry.init({ ...sentryOptions, ...options, dsn });
  // Only the error is passed on: the request would bring its headers and body.
  nitroApp.hooks.hook('error', (error) => {
    // Expected answers such as "not found" are not failures of the server.
    const status = (error as Error & { statusCode?: number }).statusCode;
    if (status && status < 500) return;
    Sentry.captureException(error);
  });
  return true;
}
