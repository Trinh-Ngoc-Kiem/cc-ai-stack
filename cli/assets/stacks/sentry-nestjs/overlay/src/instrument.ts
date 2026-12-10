// Imported by main.ts before the framework. An empty SENTRY_DSN leaves error reporting off.
import * as Sentry from '@sentry/nestjs';
import { sentryOptions } from './sentry-options';

export function initSentry(dsn = process.env.SENTRY_DSN, options: Sentry.NodeOptions = {}): boolean {
  if (!dsn) return false;
  Sentry.init({ ...sentryOptions, ...options, dsn });
  return true;
}

initSentry();
