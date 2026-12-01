import { BadRequestException, Body, Controller, Delete, Get, Param, Patch, Post, Put, Query } from '@nestjs/common';
import type { ZodType } from 'zod';
import { Ctx } from '../auth/ctx.decorator';
import { isUuid } from '../common/uuid';
import type { RequestContext } from '../db/db.service';
import { flowImportSchema } from './flows.rules';
import {
  executionSchema,
  flowCreateSchema,
  flowPatchSchema,
  runQuerySchema,
  stepCreateSchema,
  stepPatchSchema,
  summaryQuerySchema,
  taskCreateSchema,
  taskPatchSchema,
} from './flows.schemas';
import { FlowScope, FlowsService } from './flows.service';

function parse<T>(schema: ZodType<T, any, any>, value: unknown): T {
  const parsed = schema.safeParse(value);
  if (!parsed.success) throw new BadRequestException(parsed.error.issues.map((i) => `${i.path.join('.') || 'input'}: ${i.message}`));
  return parsed.data;
}

function uuidParam(value: string, name: string): string {
  if (!isUuid(value)) throw new BadRequestException(`${name} is not a valid ID.`);
  return value;
}

/** Gemeinsame Endpunkte fuer Vorlagen (Konfigurator) und Ablaeufe im Projekt */
abstract class FlowEndpoints {
  constructor(protected readonly flows: FlowsService) {}
  protected abstract scope(projectId?: string): FlowScope;

  @Get(':flowId')
  get(@Ctx() ctx: RequestContext, @Param('flowId') flowId: string, @Param('projectId') projectId?: string) {
    return this.flows.get(ctx, this.scope(projectId), uuidParam(flowId, 'flowId'));
  }

  @Post()
  create(@Ctx() ctx: RequestContext, @Body() body: unknown, @Param('projectId') projectId?: string) {
    return this.flows.create(ctx, this.scope(projectId), parse(flowCreateSchema, body));
  }

  @Patch(':flowId')
  update(@Ctx() ctx: RequestContext, @Param('flowId') flowId: string, @Body() body: unknown, @Param('projectId') projectId?: string) {
    return this.flows.update(ctx, this.scope(projectId), uuidParam(flowId, 'flowId'), parse(flowPatchSchema, body));
  }

  @Delete(':flowId')
  remove(@Ctx() ctx: RequestContext, @Param('flowId') flowId: string, @Param('projectId') projectId?: string) {
    return this.flows.remove(ctx, this.scope(projectId), uuidParam(flowId, 'flowId'));
  }

  @Post(':flowId/steps')
  createStep(@Ctx() ctx: RequestContext, @Param('flowId') flowId: string, @Body() body: unknown, @Param('projectId') projectId?: string) {
    return this.flows.createStep(ctx, this.scope(projectId), uuidParam(flowId, 'flowId'), parse(stepCreateSchema, body));
  }

  @Patch(':flowId/steps/:stepId')
  updateStep(@Ctx() ctx: RequestContext, @Param('flowId') flowId: string, @Param('stepId') stepId: string, @Body() body: unknown, @Param('projectId') projectId?: string) {
    return this.flows.updateStep(ctx, this.scope(projectId), uuidParam(flowId, 'flowId'), uuidParam(stepId, 'stepId'), parse(stepPatchSchema, body));
  }

  @Delete(':flowId/steps/:stepId')
  removeStep(@Ctx() ctx: RequestContext, @Param('flowId') flowId: string, @Param('stepId') stepId: string, @Param('projectId') projectId?: string) {
    return this.flows.removeStep(ctx, this.scope(projectId), uuidParam(flowId, 'flowId'), uuidParam(stepId, 'stepId'));
  }

  @Post(':flowId/tasks')
  createTask(@Ctx() ctx: RequestContext, @Param('flowId') flowId: string, @Body() body: unknown, @Param('projectId') projectId?: string) {
    return this.flows.createTask(ctx, this.scope(projectId), uuidParam(flowId, 'flowId'), parse(taskCreateSchema, body));
  }

