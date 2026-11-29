import { BadRequestException, Body, Controller, Delete, Get, Param, Patch, Put, Query } from '@nestjs/common';
import type { ZodType } from 'zod';
import { Ctx } from '../auth/ctx.decorator';
import { isUuid } from '../common/uuid';
import type { RequestContext } from '../db/db.service';
import { gridKeySchema, layoutPatchSchema, layoutSaveSchema } from './layouts.schemas';
import { LayoutsService } from './layouts.service';

function parse<T>(schema: ZodType<T, any, any>, body: unknown): T {
  const parsed = schema.safeParse(body);
  if (!parsed.success) {
    throw new BadRequestException(parsed.error.issues.map((i) => `${i.path.join('.') || 'Eingabe'}: ${i.message}`));
  }
  return parsed.data;
}

function uuidParam(value: string): string {
  if (!isUuid(value)) throw new BadRequestException('Ungueltige ID.');
  return value;
}

/** Persoenliche Listenvarianten des angemeldeten Benutzers (keine Projektrechte noetig: es sind nur eigene Ansichtseinstellungen). */
@Controller('layouts')
export class LayoutsController {
  constructor(private readonly layouts: LayoutsService) {}

  @Get()
  get(@Ctx() ctx: RequestContext, @Query('grid_key') gridKey: string) {
    return this.layouts.get(ctx, parse(gridKeySchema, gridKey));
  }

  @Put()
  save(@Ctx() ctx: RequestContext, @Body() body: unknown) {
    return this.layouts.save(ctx, parse(layoutSaveSchema, body));
  }

  @Patch(':id')
  setDefault(@Ctx() ctx: RequestContext, @Param('id') id: string, @Body() body: unknown) {
    return this.layouts.setDefault(ctx, uuidParam(id), parse(layoutPatchSchema, body).is_default);
  }

  @Delete(':id')
  remove(@Ctx() ctx: RequestContext, @Param('id') id: string) {
    return this.layouts.remove(ctx, uuidParam(id));
  }
}
