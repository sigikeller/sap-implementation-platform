import { BadRequestException, Body, Controller, Delete, Get, Param, Patch, Post, Query } from '@nestjs/common';
import { isUuid } from '../common/uuid';
import { Ctx } from '../auth/ctx.decorator';
import type { RequestContext } from '../db/db.service';
import { createProjectSchema, patchProjectSchema, ProjectsService } from './projects.service';

@Controller('projects')
export class ProjectsController {
  constructor(private readonly projects: ProjectsService) {}

  @Get()
  list(@Ctx() ctx: RequestContext, @Query('archived') archived?: string) {
    return this.projects.list(ctx, archived === 'true');
  }

  @Get(':projectId/permissions')
  permissions(@Ctx() ctx: RequestContext, @Param('projectId') projectId: string) {
    if (!isUuid(projectId)) throw new BadRequestException('projectId ist keine gueltige ID.');
    return this.projects.permissions(ctx, projectId);
  }

  @Patch(':projectId')
  update(@Ctx() ctx: RequestContext, @Param('projectId') projectId: string, @Body() body: unknown) {
    if (!isUuid(projectId)) throw new BadRequestException('projectId ist keine gueltige ID.');
    const parsed = patchProjectSchema.safeParse(body);
    if (!parsed.success) {
      throw new BadRequestException(parsed.error.issues.map((i) => `${i.path.join('.') || 'Eingabe'}: ${i.message}`));
    }
    return this.projects.update(ctx, projectId, parsed.data);
  }

  @Post(':projectId/trash/:action')
  setArchived(@Ctx() ctx: RequestContext, @Param('projectId') projectId: string, @Param('action') action: string) {
    if (!isUuid(projectId)) throw new BadRequestException('projectId ist keine gueltige ID.');
    return this.projects.setArchived(ctx, projectId, action);
  }

  @Delete(':projectId')
  remove(@Ctx() ctx: RequestContext, @Param('projectId') projectId: string) {
    if (!isUuid(projectId)) throw new BadRequestException('projectId ist keine gueltige ID.');
    return this.projects.remove(ctx, projectId);
  }

  @Post()
  create(@Ctx() ctx: RequestContext, @Body() body: unknown) {
    const parsed = createProjectSchema.safeParse(body);
    if (!parsed.success) {
      throw new BadRequestException(parsed.error.issues.map((i) => `${i.path.join('.')}: ${i.message}`));
    }
    return this.projects.create(ctx, parsed.data);
  }
}
