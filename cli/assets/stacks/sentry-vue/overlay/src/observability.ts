// Called by main.ts before the app is mounted. VITE_SENTRY_DSN is fixed when the app is built; empty leaves error reporting off.
import * as Sentry from '@sentry/vue';
import type { App } from 'vue';
import { sentryOptions } from './sentry-options';

type Options = Parameters<typeof Sentry.init>[0];

export function observeApp(app: App, dsn: string | undefined = import.meta.env.VITE_SENTRY_DSN, options: Options = {}): boolean {
  if (!dsn) return false;
  // Component props would carry what the user typed.
  Sentry.init({ ...sentryOptions, ...options, dsn, app, attachProps: false });
  return true;
}
