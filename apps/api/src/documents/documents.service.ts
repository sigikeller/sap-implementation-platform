import { BadRequestException, ConflictException, ForbiddenException, Injectable, NotFoundException } from '@nestjs/common';
import type { PoolClient } from 'pg';
import { AccessService } from '../access/access.service';
import { COMMENT_ENTITIES, type CommentEntityType } from '../comments/comments.schemas';
import { assertRecordEntity, isInternalUser } from '../common/record-entity';
import { uuidv7 } from '../common/uuid';
import { DbService, RequestContext } from '../db/db.service';
import type { DocumentCreate, DocumentPatch } from './documents.schemas';

export interface DocumentLinkRow {
  id: string;
  document_id: string;
  entity_type: string;
  entity_id: string;
  title: string;
  document_type_id: string | null;
  document_type_key: string | null;
  document_type_label: string | null;
  version: string | null;
  url: string | null;
  link_date: string;
  visibility: 'internal' | 'all_members';
  created_by: string | null;
  archived_at: string | null;
  note: string | null;
}

const LINK_SELECT = `
  SELECT dl.id, dl.document_id, dl.entity_type, dl.entity_id, d.title, d.document_type_id,
         lv.key AS document_type_key, lv.label AS document_type_label,
         dv.version_label AS version, dv.external_url AS url, dl.link_date, d.visibility,
         au.display_name AS created_by, dl.archived_at, dl.note
  FROM document_link dl
  JOIN document d ON d.id = dl.document_id AND d.project_id = dl.project_id
  LEFT JOIN document_version dv ON dv.document_id = d.id AND dv.is_current
  LEFT JOIN lookup_value lv ON lv.id = d.document_type_id
  LEFT JOIN app_user au ON au.id = dl.created_by`;

/**
 * Dokument-Links (Verweise auf SharePoint o. ae., keine eigenen Dateien) an beliebigen Datensaetzen.
 * Lesen: Leserecht auf den Datensatz; externe Benutzer sehen nur visibility = all_members (Regel 7).
 * Schreiben: zusaetzlich documents.write, nicht an archivierten Datensaetzen. Entfernen = archivieren (Regel 13).
 */
@Injectable()
export class DocumentsService {
  constructor(
    private readonly db: DbService,
    private readonly access: AccessService,
  ) {}

  private async requireWrite(c: PoolClient, ctx: RequestContext, projectId: string, type: CommentEntityType) {
    const perms = await this.access.require(c, ctx, projectId, COMMENT_ENTITIES[type].read);
    if (!perms.has('documents.write')) throw new ForbiddenException('You are not authorized for this action.');
  }

  /** Dokumentart muss ein aktiver Wert der Liste document_type sein. */
  private async assertDocumentType(c: PoolClient, id: string | null | undefined) {
    if (!id) return;
    const res = await c.query("SELECT 1 FROM lookup_value WHERE id = $1 AND list_key = 'document_type' AND is_active", [id]);
    if (res.rowCount === 0) throw new BadRequestException('Invalid document type.');
  }

  private async rowById(c: PoolClient, linkId: string): Promise<DocumentLinkRow> {
    return (await c.query<DocumentLinkRow>(`${LINK_SELECT} WHERE dl.id = $1`, [linkId])).rows[0]!;
  }

  /** Link mit Pruefung von Projekt und Sichtbarkeit laden (fremde oder unsichtbare Links: 404). */
  private async loadLink(c: PoolClient, ctx: RequestContext, projectId: string, linkId: string) {
    const res = await c.query<{ id: string; document_id: string; entity_type: string; entity_id: string; visibility: string; archived_at: string | null }>(
      `SELECT dl.id, dl.document_id, dl.entity_type, dl.entity_id, d.visibility, dl.archived_at
       FROM document_link dl JOIN document d ON d.id = dl.document_id
       WHERE dl.id = $1 AND dl.project_id = $2`,
      [linkId, projectId],
    );
    const link = res.rows[0];
    if (!link || !(link.entity_type in COMMENT_ENTITIES)) throw new NotFoundException('Document link not found.');
    const internal = await isInternalUser(c, ctx.userId);
    if (!internal && link.visibility !== 'all_members') throw new NotFoundException('Document link not found.');
    return { ...link, type: link.entity_type as CommentEntityType, internal };
  }

