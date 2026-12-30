import { Body, Controller, Delete, Get, Param, Patch, Post, Query } from '@nestjs/common';
import { BillingService } from './billing.service';

@Controller()
export class BillingController {
  constructor(private readonly billing: BillingService) {}

  @Get('device-categories')
  listDeviceCategories() { return this.billing.listDeviceCategories(); }

  @Post('device-categories')
  createDeviceCategory(@Body() body: { name?: string; sortOrder?: number } = {}) { return this.billing.createDeviceCategory(body); }

  @Patch('device-categories/:categoryId')
  updateDeviceCategory(@Param('categoryId') categoryId: string, @Body() body: { name?: string; sortOrder?: number; active?: boolean } = {}) { return this.billing.updateDeviceCategory(categoryId, body); }

  @Get('addon-categories')
  listAddonCategories() { return this.billing.listAddonCategories(); }

  @Post('addon-categories')
  createAddonCategory(@Body() body: { name?: string; sortOrder?: number } = {}) { return this.billing.createAddonCategory(body); }

  @Get('addons')
  listAddons(@Query('includeInactive') includeInactive?: string) { return this.billing.listAddons(includeInactive !== 'false'); }

  @Post('addons')
  createAddon(@Body() body: { name?: string; price?: number; category?: string; sortOrder?: number; stock?: number } = {}) { return this.billing.createAddon(body); }

  @Patch('addons/:addonId')
  updateAddon(@Param('addonId') addonId: string, @Body() body: { name?: string; price?: number; category?: string; sortOrder?: number; active?: boolean; stock?: number } = {}) { return this.billing.updateAddon(addonId, body); }

  @Get('devices')
  listDevices() {
    return this.billing.listDevices();
  }

  @Post('devices')
  createDevice(@Body() body: { name?: string; type?: string; categoryId?: string; hourlyRate?: number } = {}) {
    return this.billing.createDevice(body);
  }

  @Patch('devices/:deviceId')
  updateDevice(@Param('deviceId') deviceId: string, @Body() body: { name?: string; type?: string; categoryId?: string; hourlyRate?: number; status?: 'AVAILABLE' | 'DISABLED' } = {}) {
    return this.billing.updateDevice(deviceId, body);
  }

  @Get('sessions')
  listSessions(@Query('search') search?: string, @Query('page') page?: string, @Query('pageSize') pageSize?: string) {
    return this.billing.listSessions(search, Number(page || 1), Number(pageSize || 20));
  }

  @Post('sales')
  createStandaloneSale(@Body() body: { addonId?: string; quantity?: number } = {}) { return this.billing.createStandaloneSale(body); }

  @Get('sales/daily')
  listDailySales(@Query('day') day?: string) { return this.billing.listDailySales(day); }

  @Patch('sessions/:sessionId/addons/:addonId')
  updateSessionAddon(@Param('sessionId') sessionId: string, @Param('addonId') addonId: string, @Body() body: { name?: string; unitPrice?: number; quantity?: number } = {}) {
    return this.billing.updateSessionAddon(sessionId, addonId, body);
  }

  @Delete('sessions/:sessionId/addons/:addonId')
  deleteSessionAddon(@Param('sessionId') sessionId: string, @Param('addonId') addonId: string) {
    return this.billing.deleteSessionAddon(sessionId, addonId);
  }

  @Post('devices/:deviceId/sessions')
  startSession(
    @Param('deviceId') deviceId: string,
    @Body() body: { customerName?: string } = {},
  ) {
    return this.billing.startSession(deviceId, body.customerName);
  }

  @Post('sessions/:sessionId/addons')
  addSessionAddon(
    @Param('sessionId') sessionId: string,
    @Body() body: { addonId?: string; name?: string; unitPrice?: number; quantity?: number } = {},
  ) {
    return this.billing.addSessionAddon(sessionId, body);
  }

  @Post('sessions/:sessionId/finish')
  finishSession(@Param('sessionId') sessionId: string, @Body() body: { discountPercent?: number } = {}) {
    return this.billing.finishSession(sessionId, body.discountPercent ?? 0);
  }

  @Get('sessions/:sessionId/quote')
  quoteSession(@Param('sessionId') sessionId: string) {
    return this.billing.quoteSession(sessionId);
  }
}
