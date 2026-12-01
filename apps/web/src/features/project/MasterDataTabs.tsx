import { FormEvent, ReactNode, useCallback, useEffect, useMemo, useState } from 'react';
import { Bar } from '@ui5/webcomponents-react/Bar';
import { Button } from '@ui5/webcomponents-react/Button';
import { Dialog } from '@ui5/webcomponents-react/Dialog';
import { Input } from '@ui5/webcomponents-react/Input';
import { Label } from '@ui5/webcomponents-react/Label';
import { MessageStrip } from '@ui5/webcomponents-react/MessageStrip';
import { Option } from '@ui5/webcomponents-react/Option';
import { Select } from '@ui5/webcomponents-react/Select';
import { api, LoadCycle, Member, ProcessRow, Workstream, WorkstreamMember } from '../../lib/api';
import { IdInput, useIdCheck } from '../../components/id/IdInput';
import { FioriGrid, GridColumn, GridComments } from '../../components/grid/FioriGrid';
import { DateField } from '../../components/DateField';
import { useI18n } from '../../lib/i18n';
import { useLookups } from '../../lib/lookups';
import { inputValue, optionValue } from '../../lib/ui5';
import { EditFn, fieldEdit, gridActions, RowActions } from './gridSupport';

interface TabProps<T> {
  rows: T[];
  canWrite: boolean;
  onEdit: EditFn;
  actions: RowActions;
  importer?: ReactNode;
  commentsCfg?: GridComments;
}

const muted = { color: 'var(--sapContent_LabelColor, #556b82)' } as const;

// ---------------------------------------------------------------------------------------------
// Workstreams: ID, Name, Owner (Projektmitglied), Zuordnung weiterer Projektmitglieder (1:n)
// ---------------------------------------------------------------------------------------------

/** Benutzer mit Mitgliedschaft im Projekt (fuer den Owner); jede Person einmal. */
function memberUsers(members: Member[]) {
  const seen = new Map<string, string>();
  for (const m of members) if (!seen.has(m.user_id)) seen.set(m.user_id, m.display_name);
  return [...seen.entries()].map(([id, name]) => ({ id, name })).sort((a, b) => a.name.localeCompare(b.name));
}

