import { Module } from '@nestjs/common';
import { AccessModule } from '../access/access.module';
import { CommentsController } from './comments.controller';
import { CommentsService } from './comments.service';

@Module({ imports: [AccessModule], controllers: [CommentsController], providers: [CommentsService] })
export class CommentsModule {}
