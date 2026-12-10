// Read when the app is built (production) or started (development): the proxy rule is fixed in the build.
const apiUrl = process.env.API_URL ?? 'http://localhost:3001';

export default defineNuxtConfig({
  compatibilityDate: '2025-07-15',
  devtools: { enabled: false },
  telemetry: false,
  css: ['~/assets/css/main.css'],
  // Same origin for the browser, so the API needs no CORS.
  routeRules: { '/api/**': { proxy: `${apiUrl}/api/**` } },
  // NUXT_PUBLIC_SENTRY_DSN, built into the image: changing it needs a new build. Empty disables error reporting.
  runtimeConfig: { public: { sentryDsn: process.env.NUXT_PUBLIC_SENTRY_DSN ?? '' } },
  // The code outside app/ is type-checked too.
  typescript: { tsConfig: { include: ['../src/**/*'] } },
});
