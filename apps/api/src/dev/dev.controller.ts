import { Controller, Get, NotFoundException } from '@nestjs/common';
import { Ctx } from '../auth/ctx.decorator';
import { loadEnv } from '../config/env';
import { DbService, RequestContext } from '../db/db.service';

/** Nur fuer die lokale Entwicklung: Liste der Benutzer fuer den Benutzerumschalter. In Produktion nicht erreichbar. */
@Controller('dev')
export class DevController {
  constructor(private readonly db: DbService) {}

  @Get('users')
  users(@Ctx() ctx: RequestContext) {
    const env = loadEnv();
    if (env.AUTH_MODE !== 'dev' || env.NODE_ENV === 'production') throw new NotFoundException();
    return this.db.withTenant(ctx, async (c) => {
      const res = await c.query(
        `SELECT au.id, au.display_name, au.email, au.is_tenant_admin AS is_admin, o.name AS organisation
         FROM app_user au JOIN organisation o ON o.id = au.organisation_id
         WHERE au.status = 'active' ORDER BY au.display_name`,
      );
      return res.rows;
    });
  }
}
