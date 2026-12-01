import { BadRequestException, NotFoundException } from '@nestjs/common';
import type { PoolClient } from 'pg';
import { COMMENT_ENTITIES, type CommentEntityType } from '../comments/comments.schemas';

/** Intern = Benutzer der eigenen Organisation (owner) und kein Gast; nur interne sehen Eintraege mit visibility = 'internal' (Regel 7). */
export async function isInternalUser(c: PoolClient, userId: string): Promise<boolean> {
  const res = await c.query<{ internal: boolean }>(
    `SELECT (o.org_type = 'owner' AND NOT au.is_guest) AS internal
     FROM app_user au JOIN organisation o ON o.id = au.organisation_id WHERE au.id = $1`,
    [userId],
  );
  return res.rows[0]?.internal ?? false;
}

/**
 * Ein polymorph referenzierter Datensatz (entity_type + entity_id, Regel 6) muss zum Projekt gehoeren; optional nicht archiviert.
 * Tabelle und Spalten stammen nur aus der festen Liste COMMENT_ENTITIES, nie aus der Anfrage.
 */
export async function assertRecordEntity(c: PoolClient, projectId: string, type: CommentEntityType, id: string, mustBeActive: boolean) {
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
