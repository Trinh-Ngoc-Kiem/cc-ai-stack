// Imported first by main.tsx. VITE_SENTRY_DSN is fixed when the app is built; empty leaves error reporting off.
import * as Sentry from '@sentry/react';
import { sentryOptions } from './sentry-options';

export function initSentry(dsn: string | undefined = import.meta.env.VITE_SENTRY_DSN, options: Sentry.BrowserOptions = {}): boolean {
  if (!dsn) return false;
  Sentry.init({ ...sentryOptions, ...options, dsn });
  return true;
}

initSentry();
