import { BadRequestException, Body, Controller, Delete, Get, Param, Patch, Post } from '@nestjs/common';
import type { ZodType } from 'zod';
import { Ctx } from '../auth/ctx.decorator';
import { isUuid } from '../common/uuid';
import type { RequestContext } from '../db/db.service';
import { orgCreateSchema, orgPatchSchema, roleCreateSchema, rolePatchSchema, userCreateSchema, userPatchSchema } from './admin.schemas';
import { AdminService } from './admin.service';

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

@Controller('admin')
export class AdminController {
  constructor(private readonly admin: AdminService) {}

  @Get('users')
  users(@Ctx() ctx: RequestContext) {
    return this.admin.listUsers(ctx);
  }

  @Post('users')
  createUser(@Ctx() ctx: RequestContext, @Body() body: unknown) {
    return this.admin.createUser(ctx, parse(userCreateSchema, body));
  }

  @Patch('users/:userId')
  updateUser(@Ctx() ctx: RequestContext, @Param('userId') userId: string, @Body() body: unknown) {
    return this.admin.updateUser(ctx, uuidParam(userId), parse(userPatchSchema, body));
  }

  @Get('organisations')
  organisations(@Ctx() ctx: RequestContext) {
    return this.admin.listOrganisations(ctx);
  }

  @Post('organisations')
  createOrganisation(@Ctx() ctx: RequestContext, @Body() body: unknown) {
    return this.admin.createOrganisation(ctx, parse(orgCreateSchema, body));
  }

  @Patch('organisations/:orgId')
  updateOrganisation(@Ctx() ctx: RequestContext, @Param('orgId') orgId: string, @Body() body: unknown) {
    return this.admin.updateOrganisation(ctx, uuidParam(orgId), parse(orgPatchSchema, body));
  }

  @Get('roles')
  roles(@Ctx() ctx: RequestContext) {
    return this.admin.listRoles(ctx);
  }

  @Post('roles')
  createRole(@Ctx() ctx: RequestContext, @Body() body: unknown) {
    return this.admin.createRole(ctx, parse(roleCreateSchema, body));
  }

  @Patch('roles/:roleId')
  updateRole(@Ctx() ctx: RequestContext, @Param('roleId') roleId: string, @Body() body: unknown) {
    return this.admin.updateRole(ctx, uuidParam(roleId), parse(rolePatchSchema, body));
  }

  @Delete('roles/:roleId')
  deleteRole(@Ctx() ctx: RequestContext, @Param('roleId') roleId: string) {
    return this.admin.deleteRole(ctx, uuidParam(roleId));
  }

  @Delete('organisations/:orgId')
  deleteOrganisation(@Ctx() ctx: RequestContext, @Param('orgId') orgId: string) {
    return this.admin.deleteOrganisation(ctx, uuidParam(orgId));
  }
}
