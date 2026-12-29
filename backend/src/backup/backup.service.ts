import {
  BadRequestException,
  Injectable,
  Logger,
  OnModuleDestroy,
  OnModuleInit,
  UnauthorizedException,
} from '@nestjs/common';
import { timingSafeEqual, scryptSync, randomBytes, randomUUID, createCipheriv, createDecipheriv } from 'node:crypto';
import { createReadStream, createWriteStream, mkdirSync, readdirSync, statSync, unlinkSync, openSync, readSync, closeSync } from 'node:fs';
import { join, basename } from 'node:path';
import { spawn } from 'node:child_process';
import { pipeline, finished } from 'node:stream/promises';
import { Transform } from 'node:stream';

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
    const uploadDumpPath = join('/tmp', `archgame-restore-${randomUUID()}.dump`);
    const safetyDumpPath = join('/tmp', `archgame-safety-${randomUUID()}.dump`);
    let safetyPath = '';
    let targetRestoreCommitted = false;
    let safetyRestoreCompleted = false;
    try {
      await this.decryptBackup(uploadPath, uploadDumpPath);
      await this.runCommand('pg_restore', ['--list', uploadDumpPath]);
      safetyPath = await this.createBackupFile('safety');
      await this.decryptBackup(safetyPath, safetyDumpPath);
      try {
        await this.restoreDump(uploadDumpPath);
        targetRestoreCommitted = true;
        try {
          await this.runCommand('npx', ['prisma', 'migrate', 'deploy']);
        } catch (migrationError) {
          this.logger.error('Post-restore migrations failed; restoring the safety backup.', migrationError instanceof Error ? migrationError.stack : String(migrationError));
          await this.restoreDump(safetyDumpPath);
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
      for (const path of [uploadPath, uploadDumpPath, safetyDumpPath]) {
        try { unlinkSync(path); } catch { /* temporary file cleanup */ }
      }
    }
  }

  async createBackupFile(kind: BackupInfo['kind']) {
    mkdirSync(this.directory, { recursive: true });
    const timestamp = new Date().toISOString().replace(/[:.]/g, '-');
    const fileName = `archgame-${kind}-${timestamp}.agbackup`;
    const filePath = join(this.directory, fileName);
    const dumpPath = join('/tmp', `archgame-export-${randomUUID()}.dump`);
    try {
      await this.runCommand('pg_dump', ['--format=custom', '--no-owner', '--no-acl', '--file', dumpPath, '--dbname', this.databaseUrl()]);
      await this.encryptDump(dumpPath, filePath);
      return filePath;
    } catch (error) {
      try { unlinkSync(filePath); } catch { /* incomplete output cleanup */ }
      throw new BadRequestException('ساخت فایل پشتیبان ناموفق بود. اتصال دیتابیس و فضای دیسک را بررسی کنید.');
    } finally {
      try { unlinkSync(dumpPath); } catch { /* temporary dump cleanup */ }
    }
  }

  createReadStream(filePath: string) {
    return createReadStream(filePath);
  }

  private backupEncryptionKey(salt: Buffer) {
    const secret = process.env.BACKUP_ACCESS_KEY;
    if (!secret) throw new BadRequestException('کلید رمزنگاری بکاپ تنظیم نشده است.');
    return scryptSync(secret, salt, 32);
  }

  private async encryptDump(sourcePath: string, destinationPath: string) {
    const salt = randomBytes(16);
    const iv = randomBytes(12);
    const cipher = createCipheriv('aes-256-gcm', this.backupEncryptionKey(salt), iv);
    const output = createWriteStream(destinationPath);
    output.write(Buffer.concat([Buffer.from('AGBK1'), salt, iv]));
    try {
      await pipeline(createReadStream(sourcePath), cipher, output, { end: false });
      output.write(cipher.getAuthTag());
      output.end();
      await finished(output);
    } catch (error) {
      output.destroy();
      throw error;
    }
  }

  private async decryptBackup(sourcePath: string, destinationPath: string) {
    const info = statSync(sourcePath);
    const headerLength = 33;
    const tagLength = 16;
    if (info.size <= headerLength + tagLength) throw new BadRequestException('فایل بکاپ ناقص یا خالی است.');
    const fd = openSync(sourcePath, 'r');
    const header = Buffer.alloc(headerLength);
    const tag = Buffer.alloc(tagLength);
    try {
      if (readSync(fd, header, 0, headerLength, 0) !== headerLength ||
          readSync(fd, tag, 0, tagLength, info.size - tagLength) !== tagLength) {
        throw new BadRequestException('ساختار فایل بکاپ معتبر نیست.');
      }
    } finally { closeSync(fd); }
    if (header.subarray(0, 5).toString() !== 'AGBK1') throw new BadRequestException('فرمت فایل پشتیبان ArchGame معتبر نیست.');
    const salt = header.subarray(5, 21);
    const iv = header.subarray(21, 33);
    const decipher = createDecipheriv('aes-256-gcm', this.backupEncryptionKey(salt), iv);
    decipher.setAuthTag(tag);
    try {
      await pipeline(
        createReadStream(sourcePath, { start: headerLength, end: info.size - tagLength - 1 }),
        decipher,
        createWriteStream(destinationPath),
      );
    } catch {
      try { unlinkSync(destinationPath); } catch { /* invalid plaintext cleanup */ }
      throw new BadRequestException('رمزگشایی فایل ناموفق بود؛ کلید بکاپ اشتباه است یا فایل دستکاری/خراب شده است.');
    }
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
        .filter(name => /^archgame-(manual|automatic|safety)-.+\.agbackup$/.test(name))
        .map(name => {
          const info = statSync(join(this.directory, name));
          const kind = name.includes('-manual-') ? 'manual' : name.includes('-safety-') ? 'safety' : 'automatic';
          return { name, size: info.size, createdAt: info.mtime.toISOString(), kind };
        });
    } catch { return []; }
  }

  private async restoreDump(dumpPath: string) {
    const sqlPath = join('/tmp', `archgame-restore-${randomUUID()}.sql`);
    try {
      // pg_restore 19 emits SET transaction_timeout, which PostgreSQL 16 does not support.
      // Export SQL first, remove only that version-specific SET, then apply atomically via psql.
      await this.runCommand('pg_restore', [
        '--clean', '--if-exists', '--exit-on-error', '--no-owner', '--no-acl',
        '--file', sqlPath, dumpPath,
      ]);
      const client = spawn('psql', [
        '--single-transaction', '--set', 'ON_ERROR_STOP=1',
        '--dbname', this.databaseUrl(),
      ], { env: process.env, stdio: ['pipe', 'ignore', 'pipe'] });
      let stderr = '';
      client.stderr.on('data', chunk => { stderr += chunk.toString(); });
      let pendingLine = '';
      const filteredSql = new Transform({
        transform(chunk, _encoding, callback) {
          const parts = (pendingLine + chunk.toString()).split('\\n');
          pendingLine = parts.pop() || '';
          const safeLines = parts.filter(line => !/^\\s*SET\\s+transaction_timeout\\s*=\\s*0\\s*;\\s*$/i.test(line));
          callback(null, safeLines.length ? safeLines.join('\\n') + '\\n' : '');
        },
        flush(callback) {
          if (pendingLine && !/^\\s*SET\\s+transaction_timeout\\s*=\\s*0\\s*;\\s*$/i.test(pendingLine)) callback(null, pendingLine);
          else callback();
        },
      });
      try {
        await pipeline(createReadStream(sqlPath), filteredSql, client.stdin);
      } catch (error) {
        client.kill();
        throw error;
      }
      const code: number | null = await new Promise((resolve, reject) => {
        client.once('error', reject);
        client.once('close', resolve);
      });
      if (code !== 0) throw new Error(`psql exited with code ${code}: ${stderr.slice(-4000)}`);
    } finally {
      try { unlinkSync(sqlPath); } catch { /* temporary SQL cleanup */ }
    }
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
