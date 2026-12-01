import { Module } from '@nestjs/common';
import { AccessModule } from '../access/access.module';
import { FlowRunsController, FlowTemplatesController, ProjectFlowsController } from './flows.controller';
import { FlowsService } from './flows.service';

@Module({ imports: [AccessModule], controllers: [FlowTemplatesController, ProjectFlowsController, FlowRunsController], providers: [FlowsService] })
export class FlowsModule {}
