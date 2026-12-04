import { CSSProperties, useCallback, useEffect, useMemo, useState } from 'react';
import { Bar } from '@ui5/webcomponents-react/Bar';
import { Button } from '@ui5/webcomponents-react/Button';
import { Dialog } from '@ui5/webcomponents-react/Dialog';
import { Label } from '@ui5/webcomponents-react/Label';
import { MessageStrip } from '@ui5/webcomponents-react/MessageStrip';
import { Option } from '@ui5/webcomponents-react/Option';
import { Select } from '@ui5/webcomponents-react/Select';
import { TextArea } from '@ui5/webcomponents-react/TextArea';
import { DateField } from '../../components/DateField';
import { FioriGrid, GridColumn } from '../../components/grid/FioriGrid';
import { FlowNodeState, ProcessFlow, STATE_COLOR } from '../../components/processflow/ProcessFlow';
import { flowApi, FlowRun, FlowRunSummary, FlowTask, LoadCycle, MigrationObject } from '../../lib/api';
import { useI18n } from '../../lib/i18n';
import { formatTimestamp } from '../../lib/timestamp';
import { useLookups } from '../../lib/lookups';
import { inputValue, optionValue } from '../../lib/ui5';
import { flowGraph } from './FlowDesigner';

const FIELD: CSSProperties = { display: 'flex', flexDirection: 'column', gap: '0.25rem' };

/** Farbe je Status (Schluessel der Auswahlliste task_status); eigene Werte neutral */
export function statusState(key: string | null | undefined): FlowNodeState {
  switch (key) {
    case 'done':
      return 'Positive';
    case 'in_progress':
      return 'Critical';
    case 'blocked':
      return 'Negative';
    case 'skipped':
      return 'Neutral';
    default:
      return 'Planned';
  }
}

/** Erledigt zaehlt fuer den Fortschritt: done und skipped (nicht relevant) */
export const isClosed = (key: string | null | undefined) => key === 'done' || key === 'skipped';

type Draft = { task: FlowTask; status_key: string; planned_date: string; actual_date: string; note: string };

