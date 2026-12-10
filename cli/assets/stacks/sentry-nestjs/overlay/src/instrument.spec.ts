import { BadRequestException, Controller, Get, INestApplication } from '@nestjs/common';
import { Test } from '@nestjs/testing';
import * as Sentry from '@sentry/nestjs';
import { initSentry } from './instrument';
import { ObservabilityModule } from './observability.module';

const DSN = 'https://publickey@sentry.invalid/1';

@Controller('boom')
class BoomController {
  @Get()
  boom(): never {
    throw new Error('test error');
  }

  @Get('bad')
  bad(): never {
    throw new BadRequestException('expected');
  }
}

describe('error reporting', () => {
  let app: INestApplication;
  let url: string;
  const sent: string[] = [];

  afterAll(async () => {
    await app?.close();
    await Sentry.close();
  });

  it('[C-SEN-01] stays off while SENTRY_DSN is empty', () => {
    expect(initSentry('')).toBe(false);
    expect(Sentry.getClient()).toBeUndefined();
  });

  it('[C-SEN-02] sends an unhandled error once, without printing the DSN', async () => {
    const logs = [jest.spyOn(console, 'log'), jest.spyOn(console, 'warn'), jest.spyOn(console, 'error')];
    logs.forEach((spy) => spy.mockImplementation(() => {}));
    initSentry(DSN, {
      transport: () => ({
        send: async (envelope) => {
          sent.push(JSON.stringify(envelope[1]));
          return {};
        },
        flush: async () => true,
      }),
    });
    const moduleRef = await Test.createTestingModule({ imports: [ObservabilityModule], controllers: [BoomController] }).compile();
    app = moduleRef.createNestApplication({ logger: false });
    await app.listen(0, '127.0.0.1');
    url = await app.getUrl();

    expect((await fetch(`${url}/boom/bad`)).status).toBe(400);
    expect((await fetch(`${url}/boom`)).status).toBe(500);
    await Sentry.flush(2000);

    expect(Sentry.getClient()?.getOptions().maxBreadcrumbs).toBe(0);
    // What the client really runs with: nothing about the request or the user.
    expect(Sentry.getClient()?.getOptions().dataCollection).toMatchObject({
      userInfo: false,
      cookies: false,
      httpHeaders: false,
      httpBodies: [],
      urlQueryParams: false,
      stackFrameVariables: false,
    });
    const events = sent.filter((item) => item.includes('"exception"'));
    expect(events).toHaveLength(1);
    expect(events[0]).toContain('test error');
    expect(logs.flatMap((spy) => spy.mock.calls).join()).not.toContain('publickey');
    logs.forEach((spy) => spy.mockRestore());
  });
});
