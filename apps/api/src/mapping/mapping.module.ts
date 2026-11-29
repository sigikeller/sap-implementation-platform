import { Module } from '@nestjs/common';
import { AccessModule } from '../access/access.module';
import { MappingController } from './mapping.controller';
import { MappingService } from './mapping.service';

@Module({ imports: [AccessModule], controllers: [MappingController], providers: [MappingService] })
export class MappingModule {}
