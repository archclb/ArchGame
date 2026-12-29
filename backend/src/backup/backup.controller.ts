import {
  BadRequestException,
  Controller,
  Get,
  Headers,
  Post,
  Res,
  UploadedFile,
  UseInterceptors,
  StreamableFile,
} from '@nestjs/common';
import { FileInterceptor } from '@nestjs/platform-express';
import { diskStorage } from 'multer';
import { mkdirSync, unlinkSync } from 'node:fs';
import { randomUUID } from 'node:crypto';
import type { Response } from 'express';
import { BackupService } from './backup.service';

const uploadDirectory = '/tmp/archgame-uploads';
mkdirSync(uploadDirectory, { recursive: true });

@Controller('backup')
export class BackupController {
  constructor(private readonly backup: BackupService) {}

  @Get('status')
  status(@Headers('x-backup-key') key?: string) {
    this.backup.assertAccessKey(key);
    return this.backup.listBackups();
  }

  @Get('download')
  async download(@Headers('x-backup-key') key: string | undefined, @Res({ passthrough: true }) response: Response) {
    this.backup.assertAccessKey(key);
    const path = await this.backup.createManualBackup();
    response.set({
      'Content-Type': 'application/octet-stream',
      'Content-Disposition': `attachment; filename="${path.split('/').pop()}"`,
      'Cache-Control': 'no-store',
    });
    return new StreamableFile(this.backup.createReadStream(path));
  }

  @Post('restore')
  @UseInterceptors(FileInterceptor('file', {
    storage: diskStorage({
      destination: (_req, _file, callback) => callback(null, uploadDirectory),
      filename: (_req, _file, callback) => callback(null, `${Date.now()}-${randomUUID()}.dump`),
    }),
    limits: { fileSize: 2 * 1024 * 1024 * 1024 },
  }))
  async restore(
    @Headers('x-backup-key') key: string | undefined,
    @UploadedFile() file: { path: string; originalname: string; size: number } | undefined,
  ) {
    if (!file) throw new BadRequestException('فایل پشتیبان انتخاب نشده است.');
    try { this.backup.assertAccessKey(key); }
    catch (error) { try { unlinkSync(file.path); } catch { /* temporary upload cleanup */ } throw error; }
    return this.backup.restoreBackup(file.path);
  }
}
