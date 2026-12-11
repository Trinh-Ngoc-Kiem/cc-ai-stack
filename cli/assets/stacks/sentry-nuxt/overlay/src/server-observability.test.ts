// @vitest-environment node
import * as Sentry from '@sentry/node';
import { createServer } from 'node:http';
import type { AddressInfo } from 'node:net';
import { afterAll, describe, expect, it } from 'vitest';
import { observeServer } from './server-observability';

const DSN = 'https://publickey@sentry.invalid/1';

const nitroApp = () => {
  const listeners: ((error: Error) => void)[] = [];
  return {
    hooks: { hook: (_: 'error', listener: (error: Error) => void) => listeners.push(listener) },
    fail: (error: Error) => listeners.forEach((listener) => listener(error)),
  };
};

describe('error reporting on the server', () => {
  afterAll(async () => {
    await Sentry.close();
  });

  it('[C-SEN-01] stays off while SENTRY_DSN is empty', () => {
    expect(observeServer(nitroApp(), '')).toBe(false);
    expect(Sentry.getClient()).toBeUndefined();
  });

  it('[C-SEN-01] sends a server error once, without the request, and no "not found"', async () => {
    const sent: string[] = [];
    const app = nitroApp();
    observeServer(app, DSN, {
      transport: () => ({
        send: async (envelope: unknown[]) => {
          sent.push(JSON.stringify(envelope[1]));
          return {};
        },
        flush: async () => true,
      }),
    });

    // Joined at run time: the source lines around an error are sent with it.
    const missing = ['missing', 'page'].join('-');
    const secret = ['query', 'secret'].join('-');
    // The errors are raised while a real request is handled, as in Nitro.
    const server = createServer((_, response) => {
      app.fail(new Error('test error'));
      app.fail(Object.assign(new Error(missing), { statusCode: 404 }));
      response.end();
    });
    await new Promise<void>((resolve) => server.listen(0, '127.0.0.1', resolve));
    const { port } = server.address() as AddressInfo;
    await fetch(`http://127.0.0.1:${port}/?token=${secret}`, {
      headers: { referer: `http://example.test/?from=${secret}`, 'x-custom': secret, cookie: `id=${secret}` },
    });
    server.close();
    await Sentry.flush(2000);

    expect(sent.filter((item) => item.includes('test error'))).toHaveLength(1);
    expect(sent.join()).not.toContain(missing);
    expect(sent.join()).not.toContain(secret);
    expect(Sentry.getClient()?.getOptions().dataCollection).toMatchObject({ userInfo: false, httpHeaders: false, httpBodies: [] });
  });
});
