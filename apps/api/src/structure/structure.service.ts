import { BadRequestException, ConflictException, HttpException, Injectable, NotFoundException } from '@nestjs/common';
import type { PoolClient } from 'pg';
import { uuidv7 } from '../common/uuid';
import { AccessService } from '../access/access.service';
import type { Permission } from '../access/permissions';
import { DbService, RequestContext } from '../db/db.service';
import { IdKind, matchesPattern } from '../settings/settings.schemas';
import { SettingsService } from '../settings/settings.service';
import type {
  ObjectInput,
  ObjectPatch,
  ScopeCreateInput,
  ScopeGenerateInput,
  ScopePatchInput,
  SiteInput,
  SitePatch,
  SystemInput,
  SystemPatch,
  WaveInput,
  WavePatch,
} from './structure.schemas';

export interface ScopeRow {
  id: string;
  wave_id: string;
  wave_key: string;
  wave_no: number;
  wave_name: string;
  migration_object_id: string;
  object_id: string;
  object_name: string;
  site_ref_id: string;
  site_id: string;
  site_name: string;
  source_system_id: string;
  system_id: string;
  system_name: string;
  scope: 'yes' | 'no' | 'tbd';
  volume: string | null; // bigint kommt als Text
}

/** Uebersetzt Datenbankfehler in verstaendliche HTTP-Fehler, ohne interne Details. */
function mapDbError(error: unknown): unknown {
  if (error instanceof HttpException) return error;
  const code = (error as { code?: string }).code;
  if (code === '23505') return new ConflictException('Dieser Eintrag existiert bereits.');
  if (code === '23503') return new BadRequestException('Ein verwiesener Eintrag existiert nicht oder gehoert zu einem anderen Projekt.');
  if (code === '23514') return new BadRequestException('Ein Wert ist nicht zulaessig.');
  return error;
}

@Injectable()
export class StructureService {
  constructor(
    private readonly db: DbService,
    private readonly settings: SettingsService,
    private readonly access: AccessService,
  ) {}

  /** Prueft einen fachlichen Schluessel gegen das im Konfigurator hinterlegte Muster des Mandanten. */
  private async assertIdPattern(c: PoolClient, kind: IdKind, value: string | undefined): Promise<void> {
    if (value === undefined) return;
    const pattern = (await this.settings.readSettings(c)).id_patterns[kind];
    if (!matchesPattern(pattern, value)) {
      throw new BadRequestException(`${kind}: "${value}" entspricht nicht dem erlaubten Muster ${pattern}`);
    }
  }

  /**
   * Fuehrt fn im Mandantenkontext aus. Prueft zuerst das Recht des Benutzers im Projekt (inkl. Sichtbarkeit des
   * Projekts fuer diesen Mandanten), weil Fremdschluessel-Pruefungen die RLS umgehen.
   */
  async inProject<T>(
    ctx: RequestContext,
    projectId: string,
    permission: Permission,
    fn: (c: PoolClient) => Promise<T>,
  ): Promise<T> {
    try {
      return await this.db.withTenant(ctx, async (c) => {
        await this.access.require(c, ctx, projectId, permission);
        return fn(c);
      });
    } catch (error) {
      throw mapDbError(error);
    }
  }

  // ---- Wellen ----
  listWaves(ctx: RequestContext, projectId: string, archived = false) {
    return this.inProject(ctx, projectId, 'waves.read', async (c) =>
      (
        await c.query(
          `SELECT id, wave_id, sequence_no, name, scope_description, planned_golive, actual_golive, status_key
           FROM wave WHERE project_id = $1 AND archived_at IS ${archived ? 'NOT ' : ''}NULL ORDER BY sequence_no`,
          [projectId],
        )
      ).rows,
    );
  }

  createWave(ctx: RequestContext, projectId: string, input: WaveInput) {
    return this.inProject(ctx, projectId, 'waves.write', async (c) => {
      await this.assertIdPattern(c, 'wave_id', input.wave_id);
      return this.insertWave(c, ctx, projectId, input);
    });
  }

