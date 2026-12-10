// Next.js runs this in the browser before the app. NEXT_PUBLIC_SENTRY_DSN is fixed when the app is built.
import * as Sentry from '@sentry/nextjs';
import { sentryOptions } from './sentry-options';

type Options = NonNullable<Parameters<typeof Sentry.init>[0]>;

export function initSentry(dsn = process.env.NEXT_PUBLIC_SENTRY_DSN, options: Options = {}): boolean {
  if (!dsn) return false;
  Sentry.init({ ...sentryOptions, ...options, dsn });
  return true;
}

initSentry();
