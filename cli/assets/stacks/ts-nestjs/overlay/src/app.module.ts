import { Module } from '@nestjs/common';
import { HealthController } from './health/health.controller';
import { ItemsController } from './items/items.controller';
import { ItemsService } from './items/items.service';
import { PrismaService } from './prisma/prisma.service';

@Module({
  controllers: [HealthController, ItemsController],
  providers: [PrismaService, ItemsService],
})
export class AppModule {}
