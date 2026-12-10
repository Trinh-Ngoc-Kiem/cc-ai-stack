import * as Sentry from '@sentry/react-native';

const DSN = 'https://publickey@sentry.invalid/1';

// Importing the module starts Sentry with the DSN of the shell or of .env, which the tests must not use.
delete process.env.EXPO_PUBLIC_SENTRY_DSN;
// eslint-disable-next-line @typescript-eslint/no-require-imports -- it has to load after the line above
const { initSentry } = require('./observability') as typeof import('./observability');

describe('error reporting in the app', () => {
  afterAll(async () => {
    await Sentry.close();
  });

  it('[C-SEN-01] stays off while the DSN is empty', () => {
    expect(initSentry('')).toBe(false);
    expect(Sentry.getClient()).toBeUndefined();
  });

  it('[C-SEN-01] sends an error once', async () => {
    const sent: string[] = [];
    initSentry(DSN, {
      // Jest has no native module.
      enableNative: false,
      transport: () => ({
        send: async (envelope) => {
          sent.push(JSON.stringify(envelope[1]));
          return {};
        },
        flush: async () => true,
      }),
    });

    // A log line must not travel with the error; joined so the source around the call does not hold it.
    console.log(['private', 'note'].join('-'));
    Sentry.captureException(new Error('test error'));
    await Sentry.flush();

    expect(sent.filter((item) => item.includes('test error'))).toHaveLength(1);
    expect(sent.join()).not.toContain('private-note');
  });

  it('does not send the query of a URL, which Expo web adds to every event', async () => {
    const sent: string[] = [];
    initSentry(DSN, {
      enableNative: false,
      transport: () => ({
        send: async (envelope) => {
          sent.push(JSON.stringify(envelope[1]));
          return {};
        },
        flush: async () => true,
      }),
    });

    Sentry.captureEvent({
      message: 'on web',
      request: {
        url: 'https://app.invalid/reset?token=secret-value#secret-hash',
        query_string: 'token=secret-value',
        // The browser SDK also adds the address of the previous page.
        headers: { Referer: 'https://app.invalid/login?code=secret-referrer' },
      },
    });
    await Sentry.flush();

    expect(sent.join()).toContain('https://app.invalid/reset');
    expect(sent.join()).toContain('https://app.invalid/login');
    expect(sent.join()).not.toMatch(/secret-value|secret-hash|secret-referrer/);
  });
});
