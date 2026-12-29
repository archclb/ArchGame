import { BadRequestException, ConflictException, Injectable, NotFoundException } from '@nestjs/common';
import { Prisma } from '@prisma/client';
import { PrismaService } from '../prisma/prisma.service';
import { calculateUsageCharge } from './pricing';

@Injectable()
export class BillingService {
  constructor(private readonly prisma: PrismaService) {}

  async createDevice(input: { name?: string; type?: string; hourlyRate?: number }) {
    const name = input.name?.trim();
    const type = input.type?.trim();
    const hourlyRate = input.hourlyRate;

    if (!name || !type) throw new BadRequestException('نام و نوع دستگاه الزامی است.');
    if (!Number.isSafeInteger(hourlyRate) || (hourlyRate ?? 0) <= 0) {
      throw new BadRequestException('تعرفه ساعتی باید عدد صحیح مثبت باشد.');
    }

    try {
      return await this.prisma.device.create({ data: { name, type, hourlyRate: hourlyRate as number } });
    } catch (error) {
      if (error instanceof Prisma.PrismaClientKnownRequestError && error.code === 'P2002') {
        throw new ConflictException('دستگاهی با این نام قبلاً ثبت شده است.');
      }
      throw error;
    }
  }

  listDevices() {
    return this.prisma.device.findMany({
      orderBy: { createdAt: 'asc' },
      include: { sessions: { where: { status: 'ACTIVE' }, take: 1 } },
    });
  }

  async startSession(deviceId: string, customerName?: string) {
    const cleanCustomerName = customerName?.trim() || null;

    try {
      return await this.prisma.$transaction(async (tx) => {
        const device = await tx.device.findUnique({ where: { id: deviceId } });
        if (!device) throw new NotFoundException('دستگاه پیدا نشد.');
        if (device.status !== 'AVAILABLE') throw new ConflictException('این دستگاه در حال حاضر آزاد نیست.');

        const activeSession = await tx.session.findFirst({
          where: { deviceId, status: 'ACTIVE' },
          select: { id: true },
        });
        if (activeSession) throw new ConflictException('برای این دستگاه یک جلسه فعال وجود دارد.');

        const session = await tx.session.create({
          data: {
            deviceId,
            customerName: cleanCustomerName,
            hourlyRateSnapshot: device.hourlyRate,
          },
        });
        await tx.device.update({ where: { id: deviceId }, data: { status: 'IN_USE' } });
        return session;
      });
    } catch (error) {
      if (error instanceof Prisma.PrismaClientKnownRequestError && error.code === 'P2002') {
        throw new ConflictException('این دستگاه هم‌اکنون جلسه فعال دیگری دارد.');
      }
      throw error;
    }
  }

  async finishSession(sessionId: string) {
    return this.prisma.$transaction(async (tx) => {
      const session = await tx.session.findUnique({ where: { id: sessionId } });
      if (!session) throw new NotFoundException('جلسه پیدا نشد.');
      if (session.status !== 'ACTIVE') throw new ConflictException('این جلسه قبلاً بسته شده است.');

      // The server clock is authoritative; browser clocks are never used for billing.
      const endedAt = new Date();
      const elapsedMs = Math.max(0, endedAt.getTime() - session.startedAt.getTime());
      const elapsedSeconds = Math.ceil(elapsedMs / 1000);
      const quote = calculateUsageCharge(session.hourlyRateSnapshot, elapsedSeconds);

      const updated = await tx.session.updateMany({
        where: { id: sessionId, status: 'ACTIVE' },
        data: {
          status: 'FINISHED',
          endedAt,
          durationSeconds: quote.durationSeconds,
          usageAmount: quote.usageAmount,
          totalAmount: quote.usageAmount + session.addonsAmount,
        },
      });
      if (updated.count !== 1) throw new ConflictException('این جلسه هم‌زمان توسط اپراتور دیگری بسته شده است.');

      await tx.device.update({ where: { id: session.deviceId }, data: { status: 'AVAILABLE' } });
      return {
        ...session,
        status: 'FINISHED',
        endedAt,
        durationSeconds: quote.durationSeconds,
        billableMinutes: quote.billableMinutes,
        usageAmount: quote.usageAmount,
        addonsAmount: session.addonsAmount,
        totalAmount: quote.usageAmount + session.addonsAmount,
      };
    });
  }

  async quoteSession(sessionId: string) {
    const session = await this.prisma.session.findUnique({ where: { id: sessionId } });
    if (!session) throw new NotFoundException('جلسه پیدا نشد.');

    const now = session.endedAt ?? new Date();
    const elapsedMs = Math.max(0, now.getTime() - session.startedAt.getTime());
    const quote = calculateUsageCharge(session.hourlyRateSnapshot, Math.ceil(elapsedMs / 1000));
    return {
      sessionId,
      status: session.status,
      hourlyRate: session.hourlyRateSnapshot,
      ...quote,
      addonsAmount: session.addonsAmount,
      totalAmount: quote.usageAmount + session.addonsAmount,
    };
  }
}
