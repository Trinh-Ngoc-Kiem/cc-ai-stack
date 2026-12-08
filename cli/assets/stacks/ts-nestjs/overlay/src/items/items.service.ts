import { Injectable } from '@nestjs/common';
import { PrismaService } from '../prisma/prisma.service';

// Sample resource showing the layers. Replace it with the first real feature.
@Injectable()
export class ItemsService {
  constructor(private readonly prisma: PrismaService) {}

  list() {
    return this.prisma.item.findMany({ orderBy: { id: 'desc' }, take: 50 });
  }

  create(title: string) {
    return this.prisma.item.create({ data: { title } });
  }
}
