import { ConflictException, Injectable } from '@nestjs/common';
import { z } from 'zod';
import { uuidv7 } from '../common/uuid';
import { DbService, RequestContext } from '../db/db.service';

export const createProjectSchema = z.object({
  code: z.string().trim().min(1).max(30),
  name: z.string().trim().min(1).max(200),
  landscape_type: z.enum(['greenfield', 'brownfield', 'bluefield', 'hybrid', 'rise']),
});
export type CreateProjectInput = z.infer<typeof createProjectSchema>;

export interface ProjectRow {
  id: string;
  code: string;
  name: string;
  landscape_type: string;
  status_key: string;
  start_date: string | null;
  end_date: string | null;
}

const COLUMNS = 'id, code, name, landscape_type, status_key, start_date, end_date';

@Injectable()
export class ProjectsService {
  constructor(private readonly db: DbService) {}

  list(ctx: RequestContext): Promise<ProjectRow[]> {
    // Mandantenfilter erledigt die Row-Level-Security
    return this.db.withTenant(ctx, async (c) => {
      const res = await c.query<ProjectRow>(`SELECT ${COLUMNS} FROM project ORDER BY code`);
      return res.rows;
    });
  }

  create(ctx: RequestContext, input: CreateProjectInput): Promise<ProjectRow> {
    // TODO Berechtigung: Recht "project.create" pruefen, sobald die Berechtigungsmatrix umgesetzt ist
    return this.db.withTenant(ctx, async (c) => {
      try {
        const res = await c.query<ProjectRow>(
          `INSERT INTO project (id, tenant_id, code, name, landscape_type)
           VALUES ($1, $2, $3, $4, $5) RETURNING ${COLUMNS}`,
          [uuidv7(), ctx.tenantId, input.code, input.name, input.landscape_type],
        );
        return res.rows[0] as ProjectRow;
      } catch (error) {
        if ((error as { code?: string }).code === '23505') {
          throw new ConflictException(`Projektcode ${input.code} existiert bereits.`);
        }
        throw error;
      }
    });
  }
}