  /** Alle Links eines Datensatzes (aktive und entfernte), neueste zuerst. */
  list(ctx: RequestContext, projectId: string, type: CommentEntityType, entityId: string): Promise<DocumentLinkRow[]> {
    return this.db.withTenant(ctx, async (c) => {
      await this.access.require(c, ctx, projectId, COMMENT_ENTITIES[type].read);
      await assertRecordEntity(c, projectId, type, entityId, false);
      const internal = await isInternalUser(c, ctx.userId);
      const res = await c.query<DocumentLinkRow>(
        `${LINK_SELECT}
         WHERE dl.project_id = $1 AND dl.entity_type = $2 AND dl.entity_id = $3 AND ($4 OR d.visibility = 'all_members')
         ORDER BY dl.archived_at NULLS FIRST, dl.link_date DESC, dl.id`,
        [projectId, type, entityId, internal],
      );
      return res.rows;
    });
  }

  /** Anzahl aktiver, sichtbarer Links je Datensatz einer Art (Spalte in den Listen). */
  counts(ctx: RequestContext, projectId: string, type: CommentEntityType): Promise<Record<string, number>> {
    return this.db.withTenant(ctx, async (c) => {
      await this.access.require(c, ctx, projectId, COMMENT_ENTITIES[type].read);
      const internal = await isInternalUser(c, ctx.userId);
      const res = await c.query<{ entity_id: string; n: number }>(
        `SELECT dl.entity_id, count(*)::int AS n
         FROM document_link dl JOIN document d ON d.id = dl.document_id
         WHERE dl.project_id = $1 AND dl.entity_type = $2 AND dl.archived_at IS NULL AND ($3 OR d.visibility = 'all_members')
         GROUP BY dl.entity_id`,
        [projectId, type, internal],
      );
      return Object.fromEntries(res.rows.map((r) => [r.entity_id, r.n]));
    });
  }

  /** Legt Dokument, erste Version (Verweis) und Verknuepfung in einer Transaktion an; link_date setzt die Datenbank. */
  create(ctx: RequestContext, projectId: string, input: DocumentCreate): Promise<DocumentLinkRow> {
    return this.db.withTenant(ctx, async (c) => {
      await this.requireWrite(c, ctx, projectId, input.entity_type);
      await assertRecordEntity(c, projectId, input.entity_type, input.entity_id, true);
      await this.assertDocumentType(c, input.document_type_id);
      // Externe sehen nur freigegebene Dokumente, also koennen sie auch nur solche anlegen.
      const visibility = (await isInternalUser(c, ctx.userId)) ? input.visibility : 'all_members';
      const documentId = uuidv7();
      const linkId = uuidv7();
      await c.query(
        `INSERT INTO document (id, tenant_id, project_id, title, document_type_id, visibility, created_by)
         VALUES ($1, $2, $3, $4, $5, $6, $7)`,
        [documentId, ctx.tenantId, projectId, input.title, input.document_type_id ?? null, visibility, ctx.userId],
      );
      await c.query(
        `INSERT INTO document_version (id, tenant_id, document_id, created_by, version_no, storage_provider, external_url, version_label)
         VALUES ($1, $2, $3, $4, 1, 'url', $5, $6)`,
        [uuidv7(), ctx.tenantId, documentId, ctx.userId, input.url, input.version ?? null],
      );
      await c.query(
        `INSERT INTO document_link (id, tenant_id, project_id, document_id, entity_type, entity_id, created_by, note)
         VALUES ($1, $2, $3, $4, $5, $6, $7, $8)`,
        [linkId, ctx.tenantId, projectId, documentId, input.entity_type, input.entity_id, ctx.userId, input.note ?? null],
      );
      return this.rowById(c, linkId);
    });
  }

