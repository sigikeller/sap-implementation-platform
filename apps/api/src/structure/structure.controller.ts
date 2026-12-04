import { BadRequestException, Body, Controller, Delete, Get, Param, Patch, Post, Put, Query } from '@nestjs/common';
import type { ZodType } from 'zod';
import { Ctx } from '../auth/ctx.decorator';
import { isUuid } from '../common/uuid';
import type { RequestContext } from '../db/db.service';
import {
  objectRoleSchema,
  deliverablePatchSchema,
  deliverableSchema,
  loadCyclePatchSchema,
  loadCycleSchema,
  processPatchSchema,
  processSchema,
  workstreamMemberSchema,
  workstreamPatchSchema,
  workstreamSchema,
  objectPatchSchema,
  objectSchema,
  scopeCreateSchema,
  scopeGenerateSchema,
  scopePatchSchema,
  sitePatchSchema,
  siteSchema,
  systemDetailPatchSchema,
  systemDetailSchema,
  systemPatchSchema,
  systemSchema,
  wavePatchSchema,
  waveSchema,
} from './structure.schemas';
import { StructureImportService } from './structure-import.service';
import { importBodySchema } from './structure-import.rules';
import { StructureService } from './structure.service';

function parse<T>(schema: ZodType<T, any, any>, body: unknown): T {
  const parsed = schema.safeParse(body);
  if (!parsed.success) {
    throw new BadRequestException(parsed.error.issues.map((i) => `${i.path.join('.') || 'input'}: ${i.message}`));
  }
  return parsed.data;
}

function uuidParam(value: string, name: string): string {
  if (!isUuid(value)) throw new BadRequestException(`${name} is not a valid ID.`);
  return value;
}

@Controller('projects/:projectId')
export class StructureController {
  constructor(
    private readonly structure: StructureService,
    private readonly importer: StructureImportService,
  ) {}

  @Get('waves')
  listWaves(@Ctx() ctx: RequestContext, @Param('projectId') projectId: string, @Query('archived') archived?: string) {
    return this.structure.listWaves(ctx, uuidParam(projectId, 'projectId'), archived === 'true');
  }

  @Post('waves')
  createWave(@Ctx() ctx: RequestContext, @Param('projectId') projectId: string, @Body() body: unknown) {
    return this.structure.createWave(ctx, uuidParam(projectId, 'projectId'), parse(waveSchema, body));
  }

  @Get('objects')
  listObjects(@Ctx() ctx: RequestContext, @Param('projectId') projectId: string, @Query('archived') archived?: string) {
    return this.structure.listObjects(ctx, uuidParam(projectId, 'projectId'), archived === 'true');
  }

  @Post('objects')
  createObject(@Ctx() ctx: RequestContext, @Param('projectId') projectId: string, @Body() body: unknown) {
    return this.structure.createObject(ctx, uuidParam(projectId, 'projectId'), parse(objectSchema, body));
  }

  @Get('sites')
  listSites(@Ctx() ctx: RequestContext, @Param('projectId') projectId: string, @Query('archived') archived?: string) {
    return this.structure.listSites(ctx, uuidParam(projectId, 'projectId'), archived === 'true');
  }

  @Post('sites')
  createSite(@Ctx() ctx: RequestContext, @Param('projectId') projectId: string, @Body() body: unknown) {
    return this.structure.createSite(ctx, uuidParam(projectId, 'projectId'), parse(siteSchema, body));
  }

  @Get('systems')
  listSystems(@Ctx() ctx: RequestContext, @Param('projectId') projectId: string, @Query('archived') archived?: string) {
    return this.structure.listSystems(ctx, uuidParam(projectId, 'projectId'), archived === 'true');
  }

  @Post('systems')
  createSystem(@Ctx() ctx: RequestContext, @Param('projectId') projectId: string, @Body() body: unknown) {
    return this.structure.createSystem(ctx, uuidParam(projectId, 'projectId'), parse(systemSchema, body));
  }

