import { ForbiddenException, Injectable, NotFoundException } from '@nestjs/common';
import type { PoolClient } from 'pg';
import type { RequestContext } from '../db/db.service';
import type { Permission } from './permissions';

/**
 * Zentrale Rechtepruefung. Die Entscheidung trifft allein die Datenbankfunktion
 * effective_project_permissions() (Mitgliedschaft, Zeitraum, externe Rollen, Administrator).
 * Immer im selben Mandanten-Kontext (Transaktion von DbService.withTenant) aufrufen.
 */
@Injectable()
export class AccessService {
  async permissions(c: PoolClient, ctx: RequestContext, projectId: string): Promise<Set<string>> {
    const res = await c.query<{ key: string }>(
      'SELECT k.key FROM effective_project_permissions($1, $2) AS k(key)',
      [projectId, ctx.userId],
    );
    return new Set(res.rows.map((r) => r.key));
  }

  /**
   * Ohne jedes Recht ist das Projekt unsichtbar (404, verraet nicht, dass es existiert);
   * mit Zugriff, aber ohne das benoetigte Recht gibt es 403.
   */
  async require(c: PoolClient, ctx: RequestContext, projectId: string, permission: Permission): Promise<Set<string>> {
    const perms = await this.permissions(c, ctx, projectId);
    if (perms.size === 0) throw new NotFoundException('Projekt nicht gefunden.');
    if (!perms.has(permission)) throw new ForbiddenException('Keine Berechtigung für diese Aktion.');
    return perms;
  }
}
