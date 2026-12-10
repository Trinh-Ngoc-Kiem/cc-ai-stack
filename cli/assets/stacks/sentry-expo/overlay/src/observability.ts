// Imported first by app/_layout.tsx. EXPO_PUBLIC_SENTRY_DSN is fixed when the app is bundled; empty leaves error reporting off.
import * as Sentry from '@sentry/react-native';

const withoutQuery = (url: string): string => url.split(/[?#]/)[0]!;

// Sent: the error with its message and stack, and what the SDK knows about the device. Turn more on only after checking what it carries.
export const sentryOptions = {
  sendDefaultPii: false,
  // Breadcrumbs would carry console lines and request URLs.
  maxBreadcrumbs: 0,
  // Otherwise every start of the app is reported, not only its errors.
  enableAutoSessionTracking: false,
  // Expo web adds the address of the page and of the previous one; a query or fragment may carry a token.
  beforeSend: <T extends Sentry.ErrorEvent>(event: T): T => {
    const { request } = event;
    if (request?.url) request.url = withoutQuery(request.url);
    if (request?.headers?.Referer) request.headers.Referer = withoutQuery(request.headers.Referer);
    delete request?.query_string;
    return event;
  },
};

export function initSentry(dsn: string | undefined, options: Partial<Sentry.ReactNativeOptions> = {}): boolean {
  if (!dsn) return false;
  Sentry.init({ ...sentryOptions, ...options, dsn });
  return true;
}

// Expo only inlines this exact property access into the bundle.
initSentry(process.env.EXPO_PUBLIC_SENTRY_DSN);
