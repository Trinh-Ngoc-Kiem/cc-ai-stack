import { Controller, Get, INestApplication } from '@nestjs/common';
import { Test } from '@nestjs/testing';
import request from 'supertest';
import { configureApp } from './configure-app';

@Controller('ping')
class PingController {
  @Get()
  ping() {
    return 'pong';
  }
}

const EXPO_WEB = 'http://localhost:8081';

describe('CORS_ORIGINS', () => {
  const saved = process.env.CORS_ORIGINS;
  let app: INestApplication;

  const allowed = async (setting: string, origin: string) => {
    process.env.CORS_ORIGINS = setting;
    const module = await Test.createTestingModule({ controllers: [PingController] }).compile();
    app = module.createNestApplication();
    configureApp(app);
    await app.init();
    const response = await request(app.getHttpServer()).get('/api/ping').set('Origin', origin).expect(200);
    return response.headers['access-control-allow-origin'];
  };

  afterEach(async () => {
    await app.close();
    if (saved === undefined) delete process.env.CORS_ORIGINS;
    else process.env.CORS_ORIGINS = saved;
  });

  it.each(['', '*'])('sends no header for "%s"', async (setting) => {
    expect(await allowed(setting, EXPO_WEB)).toBeUndefined();
  });

  it('allows a listed origin', async () => {
    expect(await allowed(`https://example.com, ${EXPO_WEB}/`, EXPO_WEB)).toBe(EXPO_WEB);
  });

  // A JSON POST is preceded by a preflight request in the browser.
  it('answers the preflight of a listed origin', async () => {
    await allowed(EXPO_WEB, EXPO_WEB);
    const response = await request(app.getHttpServer())
      .options('/api/ping')
      .set('Origin', EXPO_WEB)
      .set('Access-Control-Request-Method', 'POST')
      .expect(204);
    expect(response.headers['access-control-allow-origin']).toBe(EXPO_WEB);
  });

  it('does not allow any other origin', async () => {
    expect(await allowed(EXPO_WEB, 'https://evil.example')).toBeUndefined();
  });
});
