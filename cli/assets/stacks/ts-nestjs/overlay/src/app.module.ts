import { Module } from '@nestjs/common';
import { HealthController } from './health/health.controller';
import { ItemsController } from './items/items.controller';
import { ItemsService } from './items/items.service';
import { ObservabilityModule } from './observability.module';
import { PrismaService } from './prisma/prisma.service';

@Module({
  imports: [ObservabilityModule],
  controllers: [HealthController, ItemsController],
  providers: [PrismaService, ItemsService],
})
export class AppModule {}
