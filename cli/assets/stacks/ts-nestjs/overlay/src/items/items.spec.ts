import type { PrismaService } from '../prisma/prisma.service';
import { ItemsController } from './items.controller';
import { ItemsService } from './items.service';

const item = { findMany: jest.fn().mockResolvedValue([]), create: jest.fn().mockResolvedValue({ id: 1 }) };
const controller = new ItemsController(new ItemsService({ item } as unknown as PrismaService));

describe('items', () => {
  it('lists the newest first, with a limit', async () => {
    await expect(controller.list()).resolves.toEqual([]);
    expect(item.findMany).toHaveBeenCalledWith({ orderBy: { id: 'desc' }, take: 50 });
  });

  it('creates an item with the given title', async () => {
    await expect(controller.create({ title: 'a' })).resolves.toEqual({ id: 1 });
    expect(item.create).toHaveBeenCalledWith({ data: { title: 'a' } });
  });
});