export function WorkstreamsTab({
  projectId,
  rows,
  members,
  canWrite,
  onEdit,
  actions,
  importer,
  commentsCfg,
  onCreate,
  onChanged,
}: TabProps<Workstream> & {
  projectId: string;
  members: Member[];
  onCreate: (b: { workstream_id: string; workstream_name: string; owner_user_id?: string | null }) => Promise<boolean>;
  onChanged: () => void;
}) {
  const { t } = useI18n();
  const [id, setId] = useState('');
  const idError = useIdCheck('workstream_id')(id);
  const [name, setName] = useState('');
  const [owner, setOwner] = useState('');
  const [open, setOpen] = useState<Workstream | null>(null);
  const users = useMemo(() => memberUsers(members), [members]);
  const nameToId = useMemo(() => new Map(users.map((u) => [u.name, u.id])), [users]);

  const columns = useMemo<GridColumn<Workstream>[]>(
    () => [
      { field: 'workstream_id', headerName: t('ws.f.workstream_id'), editor: 'upper', maxWidth: 170 },
      { field: 'workstream_name', headerName: t('ws.f.workstream_name'), editor: 'text', minWidth: 220 },
      {
        field: 'owner_user_id',
        headerName: t('ws.f.owner_user_id'),
        minWidth: 200,
        // Anzeige und Auswahl ueber den Namen; gespeichert wird die Benutzer-ID
        valueGetter: (r) => r.owner_name ?? '',
        valueSetter: (r, v) => ({ ...r, owner_name: v ? String(v) : null }),
        editor: { options: ['', ...users.map((u) => u.name)] },
      },
      {
        field: 'member_count',
        headerName: t('ws.f.members'),
        maxWidth: 170,
        align: 'end',
        link: true,
        format: (v) => t('ws.membersCount', { n: Number(v ?? 0) }),
      },
    ],
    [t, users],
  );

  const submit = async (e: FormEvent) => {
    e.preventDefault();
    if (await onCreate({ workstream_id: id, workstream_name: name, owner_user_id: owner || null })) {
      setId('');
      setName('');
      setOwner('');
    }
  };

  return (
    <>
      {canWrite && !actions.trash && (
        <form onSubmit={submit} className="toolbar panel">
          <IdInput kind="workstream_id" placeholder={t('ws.f.workstream_id')} value={id} onChange={setId} />
          <Input required placeholder={t('ws.f.workstream_name')} value={name} onInput={(e) => setName(inputValue(e))} style={{ minWidth: 240 }} />
          <Select style={{ minWidth: '14rem' }} accessibleName={t('ws.f.owner_user_id')} onChange={(e) => setOwner(optionValue(e))}>
            <Option value="" selected={owner === ''}>
              {t('ws.noOwner')}
            </Option>
            {users.map((u) => (
              <Option key={u.id} value={u.id} selected={owner === u.id}>
                {u.name}
              </Option>
            ))}
          </Select>
          <Button design="Emphasized" type="Submit" disabled={Boolean(idError)}>
            {t('ws.add')}
          </Button>
          {importer}
        </form>
      )}
      {rows.length === 0 && <p>{t('ws.none')}</p>}
      <FioriGrid
        rows={rows}
        columns={columns}
        {...gridActions(canWrite, actions)}
        onCellEdit={(row, field, value) => {
          if (field === 'owner_user_id') {
            void onEdit(row.id, { owner_user_id: value ? (nameToId.get(String(value)) ?? null) : null });
            return;
          }
          fieldEdit(row, field, value, onEdit);
        }}
        onRowClicked={(r, col) => col === 'member_count' && setOpen(r)}
        getRowId={(r) => r.id}
        exportName="workstreams"
        gridKey="workstreams"
        comments={commentsCfg}
      />
      {open && (
        <WorkstreamMembersDialog
          projectId={projectId}
          workstream={open}
          members={members}
          canWrite={canWrite && !actions.trash}
          onClose={() => setOpen(null)}
          onChanged={onChanged}
        />
      )}
    </>
  );
}

