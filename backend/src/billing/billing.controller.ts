import { Body, Controller, Delete, Get, Param, Patch, Post, Query } from '@nestjs/common';
import { BillingService } from './billing.service';

@Controller()
export class BillingController {
  constructor(private readonly billing: BillingService) {}

  @Get('devices')
  listDevices() {
    return this.billing.listDevices();
  }

  @Post('devices')
  createDevice(@Body() body: { name?: string; type?: string; hourlyRate?: number } = {}) {
    return this.billing.createDevice(body);
  }

  @Patch('devices/:deviceId')
  updateDevice(@Param('deviceId') deviceId: string, @Body() body: { name?: string; type?: string; hourlyRate?: number; status?: 'AVAILABLE' | 'DISABLED' } = {}) {
    return this.billing.updateDevice(deviceId, body);
  }

  @Get('sessions')
  listSessions(@Query('search') search?: string) {
    return this.billing.listSessions(search);
  }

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
    @Body() body: { name?: string; unitPrice?: number; quantity?: number } = {},
  ) {
    return this.billing.addSessionAddon(sessionId, body);
  }

  @Post('sessions/:sessionId/finish')
  finishSession(@Param('sessionId') sessionId: string) {
    return this.billing.finishSession(sessionId);
  }

  @Get('sessions/:sessionId/quote')
  quoteSession(@Param('sessionId') sessionId: string) {
    return this.billing.quoteSession(sessionId);
  }
}
