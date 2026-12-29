import {
  BadRequestException,
  Injectable,
  Logger,
  OnModuleDestroy,
  OnModuleInit,
  UnauthorizedException,
} from '@nestjs/common';
import { timingSafeEqual } from 'node:crypto';
import { createReadStream, mkdirSync, readdirSync, statSync, unlinkSync } from 'node:fs';
import { join, basename } from 'node:path';
import { spawn } from 'node:child_process';

type BackupInfo = { name: string; size: number; createdAt: string; kind: 'manual' | 'automatic' | 'safety' };

@Injectable()
export class BackupService implements OnModuleInit, OnModuleDestroy {
  private readonly logger = new Logger(BackupService.name);
  private readonly directory = process.env.BACKUP_DIR || '/backups';
  private restoreInProgress = false;
  private scheduledTimer?: NodeJS.Timeout;

  onModuleInit() {
    mkdirSync(this.directory, { recursive: true });
    if (process.env.BACKUP_AUTO_ENABLED === 'false') return;
    const latestAutomatic = this.readBackups()
      .filter(item => item.kind === 'automatic')
      .sort((a, b) => b.createdAt.localeCompare(a.createdAt))[0];
    if (!latestAutomatic || Date.now() - new Date(latestAutomatic.createdAt).getTime() > 24 * 60 * 60 * 1000) {
      void this.runAutomaticBackup();
    }
    this.scheduleNextAutomaticBackup();
  }

  onModuleDestroy() {
    if (this.scheduledTimer) clearTimeout(this.scheduledTimer);
  }

  private scheduleNextAutomaticBackup() {
    const now = new Date();
    const next = new Date(now);
    next.setHours(2, 0, 0, 0);
    if (next <= now) next.setDate(next.getDate() + 1);
    this.scheduledTimer = setTimeout(async () => {
      await this.runAutomaticBackup();
      this.scheduleNextAutomaticBackup();
    }, next.getTime() - now.getTime());
  }

  assertAccessKey(candidate?: string) {
    const expected = process.env.BACKUP_ACCESS_KEY;
    if (!expected || !candidate) throw new UnauthorizedException('کلید دسترسی بکاپ تنظیم نشده یا معتبر نیست. مقدار BACKUP_ACCESS_KEY را در فایل .env تنظیم کنید.');
    const a = Buffer.from(expected);
    const b = Buffer.from(candidate);
    if (a.length !== b.length || !timingSafeEqual(a, b)) {
      throw new UnauthorizedException('کلید دسترسی بکاپ اشتباه است.');
    }
  }

  listBackups() {
    const backups = this.readBackups();
    return {
      configured: Boolean(process.env.BACKUP_ACCESS_KEY),
      automaticEnabled: process.env.BACKUP_AUTO_ENABLED !== 'false',
      retentionDays: Number(process.env.BACKUP_RETENTION_DAYS || 30),
      backups: backups.sort((a, b) => b.createdAt.localeCompare(a.createdAt)).slice(0, 30),
    };
  }

  async createManualBackup() {
    return this.createBackupFile('manual');
  }