  /**
   * Aendert Titel, Dokumentart, Sichtbarkeit sowie Adresse oder Version.
   * Neue Adresse oder Version = neue Dokumentversion (die bisherige bleibt als Historie) und neues link_date.
   */
  update(ctx: RequestContext, projectId: string, linkId: string, patch: DocumentPatch): Promise<DocumentLinkRow> {
    return this.db.withTenant(ctx, async (c) => {
      const link = await this.loadLink(c, ctx, projectId, linkId);
      await this.requireWrite(c, ctx, projectId, link.type);
      if (link.archived_at) throw new BadRequestException('The document link has been removed.');
      await assertRecordEntity(c, projectId, link.type, link.entity_id, true);
      if (patch.document_type_id !== undefined) await this.assertDocumentType(c, patch.document_type_id);

      const sets: string[] = [];
      const values: unknown[] = [];
      const add = (col: string, v: unknown) => {
        values.push(v);
        sets.push(`${col} = $${values.length + 1}`);
      };
      if (patch.title !== undefined) add('title', patch.title);
      if (patch.document_type_id !== undefined) add('document_type_id', patch.document_type_id);
      // Externe duerfen Dokumente nicht auf intern stellen (sie saehen sie danach nicht mehr)
      if (patch.visibility !== undefined) add('visibility', link.internal ? patch.visibility : 'all_members');
      if (sets.length) await c.query(`UPDATE document SET ${sets.join(', ')} WHERE id = $1`, [link.document_id, ...values]);
      // Notiz gehoert zum Link (nicht zum Dokument)
      if (patch.note !== undefined) await c.query('UPDATE document_link SET note = $2 WHERE id = $1', [linkId, patch.note]);

      if (patch.url !== undefined || patch.version !== undefined) {
        const cur = (
          await c.query<{ external_url: string | null; version_label: string | null; version_no: number }>(
            'SELECT external_url, version_label, version_no FROM document_version WHERE document_id = $1 AND is_current',
            [link.document_id],
          )
        ).rows[0];
        const url = patch.url ?? cur?.external_url ?? null;
        const version = patch.version !== undefined ? patch.version : (cur?.version_label ?? null);
        if (!url) throw new BadRequestException('Please enter an address (URL).');
        if (url !== cur?.external_url || version !== cur?.version_label) {
          const next = ((await c.query<{ n: number }>('SELECT coalesce(max(version_no), 0) + 1 AS n FROM document_version WHERE document_id = $1', [link.document_id])).rows[0]!).n;
          await c.query('UPDATE document_version SET is_current = false WHERE document_id = $1 AND is_current', [link.document_id]);
          await c.query(
            `INSERT INTO document_version (id, tenant_id, document_id, created_by, version_no, storage_provider, external_url, version_label)
             VALUES ($1, $2, $3, $4, $5, 'url', $6, $7)`,
            [uuidv7(), ctx.tenantId, link.document_id, ctx.userId, next, url, version],
          );
          await c.query('UPDATE document_link SET link_date = now() WHERE id = $1', [linkId]);
        }
      }
      return this.rowById(c, linkId);
    });
  }

  /** Entfernen = archivieren (Papierkorb); Wiederherstellen nur, wenn das Dokument nicht erneut verknuepft ist. */
  archive(ctx: RequestContext, projectId: string, linkId: string, action: 'archive' | 'restore'): Promise<DocumentLinkRow> {
    return this.db.withTenant(ctx, async (c) => {
      const link = await this.loadLink(c, ctx, projectId, linkId);
      await this.requireWrite(c, ctx, projectId, link.type);
      // Entfernen und Wiederherstellen ist eine Papierkorb-Aktion (archive.manage)
      await this.access.require(c, ctx, projectId, 'archive.manage');
      await assertRecordEntity(c, projectId, link.type, link.entity_id, true);
      try {
        if (action === 'archive') {
          await c.query('UPDATE document_link SET archived_at = now(), archived_by = $2 WHERE id = $1 AND archived_at IS NULL', [linkId, ctx.userId]);
        } else {
          await c.query('UPDATE document_link SET archived_at = NULL, archived_by = NULL WHERE id = $1 AND archived_at IS NOT NULL', [linkId]);
        }
      } catch (e) {
        if ((e as { code?: string }).code === '23505') throw new ConflictException('The document is already linked to this record.');
        throw e;
      }
      return this.rowById(c, linkId);
    });
  }
}
