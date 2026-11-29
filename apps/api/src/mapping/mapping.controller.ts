import { BadRequestException, Body, Controller, Delete, Get, Param, Patch, Post, Query } from '@nestjs/common';
import type { ZodType } from 'zod';
import { Ctx } from '../auth/ctx.decorator';
import { isUuid } from '../common/uuid';
import type { RequestContext } from '../db/db.service';
import { lineCreateSchema, lineImportSchema, linePatchSchema, sheetCreateSchema, sheetPatchSchema } from './mapping.schemas';
import { MappingService } from './mapping.service';

function parse<T>(schema: ZodType<T, any, any>, body: unknown): T {
  const parsed = schema.safeParse(body);
  if (!parsed.success) {
    throw new BadRequestException(parsed.error.issues.map((i) => `${i.path.join('.') || 'Eingabe'}: ${i.message}`));
  }
  return parsed.data;
}

function uuidParam(value: string, name: string): string {
  if (!isUuid(value)) throw new BadRequestException(`${name} ist keine gueltige ID.`);
  return value;
}

/** Data Mapping: Rechte mapping.read / mapping.write werden im Service je Projekt geprueft. */
@Controller('projects/:projectId/mapping')
export class MappingController {
  constructor(private readonly mapping: MappingService) {}

  @Get('lookups')
  lookups(@Ctx() ctx: RequestContext, @Param('projectId') projectId: string) {
    return this.mapping.lookups(ctx, uuidParam(projectId, 'projectId'));
  }

  @Get('sheets')
  sheets(@Ctx() ctx: RequestContext, @Param('projectId') projectId: string, @Query('archived') archived?: string) {
    return this.mapping.listSheets(ctx, uuidParam(projectId, 'projectId'), archived === 'true');
  }

  @Post('sheets')
  createSheet(@Ctx() ctx: RequestContext, @Param('projectId') projectId: string, @Body() body: unknown) {
    return this.mapping.createSheet(ctx, uuidParam(projectId, 'projectId'), parse(sheetCreateSchema, body));
  }

  @Patch('sheets/:sheetId')
  updateSheet(@Ctx() ctx: RequestContext, @Param('projectId') projectId: string, @Param('sheetId') sheetId: string, @Body() body: unknown) {
    return this.mapping.updateSheet(ctx, uuidParam(projectId, 'projectId'), uuidParam(sheetId, 'sheetId'), parse(sheetPatchSchema, body));
  }

  @Get('sheets/:sheetId/lines')
  lines(@Ctx() ctx: RequestContext, @Param('projectId') projectId: string, @Param('sheetId') sheetId: string, @Query('archived') archived?: string) {
    return this.mapping.listLines(ctx, uuidParam(projectId, 'projectId'), uuidParam(sheetId, 'sheetId'), archived === 'true');
  }

  @Post('sheets/:sheetId/lines')
  createLine(@Ctx() ctx: RequestContext, @Param('projectId') projectId: string, @Param('sheetId') sheetId: string, @Body() body: unknown) {
    return this.mapping.createLine(ctx, uuidParam(projectId, 'projectId'), uuidParam(sheetId, 'sheetId'), parse(lineCreateSchema, body));
  }

  /** Massenimport (Pruefen mit dry_run, dann Importieren). */
  @Post('sheets/:sheetId/lines/import')
  importLines(@Ctx() ctx: RequestContext, @Param('projectId') projectId: string, @Param('sheetId') sheetId: string, @Body() body: unknown) {
    return this.mapping.importLines(ctx, uuidParam(projectId, 'projectId'), uuidParam(sheetId, 'sheetId'), parse(lineImportSchema, body));
  }

  @Patch('lines/:lineId')
  updateLine(@Ctx() ctx: RequestContext, @Param('projectId') projectId: string, @Param('lineId') lineId: string, @Body() body: unknown) {
    return this.mapping.updateLine(ctx, uuidParam(projectId, 'projectId'), uuidParam(lineId, 'lineId'), parse(linePatchSchema, body));
  }

  @Post('trash/:kind/:id/:action')
  setArchived(@Ctx() ctx: RequestContext, @Param('projectId') projectId: string, @Param('kind') kind: string, @Param('id') id: string, @Param('action') action: string) {
    return this.mapping.setArchived(ctx, uuidParam(projectId, 'projectId'), kind, uuidParam(id, 'id'), action);
  }

  @Delete('sheets/:id')
  removeSheet(@Ctx() ctx: RequestContext, @Param('projectId') projectId: string, @Param('id') id: string) {
    return this.mapping.remove(ctx, uuidParam(projectId, 'projectId'), 'sheets', uuidParam(id, 'id'));
  }

  @Delete('lines/:id')
  removeLine(@Ctx() ctx: RequestContext, @Param('projectId') projectId: string, @Param('id') id: string) {
    return this.mapping.remove(ctx, uuidParam(projectId, 'projectId'), 'lines', uuidParam(id, 'id'));
  }
}
