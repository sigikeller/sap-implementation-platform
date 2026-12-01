import { z } from 'zod';
import { cleanRows, norm } from '../structure/structure-import.rules';
import { stepKey } from './flows.schemas';

/**
 * Import der Tasks eines Ablaufs (CSV/XLSX/Zwischenablage), Spalten wie die Tabelle der Vorlage:
 * step (Schluessel), step_name, task_no, task, team (Rollenschluessel oder -name), classification (M/O/C oder Text),
 * tool, description, predecessors (Nummern, z. B. "3, 4"). Bestehende Tasks (gleiche Nummer) werden aktualisiert.
 */
export const FLOW_IMPORT_COLUMNS = ['step', 'step_name', 'task_no', 'task', 'team', 'classification', 'tool', 'description', 'predecessors'] as const;
export const MAX_FLOW_IMPORT_ROWS = 1000;

export const flowImportSchema = z.object({
  rows: z.array(z.record(z.string(), z.string().nullish())).min(1, 'No data to import found.').max(MAX_FLOW_IMPORT_ROWS, `At most ${MAX_FLOW_IMPORT_ROWS} rows at a time.`),
  dry_run: z.boolean().default(false),
});

export interface FlowImportRow {
  line: number;
  step: string;
  step_name?: string;
  task_no: number;
  task: string;
  team?: string;
  classification?: string;
  tool?: string;
  description?: string;
  /** undefined = Spalte leer (Verbindungen bleiben), sonst die Nummern der Vorgaenger */
  predecessors?: number[];
}

/** Zeilen pruefen (Pflichtfelder, Nummern, Doppelte); Rollen, Klassifizierung und vorhandene Schritte prueft der Dienst. */
export function prepareFlowImport(rows: Record<string, string | null | undefined>[]): { rows: FlowImportRow[]; errors: string[] } {
  const errors: string[] = [];
  const cleaned = cleanRows(rows, FLOW_IMPORT_COLUMNS);
  if (cleaned.unknown.length > 0) errors.push(`Unknown columns: ${cleaned.unknown.join(', ')}`);
  const out: FlowImportRow[] = [];
  const seen = new Set<number>();
  for (const { line, values } of cleaned.rows) {
    const label = `Row ${line}`;
    const missing = ['step', 'task_no', 'task'].filter((k) => values[k] === undefined);
    if (missing.length > 0) {
      errors.push(`${label}: ${missing.join(', ')} missing.`);
      continue;
    }
    // Kurzformen wie "Prep." oder "Extr." aus der Vorlage: Punkte entfallen
    const key = stepKey.safeParse(values.step!.replace(/\./g, ''));
    if (!key.success) {
      errors.push(`${label}: step "${values.step}": ${key.error.issues[0]?.message ?? 'invalid'}`);
      continue;
    }
    const no = Number(values.task_no);
    if (!Number.isInteger(no) || no < 1 || no > 9999) {
      errors.push(`${label}: task_no "${values.task_no}" is not a whole number from 1 to 9999.`);
      continue;
    }
    if (seen.has(no)) errors.push(`${label}: task_no ${no} occurs more than once in the file.`);
    seen.add(no);
    let predecessors: number[] | undefined;
    if (values.predecessors !== undefined) {
      const parts = values.predecessors.split(/[,;\s]+/).filter(Boolean);
      const nums = parts.map(Number);
      if (nums.some((n) => !Number.isInteger(n) || n < 1)) {
        errors.push(`${label}: predecessors "${values.predecessors}" must be task numbers, e.g. "3, 4".`);
        continue;
      }
      if (nums.includes(no)) {
        errors.push(`${label}: a task cannot be its own predecessor.`);
        continue;
      }
      predecessors = [...new Set(nums)];
    }
    out.push({
      line,
      step: key.data,
      step_name: values.step_name,
      task_no: no,
      task: values.task!,
      team: values.team,
      classification: values.classification,
      tool: values.tool,
      description: values.description,
      predecessors,
    });
  }
  return { rows: out, errors };
}

/** Rollen fuer den Import: Schluessel oder Name (ohne Gross-/Kleinschreibung, "ETL Team" = ETL_TEAM) -> ID */
export function roleResolver(roles: { id: string; key: string; name: string }[]): (raw: string) => string | undefined {
  const map = new Map<string, string>();
  for (const r of roles) map.set(norm(r.name), r.id);
  for (const r of roles) {
    map.set(norm(r.key), r.id);
    map.set(norm(r.key.replace(/_/g, ' ')), r.id);
  }
  return (raw) => map.get(norm(raw)) ?? map.get(norm(raw.replace(/\s+/g, '_')));
}
