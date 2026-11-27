import { Controller, Get } from '@nestjs/common';
import { Public } from '../auth/auth.guard';
import { DbService } from '../db/db.service';

@Controller('health')
export class HealthController {
  constructor(private readonly db: DbService) {}

  @Public()
  @Get()
  async check() {
    await this.db.ping();
    return { status: 'ok' };
  }
}
