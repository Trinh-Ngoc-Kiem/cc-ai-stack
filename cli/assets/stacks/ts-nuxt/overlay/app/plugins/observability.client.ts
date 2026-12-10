import { observeApp } from '../../src/observability';

export default defineNuxtPlugin((nuxtApp) => {
  observeApp(nuxtApp.vueApp, useRuntimeConfig().public.sentryDsn);
});
