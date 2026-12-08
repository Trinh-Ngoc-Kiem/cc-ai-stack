import { ServiceUnavailableException } from '@nestjs/common';
import type { PrismaService } from '../prisma/prisma.service';
import { HealthController } from './health.controller';

const controller = (query: jest.Mock) => new HealthController({ $queryRaw: query } as unknown as PrismaService);

describe('HealthController', () => {
  it('reports ok when the database answers', async () => {
    const result = await controller(jest.fn().mockResolvedValue([1])).check();
    expect(result).toEqual({ status: 'ok', database: 'up' });
  });

  it('fails with 503 when the database does not answer', async () => {
    const broken = controller(jest.fn().mockRejectedValue(new Error('down')));
    await expect(broken.check()).rejects.toBeInstanceOf(ServiceUnavailableException);
  });
});
