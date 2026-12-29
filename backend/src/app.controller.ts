import { Controller, Get } from '@nestjs/common';

@Controller()
export class AppController {
  @Get('health')
  health() {
    return {
      status: 'ok',
      service: 'archgame-api',
      timestamp: new Date().toISOString(),
    };
  }
}
