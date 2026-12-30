import { BadRequestException, ConflictException, Injectable, NotFoundException } from '@nestjs/common';
import { Prisma } from '@prisma/client';
import { PrismaService } from '../prisma/prisma.service';
import { calculateUsageCharge } from './pricing';
import { randomUUID } from 'crypto';

@Injectable()
export class BillingService {
  constructor(private readonly prisma: PrismaService) {}

  async createDevice(input: { name?: string; type?: string; categoryId?: string; hourlyRate?: number }) {
    const name = input.name?.trim();
    const type = input.type?.trim();
    const hourlyRate = input.hourlyRate;

    if (!name || !type) throw new BadRequestException('نام و نوع دستگاه الزامی است.');
    if (!Number.isSafeInteger(hourlyRate) || (hourlyRate ?? 0) <= 0) {
      throw new BadRequestException('تعرفه ساعتی باید عدد صحیح مثبت باشد.');
    }

    const category = input.categoryId
      ? await this.prisma.deviceCategory.findUnique({ where: { id: input.categoryId } })
      : await this.prisma.deviceCategory.upsert({ where: { name: type }, create: { name: type }, update: {} });
    if (!category || !category.active) throw new BadRequestException('دسته‌بندی دستگاه معتبر یا فعال نیست.');

    try {
      return await this.prisma.device.create({ data: { name, type: category.name, category: { connect: { id: category.id } }, hourlyRate: hourlyRate as number }, include: { category: true } });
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
      include: { category: true, sessions: { where: { status: 'ACTIVE' }, take: 1, include: { addons: true } } },
    });
  }


  async updateDevice(deviceId: string, input: { name?: string; type?: string; categoryId?: string; hourlyRate?: number; status?: 'AVAILABLE' | 'DISABLED' }) {
    const device = await this.prisma.device.findUnique({ where: { id: deviceId } });
    if (!device) throw new NotFoundException('دستگاه پیدا نشد.');
    const data: Prisma.DeviceUpdateInput = {};
    if (input.name !== undefined) { const name = input.name.trim(); if (!name) throw new BadRequestException('نام دستگاه الزامی است.'); data.name = name; }
    if (input.type !== undefined) { const type = input.type.trim(); if (!type) throw new BadRequestException('نوع دستگاه الزامی است.'); data.type = type; }
    if (input.categoryId !== undefined) {
      const category = await this.prisma.deviceCategory.findUnique({ where: { id: input.categoryId } });
      if (!category || !category.active) throw new BadRequestException('دسته‌بندی دستگاه معتبر یا فعال نیست.');
      data.category = { connect: { id: category.id } }; data.type = category.name;
    }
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


  listDeviceCategories() {
    return this.prisma.deviceCategory.findMany({ orderBy: [{ sortOrder: 'asc' }, { name: 'asc' }], include: { _count: { select: { devices: true } } } });
  }

  async createDeviceCategory(input: { name?: string; sortOrder?: number }) {
    const name = input.name?.trim();
    if (!name) throw new BadRequestException('نام دسته‌بندی الزامی است.');
    const sortOrder = input.sortOrder ?? 0;
    if (!Number.isSafeInteger(sortOrder)) throw new BadRequestException('ترتیب باید عدد صحیح باشد.');
    try { return await this.prisma.deviceCategory.create({ data: { name, sortOrder } }); }
    catch (error) { if (error instanceof Prisma.PrismaClientKnownRequestError && error.code === 'P2002') throw new ConflictException('این دسته‌بندی قبلاً ثبت شده است.'); throw error; }
  }

  async updateDeviceCategory(id: string, input: { name?: string; sortOrder?: number; active?: boolean }) {
    const current = await this.prisma.deviceCategory.findUnique({ where: { id } });
    if (!current) throw new NotFoundException('دسته‌بندی پیدا نشد.');
    const data: Prisma.DeviceCategoryUpdateInput = {};
    if (input.name !== undefined) { const name = input.name.trim(); if (!name) throw new BadRequestException('نام دسته‌بندی الزامی است.'); data.name = name; }
    if (input.sortOrder !== undefined) { if (!Number.isSafeInteger(input.sortOrder)) throw new BadRequestException('ترتیب باید عدد صحیح باشد.'); data.sortOrder = input.sortOrder; }
    if (input.active !== undefined) data.active = input.active;
    try {
      const updated = await this.prisma.deviceCategory.update({ where: { id }, data });
      if (input.name !== undefined) await this.prisma.device.updateMany({ where: { categoryId: id }, data: { type: updated.name } });
      return updated;
    } catch (error) { if (error instanceof Prisma.PrismaClientKnownRequestError && error.code === 'P2002') throw new ConflictException('این نام دسته‌بندی قبلاً استفاده شده است.'); throw error; }
  }

  listAddonCategories() {
    return this.prisma.addonCategory.findMany({ where: { active: true }, orderBy: [{ sortOrder: 'asc' }, { name: 'asc' }] });
  }

  async createAddonCategory(input: { name?: string; sortOrder?: number }) {
    const name = input.name?.trim();
    const sortOrder = input.sortOrder ?? 0;
    if (!name) throw new BadRequestException('نام دسته الزامی است.');
    if (!Number.isSafeInteger(sortOrder)) throw new BadRequestException('ترتیب باید عدد صحیح باشد.');
    try { return await this.prisma.addonCategory.create({ data: { name, sortOrder } }); }
    catch (error) { if (error instanceof Prisma.PrismaClientKnownRequestError && error.code === 'P2002') throw new ConflictException('این دسته قبلاً ثبت شده است.'); throw error; }
  }

  listAddons(includeInactive = true) {
    return this.prisma.addon.findMany({ where: includeInactive ? {} : { active: true }, orderBy: [{ category: 'asc' }, { sortOrder: 'asc' }, { name: 'asc' }] });
  }

  async createAddon(input: { name?: string; price?: number; category?: string; sortOrder?: number; stock?: number }) {
    const name = input.name?.trim(); const category = input.category?.trim() || 'سایر';
    if (!name) throw new BadRequestException('نام آیتم الزامی است.');
    if (!Number.isSafeInteger(input.price) || (input.price ?? 0) <= 0) throw new BadRequestException('قیمت باید عدد صحیح مثبت باشد.');
    const sortOrder = input.sortOrder ?? 0;
    const stock = input.stock ?? 0;
    if (!Number.isSafeInteger(sortOrder)) throw new BadRequestException('ترتیب باید عدد صحیح باشد.');
    if (!Number.isSafeInteger(stock) || stock < 0) throw new BadRequestException('موجودی باید عدد صحیح نامنفی باشد.');
    try { return await this.prisma.addon.create({ data: { name, price: input.price as number, category, sortOrder, stock } }); }
    catch (error) { if (error instanceof Prisma.PrismaClientKnownRequestError && error.code === 'P2002') throw new ConflictException('این آیتم قبلاً ثبت شده است.'); throw error; }
  }

  async updateAddon(id: string, input: { name?: string; price?: number; category?: string; sortOrder?: number; active?: boolean; stock?: number }) {
    const current = await this.prisma.addon.findUnique({ where: { id } });
    if (!current) throw new NotFoundException('آیتم پیدا نشد.');
    const data: Prisma.AddonUpdateInput = {};
    if (input.name !== undefined) { const name = input.name.trim(); if (!name) throw new BadRequestException('نام آیتم الزامی است.'); data.name = name; }
    if (input.price !== undefined) { if (!Number.isSafeInteger(input.price) || input.price <= 0) throw new BadRequestException('قیمت باید عدد صحیح مثبت باشد.'); data.price = input.price; }
    if (input.category !== undefined) { const category = input.category.trim(); if (!category) throw new BadRequestException('دسته آیتم الزامی است.'); data.category = category; }
    if (input.sortOrder !== undefined) { if (!Number.isSafeInteger(input.sortOrder)) throw new BadRequestException('ترتیب باید عدد صحیح باشد.'); data.sortOrder = input.sortOrder; }
    if (input.active !== undefined) data.active = input.active;
    if (input.stock !== undefined) { if (!Number.isSafeInteger(input.stock) || input.stock < 0) throw new BadRequestException('موجودی باید عدد صحیح نامنفی باشد.'); data.stock = input.stock; }
    try { return await this.prisma.addon.update({ where: { id }, data }); }
    catch (error) { if (error instanceof Prisma.PrismaClientKnownRequestError && error.code === 'P2002') throw new ConflictException('این نام آیتم قبلاً استفاده شده است.'); throw error; }
  }

  async listSessions(search?: string, page = 1, pageSize = 20) {
    const term = search?.trim();
    const where = term ? { OR: [{ customerName: { contains: term, mode: 'insensitive' as const } }, { device: { is: { name: { contains: term, mode: 'insensitive' as const } } } }] } : {};
    const safePage = Number.isSafeInteger(page) && page > 0 ? page : 1;
    const safeSize = Number.isSafeInteger(pageSize) ? Math.min(100, Math.max(1, pageSize)) : 20;
    const [items, total] = await this.prisma.$transaction([
      this.prisma.session.findMany({ where, orderBy: { startedAt: 'desc' }, skip: (safePage - 1) * safeSize, take: safeSize, include: { device: { select: { id: true, name: true, type: true } }, addons: true } }),
      this.prisma.session.count({ where }),
    ]);
    return { items, total, page: safePage, pageSize: safeSize, totalPages: Math.max(1, Math.ceil(total / safeSize)) };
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
      const delta = quantity - item.quantity;
      if (item.addonId && delta > 0) {
        const deducted = await tx.addon.updateMany({ where: { id: item.addonId, stock: { gte: delta } }, data: { stock: { decrement: delta } } });
        if (deducted.count !== 1) throw new ConflictException('موجودی این آیتم کافی نیست.');
      } else if (item.addonId && delta < 0) {
        await tx.addon.update({ where: { id: item.addonId }, data: { stock: { increment: -delta } } });
      }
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
      if (item.addonId) await tx.addon.update({ where: { id: item.addonId }, data: { stock: { increment: item.quantity } } });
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

  async addSessionAddon(sessionId: string, input: { addonId?: string; name?: string; unitPrice?: number; quantity?: number }) {
    const quantity = input.quantity ?? 1;
    if (!Number.isSafeInteger(quantity) || quantity < 1 || quantity > 1000) throw new BadRequestException('تعداد باید عدد صحیح بین ۱ تا ۱۰۰۰ باشد.');
    const catalogItem = input.addonId ? await this.prisma.addon.findUnique({ where: { id: input.addonId } }) : null;
    if (input.addonId && (!catalogItem || !catalogItem.active)) throw new BadRequestException('آیتم انتخاب‌شده وجود ندارد یا غیرفعال است.');
    const name = catalogItem?.name ?? input.name?.trim();
    const unitPrice = catalogItem?.price ?? input.unitPrice;
    if (!name) throw new BadRequestException('نام قلم الزامی است.');
    if (!Number.isSafeInteger(unitPrice) || (unitPrice ?? 0) <= 0) throw new BadRequestException('مبلغ هر قلم باید عدد صحیح مثبت باشد.');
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
      if (catalogItem) {
        const deducted = await tx.addon.updateMany({ where: { id: catalogItem.id, active: true, stock: { gte: quantity } }, data: { stock: { decrement: quantity } } });
        if (deducted.count !== 1) throw new ConflictException('موجودی این آیتم کافی نیست.');
      }
      await tx.sessionAddon.create({
        data: { sessionId, addonId: catalogItem?.id, name, unitPrice: unitPrice as number, quantity },
      });
      const updated = await tx.session.update({
        where: { id: sessionId },
        data: { addonsAmount: { increment: Number(lineTotal) } },
        include: { addons: true },
      });
      return updated;
    });
  }

  async createStandaloneSale(input: { addonId?: string; quantity?: number }) {
    const quantity = input.quantity ?? 1;
    if (!input.addonId) throw new BadRequestException('انتخاب آیتم الزامی است.');
    if (!Number.isSafeInteger(quantity) || quantity < 1 || quantity > 1000) throw new BadRequestException('تعداد باید بین ۱ تا ۱۰۰۰ باشد.');
    return this.prisma.$transaction(async tx => {
      const item = await tx.addon.findUnique({ where: { id: input.addonId! } });
      if (!item || !item.active) throw new NotFoundException('آیتم فعال پیدا نشد.');
      const total = BigInt(item.price) * BigInt(quantity);
      if (total > BigInt(Number.MAX_SAFE_INTEGER)) throw new BadRequestException('مبلغ فروش بیش از حد مجاز است.');
      const updated = await tx.addon.updateMany({ where: { id: item.id, active: true, stock: { gte: quantity } }, data: { stock: { decrement: quantity } } });
      if (updated.count !== 1) throw new ConflictException('موجودی این آیتم کافی نیست.');
      return tx.sale.create({ data: { invoiceId: randomUUID(), addonId: item.id, itemName: item.name, unitPrice: item.price, quantity, totalAmount: Number(total) } });
    });
  }

  async listDailySales(day?: string) {
    const date = day || new Intl.DateTimeFormat('en-CA', { timeZone: 'Asia/Tehran' }).format(new Date());
    if (!/^\d{4}-\d{2}-\d{2}$/.test(date)) throw new BadRequestException('تاریخ باید به شکل YYYY-MM-DD باشد.');
    const start = new Date(date + 'T00:00:00+03:30');
    const end = new Date(start.getTime() + 86400000);
    const [sales, sessions] = await this.prisma.$transaction([
      this.prisma.sale.findMany({ where: { createdAt: { gte: start, lt: end } }, orderBy: { createdAt: 'desc' } }),
      this.prisma.session.findMany({ where: { status: 'FINISHED', endedAt: { gte: start, lt: end } }, include: { device: { select: { name: true } } }, orderBy: { endedAt: 'desc' } }),
    ]);
    const salesTotal = sales.reduce((sum, sale) => sum + sale.totalAmount, 0);
    const sessionsTotal = sessions.reduce((sum, session) => sum + (session.totalAmount || 0), 0);
    return { date, timezone: 'Asia/Tehran', count: sales.length + sessions.length, totalAmount: salesTotal + sessionsTotal, sales, sessions };
  }

  async finishSession(sessionId: string, discountPercent = 0) {
    if (!Number.isSafeInteger(discountPercent) || discountPercent < 0 || discountPercent > 100) throw new BadRequestException('درصد تخفیف باید بین صفر تا ۱۰۰ باشد.');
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
      const discountAmount = Math.round(quote.usageAmount * discountPercent / 100);
      const discountedUsageAmount = quote.usageAmount - discountAmount;
      const updated = await tx.session.updateMany({
        where: { id: sessionId, status: 'ACTIVE' },
        data: {
          status: 'FINISHED',
          endedAt,
          durationSeconds: quote.durationSeconds,
          usageAmount: quote.usageAmount,
          discountPercent,
          addonsAmount,
          totalAmount: discountedUsageAmount + addonsAmount,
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
        discountPercent,
        discountAmount,
        discountedUsageAmount,
        addonsAmount,
        totalAmount: discountedUsageAmount + addonsAmount,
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
    const discountPercent = session.discountPercent || 0;
    const discountAmount = Math.round(quote.usageAmount * discountPercent / 100);
    const discountedUsageAmount = quote.usageAmount - discountAmount;
    return {
      sessionId,
      status: session.status,
      hourlyRate: session.hourlyRateSnapshot,
      ...quote,
      discountPercent,
      discountAmount,
      discountedUsageAmount,
      addonsAmount,
      totalAmount: discountedUsageAmount + addonsAmount,
    };
  }
}
