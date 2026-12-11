// Called by the client plugin with the public runtime config (NUXT_PUBLIC_SENTRY_DSN). Empty leaves error reporting off.
import * as Sentry from '@sentry/vue';
import type { App } from 'vue';
import { sentryOptions } from './sentry-options';

type Options = Parameters<typeof Sentry.init>[0];

export function observeApp(app: App, dsn: string | undefined, options: Options = {}): boolean {
  if (!dsn) return false;
  // Component props would carry what the user typed.
  Sentry.init({ ...sentryOptions, ...options, dsn, app, attachProps: false });
  return true;
}