/** Zuordnung 1:n: Projektmitglieder (mit ihrer Rolle aus der Mitgliedschaft) am Workstream */
function WorkstreamMembersDialog({
  projectId,
  workstream,
  members,
  canWrite,
  onClose,
  onChanged,
}: {
  projectId: string;
  workstream: Workstream;
  members: Member[];
  canWrite: boolean;
  onClose: () => void;
  onChanged: () => void;
}) {
  const { t } = useI18n();
  const [rows, setRows] = useState<WorkstreamMember[]>([]);
  const [pick, setPick] = useState('');
  const [error, setError] = useState<string | null>(null);

  const load = useCallback(async () => {
    try {
      setRows(await api.listWorkstreamMembers(projectId, workstream.id));
      setError(null);
    } catch (e) {
      setError((e as Error).message);
    }
  }, [projectId, workstream.id]);
  useEffect(() => {
    void load();
  }, [load]);

  const assigned = new Set(rows.map((r) => r.project_member_id));
  const free = members.filter((m) => !assigned.has(m.id));

  const run = async (fn: () => Promise<unknown>) => {
    try {
      await fn();
      await load();
      onChanged();
    } catch (e) {
      setError((e as Error).message);
    }
  };

  const columns: GridColumn<WorkstreamMember>[] = [
    { field: 'display_name', headerName: t('members.user'), minWidth: 200 },
    { field: 'role_name', headerName: t('members.role'), minWidth: 160 },
    { field: 'organisation', headerName: t('members.organisation') },
    { field: 'email', headerName: t('members.email'), minWidth: 200 },
  ];

  return (
    <Dialog
      open
      headerText={`${t('ws.membersTitle')} – ${workstream.workstream_id} ${workstream.workstream_name}`}
      style={{ width: 'min(900px, 96vw)' }}
      onClose={onClose}
      footer={<Bar design="Footer" endContent={<Button design="Transparent" onClick={onClose}>{t('common.close')}</Button>} />}
    >
      <div style={{ display: 'flex', flexDirection: 'column', gap: '0.5rem', height: 420 }}>
        <span style={muted}>{t('ws.membersHint')}</span>
        {error && (
          <MessageStrip design="Negative" onClose={() => setError(null)}>
            {error}
          </MessageStrip>
        )}
        {canWrite && (
          <div className="toolbar" style={{ alignItems: 'center' }}>
            <Label>{t('ws.assign')}</Label>
            <Select style={{ minWidth: '22rem' }} accessibleName={t('ws.assign')} onChange={(e) => setPick(optionValue(e))}>
              <Option value="" selected={pick === ''}>
                {t('ws.pickMember')}
              </Option>
              {free.map((m) => (
                <Option key={m.id} value={m.id} selected={pick === m.id}>
                  {m.display_name} – {m.role_name}
                </Option>
              ))}
            </Select>
            <Button
              design="Emphasized"
              disabled={!pick}
              onClick={() =>
                void run(async () => {
                  await api.addWorkstreamMember(projectId, workstream.id, pick);
                  setPick('');
                })
              }
            >
              {t('ws.assignButton')}
            </Button>
          </div>
        )}
        <FioriGrid
          rows={rows}
          columns={columns}
          getRowId={(r) => r.id}
          readOnly
          onDelete={canWrite ? (r) => void run(() => api.removeWorkstreamMember(projectId, r.id)) : undefined}
          exportName={`workstream-${workstream.workstream_id}-members`}
          gridKey="workstream-members"
        />
      </div>
    </Dialog>
  );
}

// ---------------------------------------------------------------------------------------------
// Prozesse: Process ID (z. B. RTR), Process Name
// ---------------------------------------------------------------------------------------------

export function ProcessesTab({ rows, canWrite, onEdit, actions, importer, commentsCfg, onCreate }: TabProps<ProcessRow> & { onCreate: (b: { process_id: string; process_name: string }) => Promise<boolean> }) {
  const { t } = useI18n();
  const [id, setId] = useState('');
  const idError = useIdCheck('process_id')(id);
  const [name, setName] = useState('');
  const columns = useMemo<GridColumn<ProcessRow>[]>(
    () => [
      { field: 'process_id', headerName: t('proc.f.process_id'), editor: 'upper', maxWidth: 170 },
      { field: 'process_name', headerName: t('proc.f.process_name'), editor: 'text', minWidth: 260 },
    ],
    [t],
  );
  const submit = async (e: FormEvent) => {
    e.preventDefault();
    if (await onCreate({ process_id: id, process_name: name })) {
      setId('');
      setName('');
    }
  };
  return (
    <>
      {canWrite && !actions.trash && (
        <form onSubmit={submit} className="toolbar panel">
          <IdInput kind="process_id" placeholder={t('proc.f.process_id')} value={id} onChange={setId} />
          <Input required placeholder={t('proc.f.process_name')} value={name} onInput={(e) => setName(inputValue(e))} style={{ minWidth: 260 }} />
          <Button design="Emphasized" type="Submit" disabled={Boolean(idError)}>
            {t('proc.add')}
          </Button>
          {importer}
        </form>
      )}
      {rows.length === 0 && <p>{t('proc.none')}</p>}
      <FioriGrid
        rows={rows}
        columns={columns}
        {...gridActions(canWrite, actions)}
        onCellEdit={(row, field, value) => fieldEdit(row, field, value, onEdit)}
        getRowId={(r) => r.id}
        exportName="processes"
        gridKey="processes"
        comments={commentsCfg}
      />
    </>
  );
}

