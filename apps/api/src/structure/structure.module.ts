import { Module } from '@nestjs/common';
import { SettingsModule } from '../settings/settings.module';
import { StructureController } from './structure.controller';
import { StructureService } from './structure.service';

@Module({ imports: [SettingsModule], controllers: [StructureController], providers: [StructureService] })
export class StructureModule {}
