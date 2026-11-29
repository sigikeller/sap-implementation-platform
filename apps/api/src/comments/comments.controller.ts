import { BadRequestException, Body, Controller, Get, Param, Post, Query } from '@nestjs/common';
import type { ZodType } from 'zod';
import { Ctx } from '../auth/ctx.decorator';
import { isUuid } from '../common/uuid';
import type { RequestContext } from '../db/db.service';
import { commentCountsSchema, commentCreateSchema, commentListSchema } from './comments.schemas';
import { CommentsService } from './comments.service';

function parse<T>(schema: ZodType<T, any, any>, value: unknown): T {
  const parsed = schema.safeParse(value);
  if (!parsed.success) throw new BadRequestException(parsed.error.issues.map((i) => `${i.path.join('.') || 'Eingabe'}: ${i.message}`));
  return parsed.data;
}

function projectParam(value: string): string {
  if (!isUuid(value)) throw new BadRequestException('projectId ist keine gueltige ID.');
  return value;
}

@Controller('projects/:projectId/comments')
export class CommentsController {
  constructor(private readonly comments: CommentsService) {}

  /** GET ...?entity_type=wave&entity_id=<uuid> */
  @Get()
  list(@Ctx() ctx: RequestContext, @Param('projectId') projectId: string, @Query() query: unknown) {
    const q = parse(commentListSchema, query);
    return this.comments.list(ctx, projectParam(projectId), q.entity_type, q.entity_id);
  }

  /** GET .../counts?entity_type=wave -> { <entity_id>: Anzahl } */
  @Get('counts')
  counts(@Ctx() ctx: RequestContext, @Param('projectId') projectId: string, @Query() query: unknown) {
    return this.comments.counts(ctx, projectParam(projectId), parse(commentCountsSchema, query).entity_type);
  }

  /** GET .../log?entity_type=wave -> { <entity_id>: Log-Text } (fuer den Export) */
  @Get('log')
  logs(@Ctx() ctx: RequestContext, @Param('projectId') projectId: string, @Query() query: unknown) {
    return this.comments.logs(ctx, projectParam(projectId), parse(commentCountsSchema, query).entity_type);
  }

  @Post()
  create(@Ctx() ctx: RequestContext, @Param('projectId') projectId: string, @Body() body: unknown) {
    return this.comments.create(ctx, projectParam(projectId), parse(commentCreateSchema, body));
  }
}