  /** Legt eine Welle an (ohne Rechte- und Musterpruefung; die macht der Aufrufer). Auch vom Import genutzt. */
  async insertWave(c: PoolClient, ctx: RequestContext, projectId: string, input: WaveInput) {
    return (
      await c.query(
        `INSERT INTO wave (id, tenant_id, project_id, wave_id, sequence_no, name, scope_description, planned_golive, actual_golive)
         VALUES ($1, $2, $3, $4, $5, $6, $7, $8, $9)
         RETURNING id, wave_id, sequence_no, name, scope_description, planned_golive, actual_golive, status_key`,
        [uuidv7(), ctx.tenantId, projectId, input.wave_id, input.sequence_no, input.name, input.scope_description ?? null, input.planned_golive ?? null, input.actual_golive ?? null],
      )
    ).rows[0];
  }

  // ---- Migrationsobjekte ----
  listObjects(ctx: RequestContext, projectId: string, archived = false) {
    return this.inProject(ctx, projectId, 'objects.read', async (c) =>
      (
        await c.query(
          `SELECT id, object_id, object_name, object_description, status_key
           FROM migration_object WHERE project_id = $1 AND archived_at IS ${archived ? 'NOT ' : ''}NULL ORDER BY object_id`,
          [projectId],
        )
      ).rows,
    );
  }

  createObject(ctx: RequestContext, projectId: string, input: ObjectInput) {
    return this.inProject(ctx, projectId, 'objects.write', async (c) => {
      await this.assertIdPattern(c, 'object_id', input.object_id);
      return this.insertObject(c, ctx, projectId, input);
    });
  }

  async insertObject(c: PoolClient, ctx: RequestContext, projectId: string, input: ObjectInput) {
    return (
      await c.query(
        `INSERT INTO migration_object (id, tenant_id, project_id, object_id, object_name, object_description)
         VALUES ($1, $2, $3, $4, $5, $6)
         RETURNING id, object_id, object_name, object_description, status_key`,
        [uuidv7(), ctx.tenantId, projectId, input.object_id, input.object_name, input.object_description ?? null],
      )
    ).rows[0];
  }

  // ---- Standorte ----
  listSites(ctx: RequestContext, projectId: string, archived = false) {
    return this.inProject(ctx, projectId, 'sites.read', async (c) =>
      (
        await c.query(
          `SELECT id, site_id, site_name, country_code, unit_level
           FROM site WHERE project_id = $1 AND archived_at IS ${archived ? 'NOT ' : ''}NULL ORDER BY site_id`,
          [projectId],
        )
      ).rows,
    );
  }

  createSite(ctx: RequestContext, projectId: string, input: SiteInput) {
    return this.inProject(ctx, projectId, 'sites.write', async (c) => {
      await this.assertIdPattern(c, 'site_id', input.site_id);
      return this.insertSite(c, ctx, projectId, input);
    });
  }

  async insertSite(c: PoolClient, ctx: RequestContext, projectId: string, input: SiteInput) {
    return (
      await c.query(
        `INSERT INTO site (id, tenant_id, project_id, site_id, site_name, country_code, unit_level)
         VALUES ($1, $2, $3, $4, $5, $6, $7)
         RETURNING id, site_id, site_name, country_code, unit_level`,
        [uuidv7(), ctx.tenantId, projectId, input.site_id, input.site_name, input.country_code, input.unit_level],
      )
    ).rows[0];
  }

  // ---- Systeme ----
  listSystems(ctx: RequestContext, projectId: string, archived = false) {
    return this.inProject(ctx, projectId, 'systems.read', async (c) =>
      (
        await c.query(
          `SELECT id, system_id, system_name, system_type
           FROM system WHERE project_id = $1 AND archived_at IS ${archived ? 'NOT ' : ''}NULL ORDER BY system_id`,
          [projectId],
        )
      ).rows,
    );
  }

  createSystem(ctx: RequestContext, projectId: string, input: SystemInput) {
    return this.inProject(ctx, projectId, 'systems.write', async (c) => {
      await this.assertIdPattern(c, 'system_id', input.system_id);
      return this.insertSystem(c, ctx, projectId, input);
    });
  }

