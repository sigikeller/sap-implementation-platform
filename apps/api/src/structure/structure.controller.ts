import { BadRequestException, Body, Controller, Get, Param, Patch, Post, Query } from '@nestjs/common';
import type { ZodType } from 'zod';
import { Ctx } from '../auth/ctx.decorator';
import { isUuid } from '../common/uuid';
import type { RequestContext } from '../db/db.service';
import {
  objectSchema,
  scopeCreateSchema,
  scopeGenerateSchema,
  scopePatchSchema,
  siteSchema,
  systemSchema,
  waveSchema,
} from './structure.schemas';
import { StructureService } from './structure.service';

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

// TODO Berechtigung: Lese-/Schreibrechte pro Projekt pruefen, sobald die Berechtigungsmatrix umgesetzt ist.
@Controller('projects/:projectId')
export class StructureController {
  constructor(private readonly structure: StructureService) {}

  @Get('waves')
  listWaves(@Ctx() ctx: RequestContext, @Param('projectId') projectId: string) {
    return this.structure.listWaves(ctx, uuidParam(projectId, 'projectId'));
  }

  @Post('waves')
  createWave(@Ctx() ctx: RequestContext, @Param('projectId') projectId: string, @Body() body: unknown) {
    return this.structure.createWave(ctx, uuidParam(projectId, 'projectId'), parse(waveSchema, body));
  }

  @Get('objects')
  listObjects(@Ctx() ctx: RequestContext, @Param('projectId') projectId: string) {
    return this.structure.listObjects(ctx, uuidParam(projectId, 'projectId'));
  }

  @Post('objects')
  createObject(@Ctx() ctx: RequestContext, @Param('projectId') projectId: string, @Body() body: unknown) {
    return this.structure.createObject(ctx, uuidParam(projectId, 'projectId'), parse(objectSchema, body));
  }

  @Get('sites')
  listSites(@Ctx() ctx: RequestContext, @Param('projectId') projectId: string) {
    return this.structure.listSites(ctx, uuidParam(projectId, 'projectId'));
  }

  @Post('sites')
  createSite(@Ctx() ctx: RequestContext, @Param('projectId') projectId: string, @Body() body: unknown) {
    return this.structure.createSite(ctx, uuidParam(projectId, 'projectId'), parse(siteSchema, body));
  }

  @Get('systems')
  listSystems(@Ctx() ctx: RequestContext, @Param('projectId') projectId: string) {
    return this.structure.listSystems(ctx, uuidParam(projectId, 'projectId'));
  }

  @Post('systems')
  createSystem(@Ctx() ctx: RequestContext, @Param('projectId') projectId: string, @Body() body: unknown) {
    return this.structure.createSystem(ctx, uuidParam(projectId, 'projectId'), parse(systemSchema, body));
  }

  @Get('scope')
  listScope(@Ctx() ctx: RequestContext, @Param('projectId') projectId: string, @Query('wave_id') waveId?: string) {
    return this.structure.listScope(ctx, uuidParam(projectId, 'projectId'), waveId ? uuidParam(waveId, 'wave_id') : undefined);
  }

  @Post('scope')
  createScope(@Ctx() ctx: RequestContext, @Param('projectId') projectId: string, @Body() body: unknown) {
    return this.structure.createScope(ctx, uuidParam(projectId, 'projectId'), parse(scopeCreateSchema, body));
  }

  @Post('scope/generate')
  generateScope(@Ctx() ctx: RequestContext, @Param('projectId') projectId: string, @Body() body: unknown) {
    return this.structure.generateScope(ctx, uuidParam(projectId, 'projectId'), parse(scopeGenerateSchema, body));
  }

  @Patch('scope/:scopeId')
  updateScope(
    @Ctx() ctx: RequestContext,
    @Param('projectId') projectId: string,
    @Param('scopeId') scopeId: string,
    @Body() body: unknown,
  ) {
    return this.structure.updateScope(
      ctx,
      uuidParam(projectId, 'projectId'),
      uuidParam(scopeId, 'scopeId'),
      parse(scopePatchSchema, body),
    );
  }
}
