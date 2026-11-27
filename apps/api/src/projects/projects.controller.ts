import { BadRequestException, Body, Controller, Get, Post } from '@nestjs/common';
import { Ctx } from '../auth/ctx.decorator';
import type { RequestContext } from '../db/db.service';
import { createProjectSchema, ProjectsService } from './projects.service';

@Controller('projects')
export class ProjectsController {
  constructor(private readonly projects: ProjectsService) {}

  @Get()
  list(@Ctx() ctx: RequestContext) {
    return this.projects.list(ctx);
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
