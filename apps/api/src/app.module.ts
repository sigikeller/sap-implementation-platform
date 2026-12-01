import { Module } from '@nestjs/common';
import { APP_GUARD } from '@nestjs/core';
import { AdminModule } from './admin/admin.module';
import { AuthGuard } from './auth/auth.guard';
import { DevModule } from './dev/dev.module';
import { LayoutsModule } from './layouts/layouts.module';
import { MappingModule } from './mapping/mapping.module';
import { MembersModule } from './members/members.module';
import { CommentsModule } from './comments/comments.module';
import { FlowsModule } from './flows/flows.module';
import { DocumentsModule } from './documents/documents.module';
import { LookupsModule } from './lookups/lookups.module';
import { DbModule } from './db/db.module';
import { HealthController } from './health/health.controller';
import { ProjectsModule } from './projects/projects.module';
import { SettingsModule } from './settings/settings.module';
import { StructureModule } from './structure/structure.module';

@Module({
  imports: [AdminModule, CommentsModule, DbModule, DevModule, DocumentsModule, FlowsModule, LayoutsModule, LookupsModule, MappingModule, MembersModule, ProjectsModule, SettingsModule, StructureModule],
  controllers: [HealthController],
  providers: [{ provide: APP_GUARD, useClass: AuthGuard }],
})
export class AppModule {}
