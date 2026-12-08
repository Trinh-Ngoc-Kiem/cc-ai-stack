import { PrismaService } from './prisma.service';

describe('PrismaService', () => {
  const original = process.env.DATABASE_URL;
  afterEach(() => {
    process.env.DATABASE_URL = original;
  });

  it('refuses to start without DATABASE_URL', () => {
    delete process.env.DATABASE_URL;
    expect(() => new PrismaService()).toThrow('DATABASE_URL');
  });

  it('disconnects on shutdown', async () => {
    process.env.DATABASE_URL = 'postgresql://user:pass@localhost:1/unused';
    const service = new PrismaService();
    const disconnect = jest.spyOn(service, '$disconnect').mockResolvedValue();
    await service.onModuleDestroy();
    expect(disconnect).toHaveBeenCalled();
  });
});