  @Patch('waves/:id')
  updateWave(
    @Ctx() ctx: RequestContext,
    @Param('projectId') projectId: string,
    @Param('id') id: string,
    @Body() body: unknown,
  ) {
    return this.structure.updateWave(ctx, uuidParam(projectId, 'projectId'), uuidParam(id, 'id'), parse(wavePatchSchema, body));
  }

  @Patch('objects/:id')
  updateObject(
    @Ctx() ctx: RequestContext,
    @Param('projectId') projectId: string,
    @Param('id') id: string,
    @Body() body: unknown,
  ) {
    return this.structure.updateObject(ctx, uuidParam(projectId, 'projectId'), uuidParam(id, 'id'), parse(objectPatchSchema, body));
  }

  @Patch('sites/:id')
  updateSite(
    @Ctx() ctx: RequestContext,
    @Param('projectId') projectId: string,
    @Param('id') id: string,
    @Body() body: unknown,
  ) {
    return this.structure.updateSite(ctx, uuidParam(projectId, 'projectId'), uuidParam(id, 'id'), parse(sitePatchSchema, body));
  }

  @Patch('systems/:id')
  updateSystem(
    @Ctx() ctx: RequestContext,
    @Param('projectId') projectId: string,
    @Param('id') id: string,
    @Body() body: unknown,
  ) {
    return this.structure.updateSystem(ctx, uuidParam(projectId, 'projectId'), uuidParam(id, 'id'), parse(systemPatchSchema, body));
  }