  async insertSystem(c: PoolClient, ctx: RequestContext, projectId: string, input: SystemInput) {
    return (
      await c.query(
        `INSERT INTO system (id, tenant_id, project_id, system_id, system_name, system_type)
         VALUES ($1, $2, $3, $4, $5, $6)
         RETURNING id, system_id, system_name, system_type`,
        [uuidv7(), ctx.tenantId, projectId, input.system_id, input.system_name, input.system_type],
      )
    ).rows[0];
  }

  /**
   * Setzt nur die gesendeten Felder. Tabelle und Spaltennamen kommen ausschliesslich aus den festen
   * Zuordnungen unten, nie aus der Anfrage.
   */
  private updateRow(
    ctx: RequestContext,
    projectId: string,
    table: 'wave' | 'migration_object' | 'site' | 'system',
    columns: Record<string, string>,
    returning: string,
    id: string,
    input: Record<string, unknown>,
    idKind?: IdKind,
  ) {
    const permission: Permission = { wave: 'waves.write', migration_object: 'objects.write', site: 'sites.write', system: 'systems.write' }[table] as Permission;
    return this.inProject(ctx, projectId, permission, async (c) => {
      if (idKind) await this.assertIdPattern(c, idKind, input[idKind] as string | undefined);
      const params: unknown[] = [id, projectId];
      const sets: string[] = [];
      for (const [key, column] of Object.entries(columns)) {
        const value = input[key];
        if (value === undefined) continue;
        params.push(value);
        sets.push(`${column} = $${params.length}`);
      }
      if (sets.length === 0) throw new BadRequestException('Mindestens ein Feld angeben.');
      const res = await c.query(
        `UPDATE ${table} SET ${sets.join(', ')} WHERE id = $1 AND project_id = $2 RETURNING ${returning}`,
        params,
      );
      if (res.rowCount === 0) throw new NotFoundException('Eintrag nicht gefunden.');
      return res.rows[0];
    });
  }

  updateWave(ctx: RequestContext, projectId: string, id: string, input: WavePatch) {
    return this.updateRow(ctx, projectId, 'wave',
      { wave_id: 'wave_id', sequence_no: 'sequence_no', name: 'name', scope_description: 'scope_description', planned_golive: 'planned_golive', actual_golive: 'actual_golive' },
      'id, wave_id, sequence_no, name, scope_description, planned_golive, actual_golive, status_key', id, input, 'wave_id');
  }

  updateObject(ctx: RequestContext, projectId: string, id: string, input: ObjectPatch) {
    return this.updateRow(ctx, projectId, 'migration_object',
      { object_id: 'object_id', object_name: 'object_name', object_description: 'object_description' },
      'id, object_id, object_name, object_description, status_key', id, input, 'object_id');
  }

  updateSite(ctx: RequestContext, projectId: string, id: string, input: SitePatch) {
    return this.updateRow(ctx, projectId, 'site',
      { site_id: 'site_id', site_name: 'site_name', country_code: 'country_code', unit_level: 'unit_level' },
      'id, site_id, site_name, country_code, unit_level', id, input, 'site_id');
  }

  updateSystem(ctx: RequestContext, projectId: string, id: string, input: SystemPatch) {
    return this.updateRow(ctx, projectId, 'system',
      { system_id: 'system_id', system_name: 'system_name', system_type: 'system_type' },
      'id, system_id, system_name, system_type', id, input, 'system_id');
  }

  // ---- Scope ----
  private static readonly SCOPE_SELECT = `
    SELECT s.id, s.wave_id, w.wave_id AS wave_key, w.sequence_no AS wave_no, w.name AS wave_name,
           s.migration_object_id, mo.object_id, mo.object_name,
           s.site_ref_id, st.site_id, st.site_name,
           s.source_system_id, sy.system_id, sy.system_name,
           s.scope, s.volume
    FROM migration_scope s
    JOIN wave w ON w.id = s.wave_id AND w.project_id = s.project_id
    JOIN migration_object mo ON mo.id = s.migration_object_id AND mo.project_id = s.project_id
    JOIN site st ON st.id = s.site_ref_id AND st.project_id = s.project_id
    JOIN system sy ON sy.id = s.source_system_id AND sy.project_id = s.project_id`;

