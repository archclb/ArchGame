import { Module } from '@nestjs/common';
import { AppController } from './app.controller';
import { BillingController } from './billing/billing.controller';
import { BillingService } from './billing/billing.service';
import { PrismaModule } from './prisma/prisma.module';

@Module({
  imports: [PrismaModule],
  controllers: [AppController, BillingController],
  providers: [BillingService],
})
export class AppModule {}