  @Get('scope')
  listScope(@Ctx() ctx: RequestContext, @Param('projectId') projectId: string, @Query('wave_id') waveId?: string, @Query('archived') archived?: string) {
    return this.structure.listScope(ctx, uuidParam(projectId, 'projectId'), waveId ? uuidParam(waveId, 'wave_id') : undefined, archived === 'true');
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

  @Delete('waves/:id')
  removeWaves(@Ctx() ctx: RequestContext, @Param('projectId') projectId: string, @Param('id') id: string) {
    return this.structure.remove(ctx, uuidParam(projectId, 'projectId'), 'waves', uuidParam(id, 'id'));
  }

  @Delete('objects/:id')
  removeObjects(@Ctx() ctx: RequestContext, @Param('projectId') projectId: string, @Param('id') id: string) {
    return this.structure.remove(ctx, uuidParam(projectId, 'projectId'), 'objects', uuidParam(id, 'id'));
  }

  @Delete('sites/:id')
  removeSites(@Ctx() ctx: RequestContext, @Param('projectId') projectId: string, @Param('id') id: string) {
    return this.structure.remove(ctx, uuidParam(projectId, 'projectId'), 'sites', uuidParam(id, 'id'));
  }

  @Delete('systems/:id')
  removeSystems(@Ctx() ctx: RequestContext, @Param('projectId') projectId: string, @Param('id') id: string) {
    return this.structure.remove(ctx, uuidParam(projectId, 'projectId'), 'systems', uuidParam(id, 'id'));
  }

  // ---- System Details (SID + Client unter einem System) ----
  @Get('system-details')
  listSystemDetails(@Ctx() ctx: RequestContext, @Param('projectId') projectId: string, @Query('archived') archived?: string) {
    return this.structure.listSystemDetails(ctx, uuidParam(projectId, 'projectId'), archived === 'true');
  }

  @Post('system-details')
  createSystemDetail(@Ctx() ctx: RequestContext, @Param('projectId') projectId: string, @Body() body: unknown) {
    return this.structure.createSystemDetail(ctx, uuidParam(projectId, 'projectId'), parse(systemDetailSchema, body));
  }

  @Patch('system-details/:id')
  updateSystemDetail(@Ctx() ctx: RequestContext, @Param('projectId') projectId: string, @Param('id') id: string, @Body() body: unknown) {
    return this.structure.updateSystemDetail(ctx, uuidParam(projectId, 'projectId'), uuidParam(id, 'id'), parse(systemDetailPatchSchema, body));
  }

  @Delete('system-details/:id')
  removeSystemDetails(@Ctx() ctx: RequestContext, @Param('projectId') projectId: string, @Param('id') id: string) {
    return this.structure.remove(ctx, uuidParam(projectId, 'projectId'), 'system_details', uuidParam(id, 'id'));
  }

  @Delete('scope/:id')
  removeScope(@Ctx() ctx: RequestContext, @Param('projectId') projectId: string, @Param('id') id: string) {
    return this.structure.remove(ctx, uuidParam(projectId, 'projectId'), 'scope', uuidParam(id, 'id'));
  }
  /** Rollen, die als Spalte in der Objektliste erscheinen */
  @Get('object-roles')
  objectRoles(@Ctx() ctx: RequestContext, @Param('projectId') projectId: string) {
    return this.structure.listObjectRoles(ctx, uuidParam(projectId, 'projectId'));
  }

  /** Personen einer Rolle am Objekt setzen: { user_ids: [...] } */
  @Put('objects/:id/roles/:roleId')
  setObjectRole(@Ctx() ctx: RequestContext, @Param('projectId') projectId: string, @Param('id') id: string, @Param('roleId') roleId: string, @Body() body: unknown) {
    return this.structure.setObjectRole(ctx, uuidParam(projectId, 'projectId'), uuidParam(id, 'id'), uuidParam(roleId, 'roleId'), parse(objectRoleSchema, body).user_ids);
  }

  // ---- Workstreams, Prozesse, Load Cycles ----
  @Get('workstreams')
  listWorkstreams(@Ctx() ctx: RequestContext, @Param('projectId') projectId: string, @Query('archived') archived?: string) {
    return this.structure.listWorkstreams(ctx, uuidParam(projectId, 'projectId'), archived === 'true');
  }

  @Post('workstreams')
  createWorkstream(@Ctx() ctx: RequestContext, @Param('projectId') projectId: string, @Body() body: unknown) {
    return this.structure.createWorkstream(ctx, uuidParam(projectId, 'projectId'), parse(workstreamSchema, body));
  }

  @Patch('workstreams/:id')
  updateWorkstream(@Ctx() ctx: RequestContext, @Param('projectId') projectId: string, @Param('id') id: string, @Body() body: unknown) {
    return this.structure.updateWorkstream(ctx, uuidParam(projectId, 'projectId'), uuidParam(id, 'id'), parse(workstreamPatchSchema, body));
  }

  @Delete('workstreams/:id')
  removeWorkstreams(@Ctx() ctx: RequestContext, @Param('projectId') projectId: string, @Param('id') id: string) {
    return this.structure.remove(ctx, uuidParam(projectId, 'projectId'), 'workstreams', uuidParam(id, 'id'));
  }

  /** Zugeordnete Projektmitglieder (1:n) */
  @Get('workstreams/:id/members')
  workstreamMembers(@Ctx() ctx: RequestContext, @Param('projectId') projectId: string, @Param('id') id: string) {
    return this.structure.listWorkstreamMembers(ctx, uuidParam(projectId, 'projectId'), uuidParam(id, 'id'));
  }

  @Post('workstreams/:id/members')
  addWorkstreamMember(@Ctx() ctx: RequestContext, @Param('projectId') projectId: string, @Param('id') id: string, @Body() body: unknown) {
    return this.structure.addWorkstreamMember(ctx, uuidParam(projectId, 'projectId'), uuidParam(id, 'id'), parse(workstreamMemberSchema, body).project_member_id);
  }

  @Delete('workstream-members/:assignmentId')
  removeWorkstreamMember(@Ctx() ctx: RequestContext, @Param('projectId') projectId: string, @Param('assignmentId') assignmentId: string) {
    return this.structure.removeWorkstreamMember(ctx, uuidParam(projectId, 'projectId'), uuidParam(assignmentId, 'assignmentId'));
  }

  @Get('processes')
  listProcesses(@Ctx() ctx: RequestContext, @Param('projectId') projectId: string, @Query('archived') archived?: string) {
    return this.structure.listProcesses(ctx, uuidParam(projectId, 'projectId'), archived === 'true');
  }

  @Post('processes')
  createProcess(@Ctx() ctx: RequestContext, @Param('projectId') projectId: string, @Body() body: unknown) {
    return this.structure.createProcess(ctx, uuidParam(projectId, 'projectId'), parse(processSchema, body));
  }

  @Patch('processes/:id')
  updateProcess(@Ctx() ctx: RequestContext, @Param('projectId') projectId: string, @Param('id') id: string, @Body() body: unknown) {
    return this.structure.updateProcess(ctx, uuidParam(projectId, 'projectId'), uuidParam(id, 'id'), parse(processPatchSchema, body));
  }

  @Delete('processes/:id')
  removeProcesses(@Ctx() ctx: RequestContext, @Param('projectId') projectId: string, @Param('id') id: string) {
    return this.structure.remove(ctx, uuidParam(projectId, 'projectId'), 'processes', uuidParam(id, 'id'));
  }

  @Get('load-cycles')
  listLoadCycles(@Ctx() ctx: RequestContext, @Param('projectId') projectId: string, @Query('archived') archived?: string) {
    return this.structure.listLoadCycles(ctx, uuidParam(projectId, 'projectId'), archived === 'true');
  }

  @Post('load-cycles')
  createLoadCycle(@Ctx() ctx: RequestContext, @Param('projectId') projectId: string, @Body() body: unknown) {
    return this.structure.createLoadCycle(ctx, uuidParam(projectId, 'projectId'), parse(loadCycleSchema, body));
  }

  @Patch('load-cycles/:id')
  updateLoadCycle(@Ctx() ctx: RequestContext, @Param('projectId') projectId: string, @Param('id') id: string, @Body() body: unknown) {
    return this.structure.updateLoadCycle(ctx, uuidParam(projectId, 'projectId'), uuidParam(id, 'id'), parse(loadCyclePatchSchema, body));
  }

  @Delete('load-cycles/:id')
  removeLoadCycles(@Ctx() ctx: RequestContext, @Param('projectId') projectId: string, @Param('id') id: string) {
    return this.structure.remove(ctx, uuidParam(projectId, 'projectId'), 'load_cycles', uuidParam(id, 'id'));
  }

  // ---- Project Deliverables ----
  @Get('deliverables')
  listDeliverables(@Ctx() ctx: RequestContext, @Param('projectId') projectId: string, @Query('archived') archived?: string) {
    return this.structure.listDeliverables(ctx, uuidParam(projectId, 'projectId'), archived === 'true');
  }

  @Post('deliverables')
  createDeliverable(@Ctx() ctx: RequestContext, @Param('projectId') projectId: string, @Body() body: unknown) {
    return this.structure.createDeliverable(ctx, uuidParam(projectId, 'projectId'), parse(deliverableSchema, body));
  }

  @Patch('deliverables/:id')
  updateDeliverable(@Ctx() ctx: RequestContext, @Param('projectId') projectId: string, @Param('id') id: string, @Body() body: unknown) {
    return this.structure.updateDeliverable(ctx, uuidParam(projectId, 'projectId'), uuidParam(id, 'id'), parse(deliverablePatchSchema, body));
  }

  @Delete('deliverables/:id')
  removeDeliverables(@Ctx() ctx: RequestContext, @Param('projectId') projectId: string, @Param('id') id: string) {
    return this.structure.remove(ctx, uuidParam(projectId, 'projectId'), 'deliverables', uuidParam(id, 'id'));
  }

  /** Massenimport: POST .../import/<waves|objects|sites|systems|scope> mit { rows, dry_run } (Recht <bereich>.write). */
  @Post('import/:kind')
  importRows(@Ctx() ctx: RequestContext, @Param('projectId') projectId: string, @Param('kind') kind: string, @Body() body: unknown) {
    return this.importer.importRows(ctx, uuidParam(projectId, 'projectId'), kind, parse(importBodySchema, body));
  }

  /** Papierkorb: POST .../trash/<bereich>/<id>/archive bzw. /restore */
  @Post('trash/:kind/:id/:action')
  setArchived(
    @Ctx() ctx: RequestContext,
    @Param('projectId') projectId: string,
    @Param('kind') kind: string,
    @Param('id') id: string,
    @Param('action') action: string,
  ) {
    return this.structure.setArchived(ctx, uuidParam(projectId, 'projectId'), kind, uuidParam(id, 'id'), action);
  }
}