/** Ausfuehrung: Status der Tasks je Load Cycle und Migrationsobjekt, Uebersicht aller Objekte des Load Cycles. */
export function FlowRuns({ projectId, loadCycles, objects, canWrite }: { projectId: string; loadCycles: LoadCycle[]; objects: MigrationObject[]; canWrite: boolean }) {
  const { t } = useI18n();
  const { keys, label } = useLookups();
  const [loadCycleId, setLoadCycleId] = useState('');
  const [objectId, setObjectId] = useState('');
  const [summary, setSummary] = useState<FlowRunSummary[]>([]);
  const [runData, setRunData] = useState<FlowRun | null>(null);
  const [draft, setDraft] = useState<Draft | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);

  const lc = loadCycleId || loadCycles[0]?.id || '';
  const obj = objectId || objects.find((o) => o.approach)?.id || objects[0]?.id || '';

  const loadSummary = useCallback(async () => {
    if (!lc) return;
    try {
      setSummary(await flowApi.summary(projectId, lc));
    } catch (e) {
      setError((e as Error).message);
    }
  }, [projectId, lc]);
  const loadRun = useCallback(async () => {
    if (!lc || !obj) return;
    try {
      setRunData(await flowApi.getRun(projectId, lc, obj));
    } catch (e) {
      setError((e as Error).message);
    }
  }, [projectId, lc, obj]);
  useEffect(() => {
    void loadSummary();
  }, [loadSummary]);
  useEffect(() => {
    void loadRun();
  }, [loadRun]);

  const exec = useMemo(() => new Map((runData?.executions ?? []).map((e) => [e.flow_task_id, e])), [runData]);

  const graph = useMemo(() => {
    const d = runData?.flow;
    if (!d) return { lanes: [], nodes: [] };
    const g = flowGraph(d, (x) => {
      const e = exec.get(x.id);
      const people = x.role_id ? runData?.responsible[x.role_id] : undefined;
      const who = people?.length ? people.join(', ') : x.role_name ?? t('flow.noTeam');
      const date = e?.actual_date ?? e?.planned_date;
      return {
        title: `${x.task_no}. ${x.name}`,
        texts: [who, ...(date ? [`${e?.actual_date ? t('flow.f.actual_date') : t('flow.f.planned_date')}: ${date}`] : [])],
        state: statusState(e?.status_key),
        stateText: label('task_status', e?.status_key ?? 'planned'),
        muted: !x.is_active,
      };
    });
    // Fortschritt je Schritt: erledigte (bzw. nicht relevante) aktive Tasks
    const lanes = g.lanes.map((l) => {
      const tasks = d.tasks.filter((x) => x.flow_step_id === l.id && x.is_active);
      const closed = tasks.filter((x) => isClosed(exec.get(x.id)?.status_key)).length;
      return { ...l, progress: tasks.length ? closed / tasks.length : 0 };
    });
    return { lanes, nodes: g.nodes.filter((n) => !n.muted || exec.has(n.id)) };
  }, [runData, exec, label, t]);

  const statusKeys = keys('task_status');
  const columns = useMemo<GridColumn<FlowRunSummary>[]>(
    () => [
      { field: 'object_id', headerName: t('objects.id'), maxWidth: 150, link: true },
      { field: 'object_name', headerName: t('objects.name'), minWidth: 200 },
      { field: 'approach', headerName: t('objects.approach'), format: (v) => (v ? `${v as string}` : '–'), maxWidth: 150 },
      {
        field: 'progress',
        headerName: t('flow.progress'),
        valueGetter: (r) => (r.task_count ? Math.round((((r.status.done ?? 0) + (r.status.skipped ?? 0)) / r.task_count) * 100) : null),
        format: (v, r) => (r.flow_id ? `${v as number} % (${(r.status.done ?? 0) + (r.status.skipped ?? 0)}/${r.task_count})` : t('flow.noFlow')),
        maxWidth: 190,
      },
      ...statusKeys.map(
        (k): GridColumn<FlowRunSummary> => ({
          field: `s_${k}`,
          headerName: label('task_status', k),
          align: 'end',
          maxWidth: 140,
          valueGetter: (r) => (k === 'planned' ? Math.max(0, r.task_count - Object.entries(r.status).filter(([s]) => s !== 'planned').reduce((n, [, c]) => n + c, 0)) : (r.status[k] ?? 0)),
          cellStyle: (v) => (Number(v) > 0 ? { color: STATE_COLOR[statusState(k)], fontWeight: 600 } : undefined),
        }),
      ),
    ],
    [t, label, statusKeys],
  );

  const open = (taskId: string) => {
    const x = runData?.flow?.tasks.find((y) => y.id === taskId);
    if (!x) return;
    const e = exec.get(taskId);
    setDraft({ task: x, status_key: e?.status_key ?? 'planned', planned_date: e?.planned_date ?? '', actual_date: e?.actual_date ?? '', note: e?.note ?? '' });
  };
  const save = async () => {
    if (!draft || !runData) return;
    setBusy(true);
    try {
      await flowApi.saveExecution(projectId, {
        load_cycle_id: runData.load_cycle.id,
        migration_object_id: runData.object.id,
        flow_task_id: draft.task.id,
        status_key: draft.status_key,
        planned_date: draft.planned_date || null,
        // erledigt ohne Datum: heute
        actual_date: draft.actual_date || (draft.status_key === 'done' ? new Date().toISOString().slice(0, 10) : null),
        note: draft.note,
      });
      setDraft(null);
      setError(null);
      await Promise.all([loadRun(), loadSummary()]);
    } catch (e) {
      setError((e as Error).message);
    } finally {
      setBusy(false);
    }
  };

  if (loadCycles.length === 0 || objects.length === 0) {
    return (
      <MessageStrip design="Information" hideCloseButton>
        {t('flow.runRequirements')}
      </MessageStrip>
    );
  }

  return (
    <div style={{ display: 'flex', flexDirection: 'column', gap: '0.5rem', flex: 1, minHeight: 0, overflow: 'auto' }}>
      <div className="toolbar" style={{ alignItems: 'center' }}>
        <Label showColon>{t('tab.loadCycles')}</Label>
        <Select style={{ minWidth: '14rem' }} accessibleName={t('tab.loadCycles')} onChange={(e) => setLoadCycleId(optionValue(e))}>
          {loadCycles.map((x) => (
            <Option key={x.id} value={x.id} selected={x.id === lc}>
              {`${x.load_cycle_id} – ${x.name}`}
            </Option>
          ))}
        </Select>
        <Label showColon>{t('tab.objects')}</Label>
        <Select style={{ minWidth: '16rem' }} accessibleName={t('tab.objects')} onChange={(e) => setObjectId(optionValue(e))}>
          {objects.map((o) => (
            <Option key={o.id} value={o.id} selected={o.id === obj}>
              {`${o.object_id} – ${o.object_name}${o.approach ? ` (${o.approach})` : ''}`}
            </Option>
          ))}
        </Select>
        <span style={{ color: 'var(--sapContent_LabelColor, #556b82)', fontSize: 13 }}>{canWrite ? t('flow.runHint') : t('auth.readOnly')}</span>
      </div>

      {error && (
        <MessageStrip design="Negative" onClose={() => setError(null)}>
          {error}
        </MessageStrip>
      )}

      {runData && !runData.object.approach && (
        <MessageStrip design="Information" hideCloseButton>
          {t('flow.noApproach')}
        </MessageStrip>
      )}
      {runData && runData.object.approach && !runData.flow && (
        <MessageStrip design="Information" hideCloseButton>
          {t('flow.noneProject', { approach: runData.object.approach })}
        </MessageStrip>
      )}

      {runData?.flow && <ProcessFlow lanes={graph.lanes} nodes={graph.nodes} selectedId={draft?.task.id} onNodePress={open} />}

      <div style={{ height: 300, flex: 'none', display: 'flex', flexDirection: 'column' }}>
        <FioriGrid rows={summary} columns={columns} getRowId={(r) => r.migration_object_id} readOnly exportName="load-cycle-status" onRowClicked={(r, col) => col === 'object_id' && setObjectId(r.migration_object_id)} />
      </div>

      {draft && runData && (
        <Dialog
          open
          headerText={`${draft.task.task_no}. ${draft.task.name}`}
          style={{ width: 'min(640px, 96vw)' }}
          onClose={() => setDraft(null)}
          footer={
            <Bar
              design="Footer"
              endContent={
                <>
                  {canWrite && (
                    <Button design="Emphasized" disabled={busy} onClick={() => void save()}>
                      {t('map.save')}
                    </Button>
                  )}
                  <Button design="Transparent" onClick={() => setDraft(null)}>
                    {canWrite ? t('map.cancel') : t('common.close')}
                  </Button>
                </>
              }
            />
          }
        >
          <div className="flow-form" style={{ display: 'grid', gridTemplateColumns: 'repeat(auto-fit, minmax(200px, 1fr))', gap: '0.75rem' }}>
            <div style={{ ...FIELD, gridColumn: '1 / -1', color: 'var(--sapContent_LabelColor, #556b82)', fontSize: 13 }}>
              <span>{`${t('flow.f.team')}: ${draft.task.role_name ?? '–'}${draft.task.role_id && runData.responsible[draft.task.role_id]?.length ? ` (${runData.responsible[draft.task.role_id]!.join(', ')})` : ''}`}</span>
              <span>{`${t('flow.f.classification')}: ${draft.task.classification ? label('task_classification', draft.task.classification) : '–'}${draft.task.tool ? ` · ${t('flow.f.tool')}: ${draft.task.tool}` : ''}`}</span>
              {draft.task.description && <span style={{ whiteSpace: 'pre-wrap' }}>{draft.task.description}</span>}
            </div>
            <div style={FIELD}>
              <Label>{t('flow.f.status')}</Label>
              <Select disabled={!canWrite} onChange={(e) => setDraft({ ...draft, status_key: optionValue(e) })}>
                {keys('task_status', draft.status_key).map((k) => (
                  <Option key={k} value={k} selected={k === draft.status_key}>
                    {label('task_status', k)}
                  </Option>
                ))}
              </Select>
            </div>
            <div style={FIELD}>
              <Label>{t('flow.f.planned_date')}</Label>
              <DateField value={draft.planned_date} onChange={(v) => setDraft({ ...draft, planned_date: v })} />
            </div>
            <div style={FIELD}>
              <Label>{t('flow.f.actual_date')}</Label>
              <DateField value={draft.actual_date} onChange={(v) => setDraft({ ...draft, actual_date: v })} />
            </div>
            <div style={{ ...FIELD, gridColumn: '1 / -1' }}>
              <Label>{t('common.note')}</Label>
              <TextArea rows={4} growing growingMaxRows={10} maxlength={10000} disabled={!canWrite} value={draft.note} onInput={(e) => setDraft({ ...draft, note: inputValue(e) })} />
            </div>
            {exec.get(draft.task.id)?.updated_by && (
              <span style={{ gridColumn: '1 / -1', fontSize: 12, color: 'var(--sapContent_LabelColor, #556b82)' }}>
                {t('flow.lastChange', { who: exec.get(draft.task.id)!.updated_by!, when: formatTimestamp(exec.get(draft.task.id)!.updated_at) })}
              </span>
            )}
          </div>
        </Dialog>
      )}
    </div>
  );
}
