import { Module } from '@nestjs/common';
import { AccessModule } from '../access/access.module';
import { SettingsModule } from '../settings/settings.module';
import { StructureController } from './structure.controller';
import { StructureImportService } from './structure-import.service';
import { StructureService } from './structure.service';

@Module({ imports: [AccessModule, SettingsModule], controllers: [StructureController], providers: [StructureService, StructureImportService] })
export class StructureModule {}
