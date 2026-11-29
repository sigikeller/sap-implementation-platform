import { BadRequestException, ForbiddenException, Injectable, NotFoundException } from '@nestjs/common';
import type { PoolClient } from 'pg';
import { AccessService } from '../access/access.service';
import { uuidv7 } from '../common/uuid';
import { DbService, RequestContext } from '../db/db.service';
import { COMMENT_ENTITIES, type CommentCreate, type CommentEntityType } from './comments.schemas';

export interface CommentRow {
  id: string;
  body: string;
  visibility: 'internal' | 'all_members';
  created_at: string;
  author: string;
  mine: boolean;
}

/**
 * Kommentar-Log je Datensatz (nur anhaengen). Lesen: Leserecht auf den Datensatz; externe Benutzer sehen nur
 * Kommentare mit visibility = all_members (Regel 7). Schreiben: zusaetzlich comments.write, nicht an archivierten Datensaetzen.
 */
@Injectable()
export class CommentsService {
  constructor(
    private readonly db: DbService,
    private readonly access: AccessService,
  ) {}

  private async isInternal(c: PoolClient, userId: string): Promise<boolean> {
    const res = await c.query<{ internal: boolean }>(
      `SELECT (o.org_type = 'owner' AND NOT au.is_guest) AS internal
       FROM app_user au JOIN organisation o ON o.id = au.organisation_id WHERE au.id = $1`,
      [userId],
    );
    return res.rows[0]?.internal ?? false;
  }

  /** Der Datensatz muss zum Projekt gehoeren (Projektgrenze); optional nicht archiviert. */
  private async assertEntity(c: PoolClient, projectId: string, type: CommentEntityType, id: string, mustBeActive: boolean) {
    const e = COMMENT_ENTITIES[type];
    const owner = type === 'project' ? 'id' : 'project_id';
    const res = await c.query<{ archived_at?: string | null }>(
      `SELECT ${e.archivable ? 'archived_at' : 'NULL::timestamptz AS archived_at'} FROM ${e.table} WHERE id = $1 AND ${owner} = $2`,
      [id, projectId],
    );
    const row = res.rows[0];
    if (!row) throw new NotFoundException('Datensatz nicht gefunden.');
    if (mustBeActive && row.archived_at) throw new BadRequestException('Der Datensatz ist archiviert.');
  }

  list(ctx: RequestContext, projectId: string, type: CommentEntityType, entityId: string): Promise<CommentRow[]> {
    return this.db.withTenant(ctx, async (c) => {
      await this.access.require(c, ctx, projectId, COMMENT_ENTITIES[type].read);
      await this.assertEntity(c, projectId, type, entityId, false);
      const internal = await this.isInternal(c, ctx.userId);
      const res = await c.query<CommentRow>(
        `SELECT rc.id, rc.body, rc.visibility, rc.created_at, au.display_name AS author, (rc.author_user_id = $4) AS mine
         FROM record_comment rc JOIN app_user au ON au.id = rc.author_user_id
         WHERE rc.project_id = $1 AND rc.entity_type = $2 AND rc.entity_id = $3 AND ($5 OR rc.visibility = 'all_members')
         ORDER BY rc.created_at, rc.id`,
        [projectId, type, entityId, ctx.userId, internal],
      );
      return res.rows;
    });
  }

  /** Anzahl Kommentare je Datensatz einer Art (fuer die Spalte in den Listen). */
  counts(ctx: RequestContext, projectId: string, type: CommentEntityType): Promise<Record<string, number>> {
    return this.db.withTenant(ctx, async (c) => {
      await this.access.require(c, ctx, projectId, COMMENT_ENTITIES[type].read);
      const internal = await this.isInternal(c, ctx.userId);
      const res = await c.query<{ entity_id: string; n: number }>(
        `SELECT entity_id, count(*)::int AS n FROM record_comment
         WHERE project_id = $1 AND entity_type = $2 AND ($3 OR visibility = 'all_members') GROUP BY entity_id`,
        [projectId, type, internal],
      );
      return Object.fromEntries(res.rows.map((r) => [r.entity_id, r.n]));
    });
  }

  /** Kommentar-Log als Text je Datensatz einer Art (fuer den Export der Listen); aus v_comment_summary, also nur sichtbare Kommentare. */
  logs(ctx: RequestContext, projectId: string, type: CommentEntityType): Promise<Record<string, string>> {
    return this.db.withTenant(ctx, async (c) => {
      await this.access.require(c, ctx, projectId, COMMENT_ENTITIES[type].read);
      const res = await c.query<{ entity_id: string; comment_log: string }>(
        'SELECT entity_id, comment_log FROM v_comment_summary WHERE project_id = $1 AND entity_type = $2',
        [projectId, type],
      );
      return Object.fromEntries(res.rows.map((r) => [r.entity_id, r.comment_log]));
    });
  }

  create(ctx: RequestContext, projectId: string, input: CommentCreate): Promise<CommentRow> {
    return this.db.withTenant(ctx, async (c) => {
      const perms = await this.access.require(c, ctx, projectId, COMMENT_ENTITIES[input.entity_type].read);
      if (!perms.has('comments.write')) throw new ForbiddenException('Keine Berechtigung für diese Aktion.');
      await this.assertEntity(c, projectId, input.entity_type, input.entity_id, true);
      const internal = await this.isInternal(c, ctx.userId);
      // Externe sehen nur freigegebene Kommentare, also koennen sie auch nur solche schreiben.
      const visibility = internal ? input.visibility : 'all_members';
      const id = uuidv7();
      await c.query(
        `INSERT INTO record_comment (id, tenant_id, project_id, author_user_id, entity_type, entity_id, body, visibility)
         VALUES ($1, $2, $3, $4, $5, $6, $7, $8)`,
        [id, ctx.tenantId, projectId, ctx.userId, input.entity_type, input.entity_id, input.body, visibility],
      );
      const res = await c.query<CommentRow>(
        `SELECT rc.id, rc.body, rc.visibility, rc.created_at, au.display_name AS author, true AS mine
         FROM record_comment rc JOIN app_user au ON au.id = rc.author_user_id WHERE rc.id = $1`,
        [id],
      );
      return res.rows[0]!;
    });
  }
}
