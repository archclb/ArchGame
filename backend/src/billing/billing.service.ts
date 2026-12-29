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
      include: { sessions: { where: { status: 'ACTIVE' }, take: 1, include: { addons: true } } },
    });
  }


  async updateDevice(deviceId: string, input: { name?: string; type?: string; hourlyRate?: number; status?: 'AVAILABLE' | 'DISABLED' }) {
    const device = await this.prisma.device.findUnique({ where: { id: deviceId } });
    if (!device) throw new NotFoundException('دستگاه پیدا نشد.');
    const data: Prisma.DeviceUpdateInput = {};
    if (input.name !== undefined) { const name = input.name.trim(); if (!name) throw new BadRequestException('نام دستگاه الزامی است.'); data.name = name; }
    if (input.type !== undefined) { const type = input.type.trim(); if (!type) throw new BadRequestException('نوع دستگاه الزامی است.'); data.type = type; }
    if (input.hourlyRate !== undefined) { if (!Number.isSafeInteger(input.hourlyRate) || input.hourlyRate <= 0) throw new BadRequestException('تعرفه ساعتی باید عدد صحیح مثبت باشد.'); data.hourlyRate = input.hourlyRate; }
    if (input.status !== undefined) {
      if (!['AVAILABLE', 'DISABLED'].includes(input.status)) throw new BadRequestException('وضعیت دستگاه نامعتبر است.');
      if (device.status === 'IN_USE') throw new ConflictException('دستگاه در حال استفاده را نمی‌توان غیرفعال کرد.');
      data.status = input.status as Prisma.DeviceUpdateInput['status'];
    }
    try { return await this.prisma.device.update({ where: { id: deviceId }, data }); }
    catch (error) {
      if (error instanceof Prisma.PrismaClientKnownRequestError && error.code === 'P2002') throw new ConflictException('دستگاهی با این نام قبلاً ثبت شده است.');
      throw error;
    }
  }

  listSessions(search?: string) {
    const term = search?.trim();
    return this.prisma.session.findMany({
      where: term ? { OR: [{ customerName: { contains: term, mode: 'insensitive' } }, { device: { is: { name: { contains: term, mode: 'insensitive' } } } }] } : {},
      orderBy: { startedAt: 'desc' }, take: 200,
      include: { device: { select: { id: true, name: true, type: true } }, addons: true },
    });
  }

  async updateSessionAddon(sessionId: string, addonId: string, input: { name?: string; unitPrice?: number; quantity?: number }) {
    return this.prisma.$transaction(async tx => {
      const session = await tx.session.findUnique({ where: { id: sessionId } });
      if (!session) throw new NotFoundException('جلسه پیدا نشد.');
      if (session.status !== 'ACTIVE') throw new ConflictException('فقط اقلام جلسه فعال قابل ویرایش هستند.');
      const item = await tx.sessionAddon.findFirst({ where: { id: addonId, sessionId } });
      if (!item) throw new NotFoundException('قلم جانبی پیدا نشد.');
      const name = input.name === undefined ? item.name : input.name.trim();
      const unitPrice = input.unitPrice ?? item.unitPrice;
      const quantity = input.quantity ?? item.quantity;
      if (!name) throw new BadRequestException('نام قلم الزامی است.');
      if (!Number.isSafeInteger(unitPrice) || unitPrice <= 0) throw new BadRequestException('قیمت باید عدد صحیح مثبت باشد.');
      if (!Number.isSafeInteger(quantity) || quantity < 1 || quantity > 1000) throw new BadRequestException('تعداد باید بین ۱ تا ۱۰۰۰ باشد.');
      const newTotal = BigInt(unitPrice) * BigInt(quantity);
      if (newTotal > BigInt(Number.MAX_SAFE_INTEGER)) throw new BadRequestException('مبلغ این ردیف بیش از حد مجاز است.');
      await tx.sessionAddon.update({ where: { id: addonId }, data: { name, unitPrice, quantity } });
      const addons = await tx.sessionAddon.findMany({ where: { sessionId } });
      const addonsAmount = addons.reduce((sum, row) => sum + row.unitPrice * row.quantity, 0);
      return tx.session.update({ where: { id: sessionId }, data: { addonsAmount }, include: { addons: true } });
    });
  }

  async deleteSessionAddon(sessionId: string, addonId: string) {
    return this.prisma.$transaction(async tx => {
      const session = await tx.session.findUnique({ where: { id: sessionId } });
      if (!session) throw new NotFoundException('جلسه پیدا نشد.');
      if (session.status !== 'ACTIVE') throw new ConflictException('فقط اقلام جلسه فعال قابل حذف هستند.');
      const item = await tx.sessionAddon.findFirst({ where: { id: addonId, sessionId } });
      if (!item) throw new NotFoundException('قلم جانبی پیدا نشد.');
      await tx.sessionAddon.delete({ where: { id: addonId } });
      const addons = await tx.sessionAddon.findMany({ where: { sessionId } });
      const addonsAmount = addons.reduce((sum, row) => sum + row.unitPrice * row.quantity, 0);
      return tx.session.update({ where: { id: sessionId }, data: { addonsAmount }, include: { addons: true } });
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

  async addSessionAddon(sessionId: string, input: { name?: string; unitPrice?: number; quantity?: number }) {
    const name = input.name?.trim();
    const unitPrice = input.unitPrice;
    const quantity = input.quantity ?? 1;
    if (!name) throw new BadRequestException('نام قلم الزامی است.');
    if (!Number.isSafeInteger(unitPrice) || (unitPrice ?? 0) <= 0) {
      throw new BadRequestException('مبلغ هر قلم باید عدد صحیح مثبت باشد.');
    }
    if (!Number.isSafeInteger(quantity) || quantity < 1 || quantity > 1000) {
      throw new BadRequestException('تعداد باید عدد صحیح بین ۱ تا ۱۰۰۰ باشد.');
    }
    const lineTotal = BigInt(unitPrice as number) * BigInt(quantity);
    if (lineTotal > BigInt(Number.MAX_SAFE_INTEGER)) {
      throw new BadRequestException('مبلغ این ردیف بیش از حد مجاز است.');
    }

    return this.prisma.$transaction(async (tx) => {
      const session = await tx.session.findUnique({ where: { id: sessionId } });
      if (!session) throw new NotFoundException('جلسه پیدا نشد.');
      if (session.status !== 'ACTIVE') throw new ConflictException('امکان افزودن قلم به جلسه بسته‌شده وجود ندارد.');
      await tx.sessionAddon.create({
        data: { sessionId, name, unitPrice: unitPrice as number, quantity },
      });
      const updated = await tx.session.update({
        where: { id: sessionId },
        data: { addonsAmount: { increment: Number(lineTotal) } },
        include: { addons: true },
      });
      return updated;
    });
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

      const addons = await tx.sessionAddon.findMany({ where: { sessionId } });
      const addonsAmount = addons.reduce((sum, item) => sum + item.unitPrice * item.quantity, 0);
      const updated = await tx.session.updateMany({
        where: { id: sessionId, status: 'ACTIVE' },
        data: {
          status: 'FINISHED',
          endedAt,
          durationSeconds: quote.durationSeconds,
          usageAmount: quote.usageAmount,
          addonsAmount,
          totalAmount: quote.usageAmount + addonsAmount,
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
        addonsAmount,
        totalAmount: quote.usageAmount + addonsAmount,
      };
    });
  }

  async quoteSession(sessionId: string) {
    const session = await this.prisma.session.findUnique({ where: { id: sessionId } });
    if (!session) throw new NotFoundException('جلسه پیدا نشد.');

    const now = session.endedAt ?? new Date();
    const elapsedMs = Math.max(0, now.getTime() - session.startedAt.getTime());
    const quote = calculateUsageCharge(session.hourlyRateSnapshot, Math.ceil(elapsedMs / 1000));
    const addons = await this.prisma.sessionAddon.findMany({ where: { sessionId } });
    const addonsAmount = addons.reduce((sum, item) => sum + item.unitPrice * item.quantity, 0);
    return {
      sessionId,
      status: session.status,
      hourlyRate: session.hourlyRateSnapshot,
      ...quote,
      addonsAmount,
      totalAmount: quote.usageAmount + addonsAmount,
    };
  }
}