  listScope(ctx: RequestContext, projectId: string, waveId?: string, archived = false): Promise<ScopeRow[]> {
    return this.inProject(ctx, projectId, 'scope.read', async (c) => {
      const params: unknown[] = [projectId];
      let filter = '';
      if (waveId) {
        params.push(waveId);
        filter = ' AND s.wave_id = $2';
      }
      // Aktive Ansicht: weder die Zeile noch Welle, Objekt, Standort oder System archiviert.
      // Papierkorb: nur einzeln archivierte Zeilen (Zeilen archivierter Eltern kommen mit dem Elternteil zurueck).
      const state = archived
        ? 's.archived_at IS NOT NULL'
        : 's.archived_at IS NULL AND w.archived_at IS NULL AND mo.archived_at IS NULL AND st.archived_at IS NULL AND sy.archived_at IS NULL';
      const res = await c.query<ScopeRow>(
        `${StructureService.SCOPE_SELECT}
         WHERE s.project_id = $1 AND ${state}${filter}
         ORDER BY w.sequence_no, mo.object_id, st.site_id, sy.system_id`,
        params,
      );
      return res.rows;
    });
  }

  /** Scope darf nur auf aktive (nicht archivierte) Wellen, Objekte, Standorte und Systeme zeigen. */
  private async assertActive(c: PoolClient, projectId: string, refs: { table: 'wave' | 'migration_object' | 'site' | 'system'; ids: string[] }[]) {
    for (const r of refs) {
      const ids = [...new Set(r.ids)];
      const res = await c.query<{ n: string }>(
        `SELECT count(*) AS n FROM ${r.table} WHERE project_id = $1 AND id = ANY($2::uuid[]) AND archived_at IS NULL`,
        [projectId, ids],
      );
      if (Number(res.rows[0]!.n) !== ids.length) throw new BadRequestException('Welle, Objekt, Standort oder System nicht gefunden oder archiviert.');
    }
  }

  createScope(ctx: RequestContext, projectId: string, input: ScopeCreateInput) {
    return this.inProject(ctx, projectId, 'scope.write', async (c) => {
      await this.assertActive(c, projectId, [
        { table: 'wave', ids: [input.wave_id] },
        { table: 'migration_object', ids: [input.migration_object_id] },
        { table: 'site', ids: [input.site_ref_id] },
        { table: 'system', ids: [input.source_system_id] },
      ]);
      const id = uuidv7();
      await c.query(
        `INSERT INTO migration_scope
           (id, tenant_id, project_id, wave_id, migration_object_id, site_ref_id, source_system_id, scope, volume)
         VALUES ($1, $2, $3, $4, $5, $6, $7, $8, $9)`,
        [id, ctx.tenantId, projectId, input.wave_id, input.migration_object_id, input.site_ref_id, input.source_system_id, input.scope, input.volume ?? null],
      );
      const res = await c.query<ScopeRow>(`${StructureService.SCOPE_SELECT} WHERE s.id = $1`, [id]);
      return res.rows[0];
    });
  }

  /** Bestehende Kombinationen bleiben unveraendert; geliefert wird, wie viele neu angelegt wurden. */
  generateScope(ctx: RequestContext, projectId: string, input: ScopeGenerateInput) {
    return this.inProject(ctx, projectId, 'scope.write', async (c) => {
      await this.assertActive(c, projectId, [
        { table: 'wave', ids: [input.wave_id] },
        { table: 'migration_object', ids: input.migration_object_ids },
        { table: 'site', ids: input.site_ref_ids },
        { table: 'system', ids: input.source_system_ids },
      ]);
      const ids: string[] = [];
      const objects: string[] = [];
      const sites: string[] = [];
      const systems: string[] = [];
      for (const o of input.migration_object_ids) {
        for (const s of input.site_ref_ids) {
          for (const y of input.source_system_ids) {
            ids.push(uuidv7());
            objects.push(o);
            sites.push(s);
            systems.push(y);
          }
        }
      }
      const res = await c.query(
        `INSERT INTO migration_scope (id, tenant_id, project_id, wave_id, migration_object_id, site_ref_id, source_system_id)
         SELECT t.id, $1::uuid, $2::uuid, $3::uuid, t.o, t.s, t.y
         FROM unnest($4::uuid[], $5::uuid[], $6::uuid[], $7::uuid[]) AS t(id, o, s, y)
         ON CONFLICT DO NOTHING`,
        [ctx.tenantId, projectId, input.wave_id, ids, objects, sites, systems],
      );
      return { requested: ids.length, created: res.rowCount ?? 0 };
    });
  }