// ---------------------------------------------------------------------------------------------
// Load Cycles: ID, Name, Description, Order, Goal + Typ, Termine, Status
// ---------------------------------------------------------------------------------------------

export function LoadCyclesTab({ rows, canWrite, onEdit, actions, importer, commentsCfg, onCreate }: TabProps<LoadCycle> & { onCreate: (b: Record<string, unknown>) => Promise<boolean> }) {
  const { t } = useI18n();
  const { keys, label } = useLookups();
  const [id, setId] = useState('');
  const idError = useIdCheck('load_cycle_id')(id);
  const [name, setName] = useState('');
  const [type, setType] = useState('');
  const [start, setStart] = useState('');
  const [end, setEnd] = useState('');
  const columns = useMemo<GridColumn<LoadCycle>[]>(
    () => [
      { field: 'load_cycle_id', headerName: t('lc.f.load_cycle_id'), editor: 'upper', maxWidth: 170 },
      { field: 'name', headerName: t('lc.f.name'), editor: 'text', minWidth: 180 },
      { field: 'description', headerName: t('lc.f.description'), editor: 'text', minWidth: 240 },
      { field: 'sort_order', headerName: t('lc.f.sort_order'), editor: 'number', align: 'end', maxWidth: 140 },
      { field: 'goal', headerName: t('lc.f.goal'), editor: 'text', minWidth: 240 },
      { field: 'cycle_type', headerName: t('lc.f.cycle_type'), editor: { options: ['', ...keys('load_cycle_type')] }, format: (v) => label('load_cycle_type', v as string) },
      { field: 'planned_start', headerName: t('lc.f.planned_start'), editor: 'date' },
      { field: 'planned_end', headerName: t('lc.f.planned_end'), editor: 'date' },
      { field: 'status_key', headerName: t('lc.f.status_key'), editor: { options: keys('load_cycle_status') }, format: (v) => label('load_cycle_status', v as string) },
    ],
    [t, keys, label],
  );
  const submit = async (e: FormEvent) => {
    e.preventDefault();
    const ok = await onCreate({ load_cycle_id: id, name, ...(type ? { cycle_type: type } : {}), ...(start ? { planned_start: start } : {}), ...(end ? { planned_end: end } : {}) });
    if (ok) {
      setId('');
      setName('');
      setType('');
      setStart('');
      setEnd('');
    }
  };
  return (
    <>
      {canWrite && !actions.trash && (
        <form onSubmit={submit} className="toolbar panel">
          <IdInput kind="load_cycle_id" placeholder={t('lc.f.load_cycle_id')} value={id} onChange={setId} />
          <Input required placeholder={t('lc.f.name')} value={name} onInput={(e) => setName(inputValue(e))} style={{ minWidth: 200 }} />
          <Select style={{ minWidth: '11rem' }} accessibleName={t('lc.f.cycle_type')} onChange={(e) => setType(optionValue(e))}>
            <Option value="" selected={type === ''}>
              {t('lc.f.cycle_type')}
            </Option>
            {keys('load_cycle_type').map((k) => (
              <Option key={k} value={k} selected={type === k}>
                {label('load_cycle_type', k)}
              </Option>
            ))}
          </Select>
          <DateField value={start} placeholder={t('lc.f.planned_start')} onChange={setStart} />
          <DateField value={end} placeholder={t('lc.f.planned_end')} onChange={setEnd} />
          <Button design="Emphasized" type="Submit" disabled={Boolean(idError)}>
            {t('lc.add')}
          </Button>
          {importer}
        </form>
      )}
      {rows.length === 0 && <p>{t('lc.none')}</p>}
      <FioriGrid
        rows={rows}
        columns={columns}
        {...gridActions(canWrite, actions)}
        onCellEdit={(row, field, value) => fieldEdit(row, field, value, onEdit)}
        getRowId={(r) => r.id}
        exportName="load-cycles"
        gridKey="load-cycles"
        comments={commentsCfg}
      />
    </>
  );
}
