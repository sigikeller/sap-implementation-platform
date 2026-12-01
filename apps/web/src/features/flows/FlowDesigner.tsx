import { CSSProperties, useCallback, useEffect, useMemo, useState } from 'react';
import { Bar } from '@ui5/webcomponents-react/Bar';
import { Button } from '@ui5/webcomponents-react/Button';
import { CheckBox } from '@ui5/webcomponents-react/CheckBox';
import { Dialog } from '@ui5/webcomponents-react/Dialog';
import { Input } from '@ui5/webcomponents-react/Input';
import { Label } from '@ui5/webcomponents-react/Label';
import { MessageStrip } from '@ui5/webcomponents-react/MessageStrip';
import { Option } from '@ui5/webcomponents-react/Option';
import { Select } from '@ui5/webcomponents-react/Select';
import { TextArea } from '@ui5/webcomponents-react/TextArea';
import { FioriGrid, GridColumn } from '../../components/grid/FioriGrid';
import { FlowNode, FlowNodeState, ProcessFlow } from '../../components/processflow/ProcessFlow';
import { ImportDialog } from '../../import/ImportDialog';
import { FLOW_IMPORT } from '../../import/importSpecs';
import { Flow, flowApi, FlowDetail, FlowStep, FlowTask, FlowTaskInput } from '../../lib/api';
import { useI18n } from '../../lib/i18n';
import { useLookups } from '../../lib/lookups';
import { checkedValue, inputValue, optionValue } from '../../lib/ui5';

const FIELD: CSSProperties = { display: 'flex', flexDirection: 'column', gap: '0.25rem' };

/** Farbe im Designer nach Klassifizierung: Mandatory durchgezogen, Optional gestrichelt, Compliance orange */
export function classificationState(key: string | null): FlowNodeState {
  if (key === 'C') return 'Critical';
  if (key === 'O') return 'Planned';
  return 'Neutral';
}

/** Spalten (Schritte) und Knoten (Tasks) fuer die Darstellung; Nachfolger aus den Verbindungen. */
export function flowGraph(d: FlowDetail, node: (task: FlowTask) => Omit<FlowNode, 'id' | 'laneId' | 'children'>) {
  const children = new Map<string, string[]>();
  for (const l of d.links) children.set(l.from_task_id, [...(children.get(l.from_task_id) ?? []), l.to_task_id]);
  const order = new Map(d.steps.map((s, i) => [s.id, i]));
  const tasks = [...d.tasks].sort((a, b) => (order.get(a.flow_step_id)! - order.get(b.flow_step_id)!) || a.task_no - b.task_no);
  return {
    lanes: d.steps.map((s, i) => ({ id: s.id, label: s.name, icon: String(i + 1) })),
    nodes: tasks.map((task) => ({ id: task.id, laneId: task.flow_step_id, children: children.get(task.id) ?? [], ...node(task) })),
  };
}

type TaskDraft = { id: string | null; flow_step_id: string; task_no: string; name: string; description: string; role_id: string; classification: string; tool: string; is_active: boolean; predecessor_ids: string[] };
type StepDraft = { id: string | null; step_key: string; name: string; sort_order: string };

/**
 * Designer: Schritte und Tasks je Migrationsvorgehen als Process Flow.
 * projectId = null: Vorlagen des Mandanten (Konfigurator, nur Administratoren); sonst der Ablauf des Projekts.
 */
