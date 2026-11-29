import { BadRequestException, Body, Controller, Delete, Get, Param, Patch, Post } from '@nestjs/common';
import type { ZodType } from 'zod';
import { Ctx } from '../auth/ctx.decorator';
import { isUuid } from '../common/uuid';
import type { RequestContext } from '../db/db.service';
import { memberCreateSchema, memberPatchSchema } from './members.schemas';
import { MembersService } from './members.service';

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

@Controller('projects/:projectId')
export class MembersController {
  constructor(private readonly members: MembersService) {}

  @Get('members')
  list(@Ctx() ctx: RequestContext, @Param('projectId') projectId: string) {
    return this.members.list(ctx, uuidParam(projectId, 'projectId'));
  }

  @Get('member-options')
  options(@Ctx() ctx: RequestContext, @Param('projectId') projectId: string) {
    return this.members.options(ctx, uuidParam(projectId, 'projectId'));
  }

  @Post('members')
  add(@Ctx() ctx: RequestContext, @Param('projectId') projectId: string, @Body() body: unknown) {
    return this.members.add(ctx, uuidParam(projectId, 'projectId'), parse(memberCreateSchema, body));
  }

  @Patch('members/:memberId')
  update(@Ctx() ctx: RequestContext, @Param('projectId') projectId: string, @Param('memberId') memberId: string, @Body() body: unknown) {
    return this.members.update(ctx, uuidParam(projectId, 'projectId'), uuidParam(memberId, 'memberId'), parse(memberPatchSchema, body));
  }

  @Delete('members/:memberId')
  remove(@Ctx() ctx: RequestContext, @Param('projectId') projectId: string, @Param('memberId') memberId: string) {
    return this.members.remove(ctx, uuidParam(projectId, 'projectId'), uuidParam(memberId, 'memberId'));
  }
}
