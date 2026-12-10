import * as Sentry from '@sentry/nextjs';
import { afterAll, describe, expect, it, vi } from 'vitest';
import { initSentry } from './instrumentation-client';

const DSN = 'https://publickey@sentry.invalid/1';

describe('error reporting in the browser', () => {
  afterAll(async () => {
    await Sentry.close();
  });

  it('[C-SEN-01] stays off while the DSN is empty', () => {
    expect(initSentry('')).toBe(false);
    expect(Sentry.getClient()).toBeUndefined();
  });

  it('[C-SEN-02] sends an error once, without printing the DSN', async () => {
    const logs = [vi.spyOn(console, 'log'), vi.spyOn(console, 'warn'), vi.spyOn(console, 'error')];
    const sent: string[] = [];
    initSentry(DSN, {
      transport: () => ({
        send: async (envelope: unknown[]) => {
          sent.push(JSON.stringify(envelope[1]));
          return {};
        },
        flush: async () => true,
      }),
    });

    // A log line must not travel with the error; joined so the source around the call does not hold it.
    console.log(['private', 'note'].join('-'));
    Sentry.captureException(new Error('test error'));
    await Sentry.flush(2000);

    // What the client really runs with: nothing about the request or the user.
    expect(Sentry.getClient()?.getOptions().dataCollection).toMatchObject({
      userInfo: false,
      cookies: false,
      httpHeaders: false,
      httpBodies: [],
      urlQueryParams: false,
      stackFrameVariables: false,
    });
    expect(sent.filter((item) => item.includes('test error'))).toHaveLength(1);
    expect(sent.join()).not.toContain('private-note');
    expect(logs.flatMap((spy) => spy.mock.calls).join()).not.toContain('publickey');
  });
});
