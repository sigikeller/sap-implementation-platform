import { BadRequestException, Body, Controller, Get, Param, Patch, Post, Query } from '@nestjs/common';
import type { ZodType } from 'zod';
import { Ctx } from '../auth/ctx.decorator';
import { isUuid } from '../common/uuid';
import type { RequestContext } from '../db/db.service';
import { documentCountsSchema, documentCreateSchema, documentListSchema, documentPatchSchema } from './documents.schemas';
import { DocumentsService } from './documents.service';

function parse<T>(schema: ZodType<T, any, any>, value: unknown): T {
  const parsed = schema.safeParse(value);
  if (!parsed.success) throw new BadRequestException(parsed.error.issues.map((i) => `${i.path.join('.') || 'Eingabe'}: ${i.message}`));
  return parsed.data;
}

function uuidParam(value: string, name: string): string {
  if (!isUuid(value)) throw new BadRequestException(`${name} ist keine gueltige ID.`);
  return value;
}

@Controller('projects/:projectId/documents')
export class DocumentsController {
  constructor(private readonly documents: DocumentsService) {}

  /** GET ...?entity_type=wave&entity_id=<uuid> */
  @Get()
  list(@Ctx() ctx: RequestContext, @Param('projectId') projectId: string, @Query() query: unknown) {
    const q = parse(documentListSchema, query);
    return this.documents.list(ctx, uuidParam(projectId, 'projectId'), q.entity_type, q.entity_id);
  }

  /** GET .../counts?entity_type=wave -> { <entity_id>: Anzahl } */
  @Get('counts')
  counts(@Ctx() ctx: RequestContext, @Param('projectId') projectId: string, @Query() query: unknown) {
    return this.documents.counts(ctx, uuidParam(projectId, 'projectId'), parse(documentCountsSchema, query).entity_type);
  }

  @Post()
  create(@Ctx() ctx: RequestContext, @Param('projectId') projectId: string, @Body() body: unknown) {
    return this.documents.create(ctx, uuidParam(projectId, 'projectId'), parse(documentCreateSchema, body));
  }

  @Patch(':linkId')
  update(@Ctx() ctx: RequestContext, @Param('projectId') projectId: string, @Param('linkId') linkId: string, @Body() body: unknown) {
    return this.documents.update(ctx, uuidParam(projectId, 'projectId'), uuidParam(linkId, 'linkId'), parse(documentPatchSchema, body));
  }

  /** POST .../<linkId>/archive bzw. /restore */
  @Post(':linkId/:action')
  archive(@Ctx() ctx: RequestContext, @Param('projectId') projectId: string, @Param('linkId') linkId: string, @Param('action') action: string) {
    if (action !== 'archive' && action !== 'restore') throw new BadRequestException('Unbekannte Aktion.');
    return this.documents.archive(ctx, uuidParam(projectId, 'projectId'), uuidParam(linkId, 'linkId'), action);
  }
}
