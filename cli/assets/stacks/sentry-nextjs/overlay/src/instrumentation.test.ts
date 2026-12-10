// @vitest-environment node
import * as Sentry from '@sentry/nextjs';
import { afterAll, describe, expect, it, vi } from 'vitest';
import { onRequestError, register } from './instrumentation';

const DSN = 'https://publickey@sentry.invalid/1';

describe('error reporting on the server', () => {
  afterAll(async () => {
    vi.unstubAllEnvs();
    await Sentry.close();
  });

  it('[C-SEN-01] stays off while SENTRY_DSN is empty', () => {
    vi.stubEnv('SENTRY_DSN', '');
    register();
    expect(Sentry.getClient()).toBeUndefined();
  });

  it('[C-SEN-02] sends a failed request once, without its headers', async () => {
    vi.stubEnv('SENTRY_DSN', DSN);
    const sent: string[] = [];
    register({
      transport: () => ({
        send: async (envelope: unknown[]) => {
          sent.push(JSON.stringify(envelope[1]));
          return {};
        },
        flush: async () => true,
      }),
    });

    // Joined at run time: the source lines around an error are sent with it.
    const header = ['private', 'value'].join('-');
    await onRequestError(
      new Error('test error'),
      { path: '/boom', method: 'GET', headers: { 'x-custom': header } },
      { routerKind: 'App Router', routePath: '/boom', routeType: 'route' },
    );
    await Sentry.flush(2000);

    expect(sent.filter((item) => item.includes('test error'))).toHaveLength(1);
    expect(sent.join()).not.toContain(header);
    expect(Sentry.getClient()?.getOptions().dataCollection).toMatchObject({ userInfo: false, httpHeaders: false, httpBodies: [] });
  });
});