  async restoreBackup(uploadPath: string) {
    if (this.restoreInProgress) throw new BadRequestException('عملیات دیگری در حال اجراست؛ کمی بعد دوباره تلاش کنید.');
    this.restoreInProgress = true;
    let safetyPath = '';
    let targetRestoreCommitted = false;
    let safetyRestoreCompleted = false;
    try {
      await this.runCommand('pg_restore', ['--list', uploadPath]);
      safetyPath = await this.createBackupFile('safety');
      try {
        await this.runCommand('pg_restore', [
          '--clean', '--if-exists', '--single-transaction', '--exit-on-error',
          '--no-owner', '--no-acl', '--dbname', this.databaseUrl(), uploadPath,
        ]);
        targetRestoreCommitted = true;
        try {
          await this.runCommand('npx', ['prisma', 'migrate', 'deploy']);
        } catch (migrationError) {
          this.logger.error('Post-restore migrations failed; restoring the safety backup.', migrationError instanceof Error ? migrationError.stack : String(migrationError));
          await this.runCommand('pg_restore', [
            '--clean', '--if-exists', '--single-transaction', '--exit-on-error',
            '--no-owner', '--no-acl', '--dbname', this.databaseUrl(), safetyPath,
          ]);
          safetyRestoreCompleted = true;
          targetRestoreCommitted = false;
          throw new Error('Migration failed; the pre-restore safety backup was restored.');
        }
      } catch (error) {
        this.logger.error('Restore failed; transaction rollback or safety restore was attempted.', error instanceof Error ? error.stack : String(error));
        const detail = targetRestoreCommitted && !safetyRestoreCompleted
          ? 'مهاجرت پس از بازیابی شکست خورد و بازگردانی بکاپ ایمنی نیز کامل نشد؛ برای بازیابی دستی از فایل ایمنی استفاده کنید.'
          : 'بازیابی انجام نشد؛ تراکنش برگشت خورد یا بکاپ ایمنی بازگردانده شد.';
        throw new BadRequestException(`${detail} فایل ایمنی: ${basename(safetyPath)}`);
      }
      return { success: true, safetyBackup: basename(safetyPath), message: 'بازیابی با موفقیت انجام شد. برای اطمینان، صفحه را تازه‌سازی کنید.' };
    } finally {
      this.restoreInProgress = false;
      try { unlinkSync(uploadPath); } catch { /* temporary upload may already be removed */ }
    }
  }

  async createBackupFile(kind: BackupInfo['kind']) {
    mkdirSync(this.directory, { recursive: true });
    const timestamp = new Date().toISOString().replace(/[:.]/g, '-');
    const fileName = `archgame-${kind}-${timestamp}.dump`;
    const filePath = join(this.directory, fileName);
    try {
      await this.runCommand('pg_dump', ['--format=custom', '--no-owner', '--no-acl', '--file', filePath, '--dbname', this.databaseUrl()]);
      return filePath;
    } catch (error) {
      try { unlinkSync(filePath); } catch { /* incomplete output cleanup */ }
      throw new BadRequestException('ساخت فایل پشتیبان ناموفق بود. اتصال دیتابیس و فضای دیسک را بررسی کنید.');
    }
  }

  createReadStream(filePath: string) {
    return createReadStream(filePath);
  }


  private async runAutomaticBackup() {
    try {
      const file = await this.createBackupFile('automatic');
      this.logger.log(`Automatic backup created: ${basename(file)}`);
      this.pruneOldBackups();
    } catch (error) {
      this.logger.error('Automatic backup failed', error instanceof Error ? error.stack : String(error));
    }
  }

  private pruneOldBackups() {
    const retentionDays = Math.max(1, Number(process.env.BACKUP_RETENTION_DAYS || 30));
    const cutoff = Date.now() - retentionDays * 24 * 60 * 60 * 1000;
    for (const backup of this.readBackups()) {
      const path = join(this.directory, backup.name);
      const backupCutoff = backup.kind === 'safety' ? Date.now() - 90 * 24 * 60 * 60 * 1000 : cutoff;
      if (new Date(backup.createdAt).getTime() < backupCutoff) {
        try { unlinkSync(path); } catch { /* ignore cleanup errors */ }
      }
    }
  }

  private readBackups(): BackupInfo[] {
    try {
      return readdirSync(this.directory)
        .filter(name => /^archgame-(manual|automatic|safety)-.+\.dump$/.test(name))
        .map(name => {
          const info = statSync(join(this.directory, name));
          const kind = name.includes('-manual-') ? 'manual' : name.includes('-safety-') ? 'safety' : 'automatic';
          return { name, size: info.size, createdAt: info.mtime.toISOString(), kind };
        });
    } catch { return []; }
  }

  private databaseUrl() {
    const url = process.env.DATABASE_URL;
    if (!url) throw new BadRequestException('DATABASE_URL تنظیم نشده است.');
    return url;
  }

  private runCommand(command: string, args: string[]) {
    return new Promise<void>((resolve, reject) => {
      const child = spawn(command, args, { env: process.env, stdio: ['ignore', 'ignore', 'pipe'] });
      let stderr = '';
      child.stderr.on('data', chunk => { stderr += chunk.toString(); });
      child.once('error', reject);
      child.once('close', code => code === 0 ? resolve() : reject(new Error(`${command} exited with code ${code}: ${stderr.slice(-4000)}`)));
    });
  }
}
