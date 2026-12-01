import { BadRequestException, Body, Controller, Get, Param, Patch, Post } from '@nestjs/common';
import type { ZodType } from 'zod';
import { Ctx } from '../auth/ctx.decorator';
import { isUuid } from '../common/uuid';
import type { RequestContext } from '../db/db.service';
import { lookupCreateSchema, lookupPatchSchema } from './lookups.schemas';
import { LookupsService } from './lookups.service';

function parse<T>(schema: ZodType<T, any, any>, value: unknown): T {
  const parsed = schema.safeParse(value);
  if (!parsed.success) throw new BadRequestException(parsed.error.issues.map((i) => `${i.path.join('.') || 'Eingabe'}: ${i.message}`));
  return parsed.data;
}

@Controller()
export class LookupsController {
  constructor(private readonly lookups: LookupsService) {}

  /** Aktive Werte aller pflegbaren Auswahllisten (fuer Auswahlfelder) */
  @Get('lookups')
  active(@Ctx() ctx: RequestContext) {
    return this.lookups.active(ctx);
  }

  /** Konfigurator: alle Werte, auch inaktive (nur Mandanten-Administratoren) */
  @Get('admin/lookups')
  all(@Ctx() ctx: RequestContext) {
    return this.lookups.listAll(ctx);
  }

  @Post('admin/lookups')
  create(@Ctx() ctx: RequestContext, @Body() body: unknown) {
    return this.lookups.create(ctx, parse(lookupCreateSchema, body));
  }

  @Patch('admin/lookups/:id')
  update(@Ctx() ctx: RequestContext, @Param('id') id: string, @Body() body: unknown) {
    if (!isUuid(id)) throw new BadRequestException('Ungueltige ID.');
    return this.lookups.update(ctx, id, parse(lookupPatchSchema, body));
  }
}