export function FlowDesigner({ projectId, canWrite, canArchive = false }: { projectId: string | null; canWrite: boolean; canArchive?: boolean }) {
  const { t } = useI18n();
  const { keys, label } = useLookups();
  const approaches = keys('migration_approach');
  const [flows, setFlows] = useState<Flow[]>([]);
  const [archived, setArchived] = useState<Flow[]>([]);
  const [approach, setApproach] = useState<string>('FILE');
  const [detail, setDetail] = useState<FlowDetail | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [task, setTask] = useState<TaskDraft | null>(null);
  const [step, setStep] = useState<StepDraft | null>(null);
  const [importOpen, setImportOpen] = useState(false);
  const [busy, setBusy] = useState(false);

  const current = flows.find((f) => f.approach === approach);

  const loadFlows = useCallback(async () => {
    try {
      setFlows(await flowApi.list(projectId));
      // Papierkorb (nur Projekt, Recht archive.manage)
      setArchived(projectId && canArchive ? await flowApi.list(projectId, true) : []);
    } catch (e) {
      setError((e as Error).message);
    }
  }, [projectId, canArchive]);
  useEffect(() => {
    void loadFlows();
  }, [loadFlows]);

  useEffect(() => {
    if (!current) {
      setDetail(null);
      return;
    }
    flowApi.get(projectId, current.id).then(setDetail, (e: Error) => setError(e.message));
  }, [projectId, current?.id]); // eslint-disable-line react-hooks/exhaustive-deps

  /** Aenderung ausfuehren; die API liefert den ganzen Ablauf zurueck */
  const run = async (fn: () => Promise<FlowDetail | unknown>, after?: () => void) => {
    setBusy(true);
    try {
      const res = await fn();
      if (res && typeof res === 'object' && 'flow' in res) setDetail(res as FlowDetail);
      setError(null);
      after?.();
      await loadFlows();
    } catch (e) {
      setError((e as Error).message);
    } finally {
      setBusy(false);
    }
  };

  const graph = useMemo(() => {
    if (!detail) return { lanes: [], nodes: [] };
    return flowGraph(detail, (x) => ({
      title: `${x.task_no}. ${x.name}`,
      texts: [x.role_name ? `${t('flow.f.team')}: ${x.role_name}` : t('flow.noTeam'), ...(x.tool ? [`${t('flow.f.tool')}: ${x.tool}`] : [])],
      state: classificationState(x.classification),
      stateText: x.is_active ? (x.classification ? label('task_classification', x.classification) : '–') : t('flow.inactive'),
      muted: !x.is_active,
    }));
  }, [detail, t, label]);

  const stepName = useCallback((id: string) => detail?.steps.find((s) => s.id === id)?.name ?? '', [detail]);
  const taskNo = useCallback((id: string) => detail?.tasks.find((x) => x.id === id)?.task_no, [detail]);
  const columns = useMemo<GridColumn<FlowTask>[]>(
    () => [
      { field: 'flow_step_id', headerName: t('flow.f.step_name'), format: (v) => stepName(v as string), minWidth: 150 },
      { field: 'task_no', headerName: t('flow.f.task_no'), align: 'end', maxWidth: 120 },
      { field: 'name', headerName: t('flow.f.task'), minWidth: 280, link: canWrite },
      { field: 'role_key', headerName: t('flow.f.team'), maxWidth: 160 },
      { field: 'classification', headerName: t('flow.f.classification'), format: (v) => (v ? label('task_classification', v as string) : ''), maxWidth: 170 },
      { field: 'tool', headerName: t('flow.f.tool'), minWidth: 150 },
      { field: 'predecessor_ids', headerName: t('flow.f.predecessors'), valueGetter: (r) => r.predecessor_ids.map(taskNo).filter(Boolean).sort((a, b) => a! - b!).join(', '), maxWidth: 170 },
      { field: 'is_active', headerName: t('flow.f.active'), format: (v) => (v ? '✓' : '–'), maxWidth: 110 },
    ],
    [t, label, stepName, taskNo, canWrite],
  );

  const openTask = (x: FlowTask | null, stepId?: string) => {
    if (!detail || !canWrite) return;
    setTask(
      x
        ? { id: x.id, flow_step_id: x.flow_step_id, task_no: String(x.task_no), name: x.name, description: x.description ?? '', role_id: x.role_id ?? '', classification: x.classification ?? '', tool: x.tool ?? '', is_active: x.is_active, predecessor_ids: x.predecessor_ids }
        : { id: null, flow_step_id: stepId ?? detail.steps[0]?.id ?? '', task_no: '', name: '', description: '', role_id: '', classification: 'M', tool: '', is_active: true, predecessor_ids: [] },
    );
  };
  const saveTask = () => {
    if (!task || !detail) return;
    const body: FlowTaskInput = {
      flow_step_id: task.flow_step_id,
      ...(task.task_no.trim() ? { task_no: Number(task.task_no) } : {}),
      name: task.name,
      description: task.description,
      role_id: task.role_id || null,
      classification: task.classification || null,
      tool: task.tool,
      predecessor_ids: task.predecessor_ids,
      ...(task.id ? { is_active: task.is_active } : {}),
    };
    void run(() => (task.id ? flowApi.updateTask(projectId, detail.flow.id, task.id, body) : flowApi.createTask(projectId, detail.flow.id, body)), () => setTask(null));
  };
  const saveStep = () => {
    if (!step || !detail) return;
    const body = { step_key: step.step_key, name: step.name, ...(step.sort_order.trim() ? { sort_order: Number(step.sort_order) } : {}) };
    void run(() => (step.id ? flowApi.updateStep(projectId, detail.flow.id, step.id, body) : flowApi.createStep(projectId, detail.flow.id, body)), () => setStep(null));
  };
  const openStep = (s: FlowStep | null) => {
    if (!canWrite) return;
    setStep(s ? { id: s.id, step_key: s.step_key, name: s.name, sort_order: String(s.sort_order) } : { id: null, step_key: '', name: '', sort_order: '' });
  };

  return (
    <div style={{ display: 'flex', flexDirection: 'column', gap: '0.5rem', flex: 1, minHeight: 0, overflow: 'auto' }}>
      <div className="toolbar" style={{ alignItems: 'center' }}>
        <Label showColon>{t('flow.approach')}</Label>
        <Select style={{ minWidth: '16rem' }} accessibleName={t('flow.approach')} onChange={(e) => setApproach(optionValue(e))}>
          {approaches.map((k) => (
            <Option key={k} value={k} selected={k === approach}>
              {`${k} – ${label('migration_approach', k)}${flows.some((f) => f.approach === k) ? ' ✓' : ''}`}
            </Option>
          ))}
        </Select>
        {detail && <span style={{ color: 'var(--sapContent_LabelColor, #556b82)' }}>{detail.flow.name}</span>}
        {detail && canWrite && (
          <span style={{ marginLeft: 'auto', display: 'flex', gap: '0.25rem', flexWrap: 'wrap' }}>
            <Button design="Default" disabled={busy} onClick={() => openStep(null)}>
              {t('flow.addStep')}
            </Button>
            <Button design="Emphasized" disabled={busy || detail.steps.length === 0} onClick={() => openTask(null)}>
              {t('flow.addTask')}
            </Button>
            <Button design="Transparent" onClick={() => setImportOpen(true)}>
              {t('imp.button')}
            </Button>
            {projectId && canArchive && (
              <Button design="Transparent" disabled={busy} onClick={() => void run(() => flowApi.archive(projectId, detail.flow.id, 'archive'), () => setDetail(null))}>
                {t('flow.archive')}
              </Button>
            )}
            {!projectId && (
              <Button design="Transparent" disabled={busy} onClick={() => window.confirm(t('flow.confirmDelete')) && void run(() => flowApi.remove(null, detail.flow.id), () => setDetail(null))}>
                {t('flow.delete')}
              </Button>
            )}
          </span>
        )}
      </div>

      {error && (
        <MessageStrip design="Negative" onClose={() => setError(null)}>
          {error}
        </MessageStrip>
      )}

      {projectId && archived.length > 0 && (
        <div className="toolbar" style={{ alignItems: 'center', fontSize: 13 }}>
          <span style={{ color: 'var(--sapContent_LabelColor, #556b82)' }}>{t('flow.trash')}</span>
          {archived.map((f) => (
            <span key={f.id} style={{ display: 'inline-flex', alignItems: 'center', gap: 4, border: '1px solid #e5e5e5', borderRadius: 4, padding: '0 4px' }}>
              {`${f.approach} – ${f.name}`}
              <Button design="Transparent" disabled={busy} onClick={() => void run(() => flowApi.archive(projectId, f.id, 'restore'))}>
                {t('common.restore')}
              </Button>
              <Button design="Transparent" disabled={busy} onClick={() => window.confirm(t('flow.confirmDeleteProject')) && void run(() => flowApi.remove(projectId, f.id))}>
                {t('flow.deletePermanently')}
              </Button>
            </span>
          ))}
        </div>
      )}

      {!current && (
        <MessageStrip design="Information" hideCloseButton>
          {projectId ? t('flow.noneProject', { approach }) : t('flow.noneTemplate', { approach })}{' '}
          {canWrite && (
            <>
              <Button design="Emphasized" disabled={busy} onClick={() => void run(() => flowApi.create(projectId, { approach, from_template: true }))}>
                {projectId ? t('flow.createFromTemplate') : t('flow.create')}
              </Button>{' '}
              {projectId && (
                <Button design="Transparent" disabled={busy} onClick={() => void run(() => flowApi.create(projectId, { approach, from_template: false }))}>
                  {t('flow.createEmpty')}
                </Button>
              )}
            </>
          )}
        </MessageStrip>
      )}

      {detail && (
        <>
          <span style={{ color: 'var(--sapContent_LabelColor, #556b82)', fontSize: 13 }}>{canWrite ? t('flow.designerHint') : t('auth.readOnly')}</span>
          <ProcessFlow
            lanes={graph.lanes}
            nodes={graph.nodes}
            selectedId={task?.id}
            onNodePress={canWrite ? (id) => openTask(detail.tasks.find((x) => x.id === id) ?? null) : undefined}
            onLanePress={canWrite ? (id) => openStep(detail.steps.find((s) => s.id === id) ?? null) : undefined}
          />
          <div style={{ height: 360, flex: 'none', display: 'flex', flexDirection: 'column' }}>
            <FioriGrid rows={detail.tasks} columns={columns} getRowId={(r) => r.id} readOnly exportName={`process-flow-${approach}`} onRowClicked={(r, col) => col === 'name' && openTask(r)} />
          </div>
        </>
      )}

      {detail && task && (
        <Dialog
          open
          headerText={task.id ? t('flow.editTask') : t('flow.addTask')}
          style={{ width: 'min(720px, 96vw)' }}
          onClose={() => setTask(null)}
          footer={
            <Bar
              design="Footer"
              startContent={
                task.id ? (
                  <Button design="Transparent" disabled={busy} onClick={() => void run(() => flowApi.removeTask(projectId, detail.flow.id, task.id!), () => setTask(null))}>
                    {t('flow.delete')}
                  </Button>
                ) : undefined
              }
              endContent={
                <>
                  <Button design="Emphasized" disabled={busy || !task.name.trim() || !task.flow_step_id} onClick={saveTask}>
                    {t('map.save')}
                  </Button>
                  <Button design="Transparent" onClick={() => setTask(null)}>
                    {t('map.cancel')}
                  </Button>
                </>
              }
            />
          }
        >
          <div className="flow-form" style={{ display: 'grid', gridTemplateColumns: 'repeat(auto-fit, minmax(200px, 1fr))', gap: '0.75rem' }}>
            <div style={FIELD}>
              <Label required>{t('flow.f.step_name')}</Label>
              <Select onChange={(e) => setTask({ ...task, flow_step_id: optionValue(e) })}>
                {detail.steps.map((s) => (
                  <Option key={s.id} value={s.id} selected={s.id === task.flow_step_id}>
                    {s.name}
                  </Option>
                ))}
              </Select>
            </div>
            <div style={FIELD}>
              <Label>{t('flow.f.task_no')}</Label>
              <Input type="Number" value={task.task_no} placeholder={t('flow.nextNo')} onInput={(e) => setTask({ ...task, task_no: inputValue(e) })} />
            </div>
            <div style={{ ...FIELD, gridColumn: '1 / -1' }}>
              <Label required>{t('flow.f.task')}</Label>
              <Input value={task.name} maxlength={300} onInput={(e) => setTask({ ...task, name: inputValue(e) })} />
            </div>
            <div style={FIELD}>
              <Label>{t('flow.f.team')}</Label>
              <Select onChange={(e) => setTask({ ...task, role_id: optionValue(e) })}>
                <Option value="" selected={task.role_id === ''}>
                  {t('map.empty')}
                </Option>
                {detail.roles.map((r) => (
                  <Option key={r.id} value={r.id} selected={r.id === task.role_id}>
                    {r.key === r.name ? r.key : `${r.key} – ${r.name}`}
                  </Option>
                ))}
              </Select>
            </div>
            <div style={FIELD}>
              <Label>{t('flow.f.classification')}</Label>
              <Select onChange={(e) => setTask({ ...task, classification: optionValue(e) })}>
                <Option value="" selected={task.classification === ''}>
                  {t('map.empty')}
                </Option>
                {keys('task_classification', task.classification).map((k) => (
                  <Option key={k} value={k} selected={k === task.classification}>
                    {`${k} – ${label('task_classification', k)}`}
                  </Option>
                ))}
              </Select>
            </div>
            <div style={FIELD}>
              <Label>{t('flow.f.tool')}</Label>
              <Input value={task.tool} maxlength={200} onInput={(e) => setTask({ ...task, tool: inputValue(e) })} />
            </div>
            <div style={{ ...FIELD, gridColumn: '1 / -1' }}>
              <Label>{t('flow.f.description')}</Label>
              <TextArea rows={3} growing growingMaxRows={8} maxlength={4000} value={task.description} onInput={(e) => setTask({ ...task, description: inputValue(e) })} />
            </div>
            <div style={{ ...FIELD, gridColumn: '1 / -1' }}>
              <Label>{t('flow.f.predecessors')}</Label>
              <div style={{ maxHeight: 180, overflow: 'auto', border: '1px solid #e5e5e5', borderRadius: 4, padding: '0.25rem' }}>
                {detail.tasks
                  .filter((x) => x.id !== task.id)
                  .map((x) => (
                    <CheckBox
                      key={x.id}
                      text={`${x.task_no}. ${x.name} (${stepName(x.flow_step_id)})`}
                      checked={task.predecessor_ids.includes(x.id)}
                      onChange={(e) =>
                        setTask({ ...task, predecessor_ids: checkedValue(e) ? [...task.predecessor_ids, x.id] : task.predecessor_ids.filter((p) => p !== x.id) })
                      }
                    />
                  ))}
              </div>
            </div>
            {task.id && <CheckBox text={t('flow.f.active')} checked={task.is_active} onChange={(e) => setTask({ ...task, is_active: checkedValue(e) })} />}
          </div>
        </Dialog>
      )}

      {detail && step && (
        <Dialog
          open
          headerText={step.id ? t('flow.editStep') : t('flow.addStep')}
          style={{ width: 'min(520px, 96vw)' }}
          onClose={() => setStep(null)}
          footer={
            <Bar
              design="Footer"
              startContent={
                step.id ? (
                  <Button design="Transparent" disabled={busy} onClick={() => void run(() => flowApi.removeStep(projectId, detail.flow.id, step.id!), () => setStep(null))}>
                    {t('flow.delete')}
                  </Button>
                ) : undefined
              }
              endContent={
                <>
                  <Button design="Emphasized" disabled={busy || !step.step_key.trim() || !step.name.trim()} onClick={saveStep}>
                    {t('map.save')}
                  </Button>
                  <Button design="Transparent" onClick={() => setStep(null)}>
                    {t('map.cancel')}
                  </Button>
                </>
              }
            />
          }
        >
          <div className="flow-form" style={{ display: 'grid', gridTemplateColumns: '1fr 2fr 1fr', gap: '0.75rem' }}>
            <div style={FIELD}>
              <Label required>{t('flow.f.step')}</Label>
              <Input value={step.step_key} maxlength={20} onInput={(e) => setStep({ ...step, step_key: inputValue(e).toUpperCase() })} />
            </div>
            <div style={FIELD}>
              <Label required>{t('flow.f.step_name')}</Label>
              <Input value={step.name} maxlength={300} onInput={(e) => setStep({ ...step, name: inputValue(e) })} />
            </div>
            <div style={FIELD}>
              <Label>{t('flow.f.sort_order')}</Label>
              <Input type="Number" value={step.sort_order} onInput={(e) => setStep({ ...step, sort_order: inputValue(e) })} />
            </div>
          </div>
        </Dialog>
      )}

      {detail && (
        <ImportDialog
          open={importOpen}
          onClose={() => setImportOpen(false)}
          spec={FLOW_IMPORT}
          title={t('imp.title.flow')}
          hint={t('imp.hint.flow')}
          onSubmit={(rows, dryRun) => flowApi.importTasks(projectId, detail.flow.id, rows, dryRun)}
          onImported={() => void flowApi.get(projectId, detail.flow.id).then(setDetail, (e: Error) => setError(e.message))}
        />
      )}
    </div>
  );
}
