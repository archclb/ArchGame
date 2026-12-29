import { Module } from '@nestjs/common';
import { AppController } from './app.controller';
import { BillingController } from './billing/billing.controller';
import { BillingService } from './billing/billing.service';
import { PrismaModule } from './prisma/prisma.module';
import { BackupController } from './backup/backup.controller';
import { BackupService } from './backup/backup.service';

@Module({
  imports: [PrismaModule],
  controllers: [AppController, BillingController, BackupController],
  providers: [BillingService, BackupService],
})
export class AppModule {}
