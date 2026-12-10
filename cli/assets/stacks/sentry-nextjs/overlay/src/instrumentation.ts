// Next.js calls register() once when the server starts. An empty SENTRY_DSN leaves error reporting off.
import * as Sentry from '@sentry/nextjs';
import { sentryOptions } from './sentry-options';

type Options = NonNullable<Parameters<typeof Sentry.init>[0]>;

export function register(options: Options = {}): void {
  const dsn = process.env.SENTRY_DSN;
  if (dsn) Sentry.init({ ...sentryOptions, ...options, dsn });
}

export const onRequestError = Sentry.captureRequestError;
