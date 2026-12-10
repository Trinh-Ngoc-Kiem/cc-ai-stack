import * as Sentry from '@sentry/vue';
import { mount } from '@vue/test-utils';
import { afterAll, describe, expect, it, vi } from 'vitest';
import { createApp, defineComponent, h } from 'vue';
import { observeApp } from './observability';

const DSN = 'https://publickey@sentry.invalid/1';

const Broken = defineComponent({
  props: { secret: { type: String, required: true } },
  setup: () => () => {
    throw new Error('test error');
  },
});

describe('error reporting in the browser', () => {
  afterAll(async () => {
    await Sentry.close();
  });

  it('[C-SEN-01] stays off while the DSN is empty', () => {
    expect(observeApp(createApp({}), '')).toBe(false);
    expect(Sentry.getClient()).toBeUndefined();
  });

  it('[C-SEN-01] sends a component error once, without its props or the DSN', async () => {
    const logs = [vi.spyOn(console, 'log'), vi.spyOn(console, 'warn'), vi.spyOn(console, 'error')];
    const sent: string[] = [];
    // The plugin runs with the app that mounts the component, as in main.ts.
    const plugin = {
      install: (app: Parameters<typeof observeApp>[0]) => {
        observeApp(app, DSN, {
          transport: () => ({
            send: async (envelope: unknown[]) => {
              sent.push(JSON.stringify(envelope[1]));
              return {};
            },
            flush: async () => true,
          }),
        });
      },
    };

    // A log line must not travel with the error; joined so the source around the call does not hold it.
    console.log(['private', 'note'].join('-'));
    const secret = ['typed', 'secret'].join('-');
    const query = ['query', 'secret'].join('-');
    window.history.pushState({}, '', `/?token=${query}`);
    expect(() => mount(() => h(Broken, { secret }), { global: { plugins: [plugin] } })).toThrow('test error');
    await Sentry.flush(2000);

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
    expect(sent.join()).not.toContain('typed-secret');
    expect(sent.join()).not.toContain(query);
    expect(logs.flatMap((spy) => spy.mock.calls).join()).not.toContain('publickey');
  });
});
