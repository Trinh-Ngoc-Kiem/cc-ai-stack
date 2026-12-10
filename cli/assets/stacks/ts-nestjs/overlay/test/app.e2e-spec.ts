import '../src/env';
import { INestApplication } from '@nestjs/common';
import { Test } from '@nestjs/testing';
import request from 'supertest';
import { AppModule } from '../src/app.module';
import { configureApp } from '../src/configure-app';
import { PrismaService } from '../src/prisma/prisma.service';

describe('API (e2e, test database)', () => {
  let app: INestApplication;

  beforeAll(async () => {
    const module = await Test.createTestingModule({ imports: [AppModule] }).compile();
    app = module.createNestApplication();
    configureApp(app);
    await app.init();
    await app.get(PrismaService).item.deleteMany();
  });

  afterAll(async () => {
    await app?.close();
  });

  it('GET /api/health', () => request(app.getHttpServer()).get('/api/health').expect(200, { status: 'ok', database: 'up' }));

  it('creates and lists an item', async () => {
    await request(app.getHttpServer()).post('/api/items').send({ title: '  first  ' }).expect(201);
    const response = await request(app.getHttpServer()).get('/api/items').expect(200);
    expect(response.body).toEqual([expect.objectContaining({ title: 'first' })]);
  });

  it.each([{}, { title: '' }, { title: '   ' }, { title: 'x'.repeat(201) }, { title: 'ok', extra: 1 }, { title: 'a\u0000b' }])(
    'rejects %j',
    (body) => request(app.getHttpServer()).post('/api/items').send(body).expect(400),
  );
});
