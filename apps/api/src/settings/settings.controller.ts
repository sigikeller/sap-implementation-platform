import { BadRequestException, Body, Controller, Get, Put } from '@nestjs/common';
import { Ctx } from '../auth/ctx.decorator';
import type { RequestContext } from '../db/db.service';
import { settingsSchema } from './settings.schemas';
import { SettingsService } from './settings.service';

@Controller()
export class SettingsController {
  constructor(private readonly settings: SettingsService) {}

  /** Angemeldeter Benutzer und ob er Administrator ist (steuert nur die Anzeige; die API prueft selbst). */
  @Get('me')
  me(@Ctx() ctx: RequestContext) {
    return this.settings.me(ctx);
  }

  /** Alle angemeldeten Benutzer lesen die Einstellungen (Logos, Titel, Muster); nur Administratoren aendern sie. */
  @Get('settings')
  get(@Ctx() ctx: RequestContext) {
    return this.settings.get(ctx);
  }

  @Put('settings')
  save(@Ctx() ctx: RequestContext, @Body() body: unknown) {
    const parsed = settingsSchema.safeParse(body);
    if (!parsed.success) {
      throw new BadRequestException(parsed.error.issues.map((i) => `${i.path.join('.') || 'Eingabe'}: ${i.message}`));
    }
    return this.settings.save(ctx, parsed.data);
  }
}