  @Patch(':flowId/tasks/:taskId')
  updateTask(@Ctx() ctx: RequestContext, @Param('flowId') flowId: string, @Param('taskId') taskId: string, @Body() body: unknown, @Param('projectId') projectId?: string) {
    return this.flows.updateTask(ctx, this.scope(projectId), uuidParam(flowId, 'flowId'), uuidParam(taskId, 'taskId'), parse(taskPatchSchema, body));
  }

  @Delete(':flowId/tasks/:taskId')
  removeTask(@Ctx() ctx: RequestContext, @Param('flowId') flowId: string, @Param('taskId') taskId: string, @Param('projectId') projectId?: string) {
    return this.flows.removeTask(ctx, this.scope(projectId), uuidParam(flowId, 'flowId'), uuidParam(taskId, 'taskId'));
  }

  /** Import der Tasks (CSV/XLSX/Zwischenablage); dry_run prueft nur */
  @Post(':flowId/import')
  importTasks(@Ctx() ctx: RequestContext, @Param('flowId') flowId: string, @Body() body: unknown, @Param('projectId') projectId?: string) {
    return this.flows.importTasks(ctx, this.scope(projectId), uuidParam(flowId, 'flowId'), parse(flowImportSchema, body));
  }
}

/** Vorlagen des Mandanten (nur Administratoren) */
@Controller('admin/flows')
export class FlowTemplatesController extends FlowEndpoints {
  constructor(flows: FlowsService) {
    super(flows);
  }
  protected scope(): FlowScope {
    return { projectId: null };
  }

  @Get()
  list(@Ctx() ctx: RequestContext) {
    return this.flows.list(ctx, { projectId: null });
  }
}

/** Ablaeufe eines Projekts */
@Controller('projects/:projectId/flows')
export class ProjectFlowsController extends FlowEndpoints {
  constructor(flows: FlowsService) {
    super(flows);
  }
  protected scope(projectId?: string): FlowScope {
    return { projectId: uuidParam(projectId ?? '', 'projectId') };
  }

  @Get()
  list(@Ctx() ctx: RequestContext, @Param('projectId') projectId: string, @Query('archived') archived?: string) {
    return this.flows.list(ctx, this.scope(projectId), archived === 'true');
  }

  /** POST .../<flowId>/archive bzw. /restore */
  @Post(':flowId/:action')
  archive(@Ctx() ctx: RequestContext, @Param('projectId') projectId: string, @Param('flowId') flowId: string, @Param('action') action: string) {
    if (action !== 'archive' && action !== 'restore') throw new BadRequestException('Unknown action.');
    return this.flows.setArchived(ctx, this.scope(projectId).projectId!, uuidParam(flowId, 'flowId'), action);
  }
}

/** Ausfuehrung je Load Cycle und Migrationsobjekt */
@Controller('projects/:projectId/flow-runs')
export class FlowRunsController {
  constructor(private readonly flows: FlowsService) {}

  /** GET ...?load_cycle_id=&migration_object_id= */
  @Get()
  get(@Ctx() ctx: RequestContext, @Param('projectId') projectId: string, @Query() query: unknown) {
    const q = parse(runQuerySchema, query);
    return this.flows.getRun(ctx, uuidParam(projectId, 'projectId'), q.load_cycle_id, q.migration_object_id);
  }

  /** GET .../summary?load_cycle_id= : Status je Objekt */
  @Get('summary')
  summary(@Ctx() ctx: RequestContext, @Param('projectId') projectId: string, @Query() query: unknown) {
    return this.flows.summary(ctx, uuidParam(projectId, 'projectId'), parse(summaryQuerySchema, query).load_cycle_id);
  }

  @Put()
  save(@Ctx() ctx: RequestContext, @Param('projectId') projectId: string, @Body() body: unknown) {
    return this.flows.saveExecution(ctx, uuidParam(projectId, 'projectId'), parse(executionSchema, body));
  }
}
