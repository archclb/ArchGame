import { Module } from '@nestjs/common';
import { AppController } from './app.controller';
import { BillingController } from './billing/billing.controller';
import { BillingService } from './billing/billing.service';
import { PrismaModule } from './prisma/prisma.module';
import { BackupController } from './backup/backup.controller';
import { BackupService } from './backup/backup.service';
import { AuthModule } from './auth/auth.module';
import { AuthGuard } from './auth/auth.guard';
import { APP_GUARD } from '@nestjs/core';

@Module({
  imports: [PrismaModule, AuthModule],
  controllers: [AppController, BillingController, BackupController],
  providers: [BillingService, BackupService, { provide: APP_GUARD, useExisting: AuthGuard }],
})
export class AppModule {}