  updateScope(ctx: RequestContext, projectId: string, scopeId: string, input: ScopePatchInput) {
    return this.inProject(ctx, projectId, 'scope.write', async (c) => {
      const sets: string[] = [];
      const params: unknown[] = [scopeId, projectId];
      if (input.scope !== undefined) {
        params.push(input.scope);
        sets.push(`scope = $${params.length}`);
      }
      if (input.volume !== undefined) {
        params.push(input.volume);
        sets.push(`volume = $${params.length}`);
      }
      const upd = await c.query(`UPDATE migration_scope SET ${sets.join(', ')} WHERE id = $1 AND project_id = $2`, params);
      if (upd.rowCount === 0) throw new NotFoundException('Scope-Eintrag nicht gefunden.');
      const res = await c.query<ScopeRow>(`${StructureService.SCOPE_SELECT} WHERE s.id = $1`, [scopeId]);
      return res.rows[0];
    });
  }

  private static readonly TARGETS: Record<string, { table: string; permission: Permission; label: string }> = {
    waves: { table: 'wave', permission: 'waves.write', label: 'Die Welle' },
    objects: { table: 'migration_object', permission: 'objects.write', label: 'Das Migrationsobjekt' },
    sites: { table: 'site', permission: 'sites.write', label: 'Der Standort' },
    systems: { table: 'system', permission: 'systems.write', label: 'Das System' },
    scope: { table: 'migration_scope', permission: 'scope.write', label: 'Der Scope-Eintrag' },
  };

  private target(kind: string) {
    const t = StructureService.TARGETS[kind];
    if (!t) throw new BadRequestException('Unbekannter Bereich.');
    return t;
  }

  /** In den Papierkorb legen (archive) oder wiederherstellen (restore); Recht <bereich>.write. */
  setArchived(ctx: RequestContext, projectId: string, kind: string, id: string, action: string) {
    if (action !== 'archive' && action !== 'restore') throw new BadRequestException('Unbekannte Aktion.');
    const t = this.target(kind);
    return this.inProject(ctx, projectId, t.permission, async (c) => {
      const res =
        action === 'archive'
          ? await c.query(`UPDATE ${t.table} SET archived_at = now(), archived_by = $3 WHERE id = $1 AND project_id = $2 AND archived_at IS NULL`, [id, projectId, ctx.userId])
          : await c.query(`UPDATE ${t.table} SET archived_at = NULL, archived_by = NULL WHERE id = $1 AND project_id = $2 AND archived_at IS NOT NULL`, [id, projectId]);
      if (res.rowCount === 0) throw new NotFoundException('Eintrag nicht gefunden oder bereits im gewünschten Zustand.');
      return { archived: action === 'archive' };
    });
  }

  /**
   * Endgueltig loeschen: nur Eintraege im Papierkorb. Wird der Eintrag noch verwendet (Fremdschluessel),
   * bleibt er bestehen und es kommt 409. Tabelle und Recht stammen aus einer festen Liste.
   */
  remove(ctx: RequestContext, projectId: string, kind: string, id: string) {
    const t = this.target(kind);
    return this.inProject(ctx, projectId, t.permission, async (c) => {
      try {
        const res = await c.query(`DELETE FROM ${t.table} WHERE id = $1 AND project_id = $2 AND archived_at IS NOT NULL`, [id, projectId]);
        if (res.rowCount === 0) {
          const exists = await c.query(`SELECT 1 FROM ${t.table} WHERE id = $1 AND project_id = $2`, [id, projectId]);
          if (exists.rowCount === 0) throw new NotFoundException('Eintrag nicht gefunden.');
          throw new ConflictException('Der Eintrag muss zuerst archiviert werden (Papierkorb).');
        }
        return { deleted: true };
      } catch (error) {
        if ((error as { code?: string }).code === '23503') {
          throw new ConflictException(`${t.label} wird noch verwendet und kann nicht endgültig gelöscht werden.`);
        }
        throw error;
      }
    });
  }
}
