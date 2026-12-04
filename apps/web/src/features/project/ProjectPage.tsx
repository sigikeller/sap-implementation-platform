import { FormEvent, ReactNode, useCallback, useEffect, useMemo, useRef, useState } from 'react';
import { Button } from '@ui5/webcomponents-react/Button';
import { CheckBox } from '@ui5/webcomponents-react/CheckBox';
import { Input } from '@ui5/webcomponents-react/Input';
import { Label } from '@ui5/webcomponents-react/Label';
import { MessageStrip } from '@ui5/webcomponents-react/MessageStrip';
import { Option } from '@ui5/webcomponents-react/Option';
import { Select } from '@ui5/webcomponents-react/Select';
import { Tab } from '@ui5/webcomponents-react/Tab';
import { TabContainer } from '@ui5/webcomponents-react/TabContainer';
import { Title } from '@ui5/webcomponents-react/Title';
import { api, DeliverableRow, LoadCycle, Member, MemberOptions, MigrationObject, ObjectRole, ProcessRow, Project, ScopeRow, ScopeValue, Site, StructureKind, SystemDetailRow, SystemRow, Wave, Workstream } from '../../lib/api';
import { SystemDetailsTab } from './SystemDetailsTab';
import { DeliverablesTab } from './DeliverablesTab';
import { useLookups } from '../../lib/lookups';
import { LoadCyclesTab, ProcessesTab, WorkstreamsTab } from './MasterDataTabs';
import { ObjectsTab } from './ObjectsTab';
import { FioriGrid, GridColumn, GridComments } from '../../components/grid/FioriGrid';
import { DateField } from '../../components/DateField';
import { MappingTab } from '../mapping/MappingTab';
import { FlowDesigner } from '../flows/FlowDesigner';
import { FlowRuns } from '../flows/FlowRuns';
import { StructureImport } from '../../import/StructureImport';
import type { ImportKind } from '../../import/importSpecs';
import { TextKey, useI18n } from '../../lib/i18n';
import { IdInput, useIdCheck } from '../../components/id/IdInput';
import { checkedValue, inputValue, optionValue } from '../../lib/ui5';
import { systemsWithRole } from '../../lib/systemRoles';
import { createEditBatcher, EditFn, fieldEdit, gridActions, RowActions } from './gridSupport';

export type TabKey = 'scope' | 'mapping' | 'waves' | 'objects' | 'sites' | 'systems' | 'workstreams' | 'processes' | 'load_cycles' | 'deliverables' | 'flow_designer' | 'flow_runs' | 'members';
/** Ein Reiter erscheint nur, wenn der Benutzer das Leserecht (perm) hat. Die API prueft unabhaengig davon selbst. */
export const TABS: { key: TabKey; label: TextKey; perm: string }[] = [
  { key: 'scope', label: 'tab.scope', perm: 'scope.read' },
  { key: 'mapping', label: 'tab.mapping', perm: 'mapping.read' },
  { key: 'waves', label: 'tab.waves', perm: 'waves.read' },
  { key: 'objects', label: 'tab.objects', perm: 'objects.read' },
  { key: 'sites', label: 'tab.sites', perm: 'sites.read' },
  { key: 'systems', label: 'tab.systems', perm: 'systems.read' },
  { key: 'workstreams', label: 'tab.workstreams', perm: 'workstreams.read' },
  { key: 'processes', label: 'tab.processes', perm: 'processes.read' },
  { key: 'load_cycles', label: 'tab.loadCycles', perm: 'load_cycles.read' },
  { key: 'deliverables', label: 'tab.deliverables', perm: 'deliverables.read' },
  { key: 'flow_designer', label: 'tab.flowDesigner', perm: 'flows.read' },
  { key: 'flow_runs', label: 'tab.flowRuns', perm: 'flows.read' },
  { key: 'members', label: 'tab.members', perm: 'members.read' },
];

/** Farben der Scope-Matrix: yes gruen, no rot, N/A grau, sonst (tbd und weitere Werte) gelb */
function scopeStyle(key: string | null | undefined, label: string) {
  const k = (key ?? '').toLowerCase();
  if (k === 'yes') return { background: '#e3f6e3' };
  if (k === 'no') return { background: '#f6e3e3' };
  if (k === 'na' || k === 'n/a' || label.trim().toLowerCase() === 'n/a') return { background: '#e5e5e5', color: '#556b82' };
  return { background: '#fff6d6' };
}

const GRID_AREA = { flex: 1, minHeight: 0, display: 'flex', flexDirection: 'column', gap: '0.5rem' } as const;
/** Mehrere Listen untereinander (Reiter Systeme): jede mit fester Mindesthoehe, der Reiter scrollt; nichts ueberlappt. */
const STACKED_SECTION = { flex: '1 0 460px', minHeight: 460, display: 'flex', flexDirection: 'column', gap: '0.5rem', overflow: 'hidden' } as const;

export function ProjectPage({ project, onBack, backLabel, initialTab }: { project: Project; onBack: () => void; backLabel: string; initialTab?: TabKey }) {
  const { t } = useI18n();
  // Startreiter kommt von der Kachel der Startseite; gewechselt wird ueber die Reiterleiste
  const [tab, setTab] = useState<TabKey>(initialTab ?? 'scope');
  const [waves, setWaves] = useState<Wave[]>([]);
  const [objects, setObjects] = useState<MigrationObject[]>([]);
  const [sites, setSites] = useState<Site[]>([]);
  const [systems, setSystems] = useState<SystemRow[]>([]);
  const [systemDetails, setSystemDetails] = useState<SystemDetailRow[]>([]);
  const [workstreams, setWorkstreams] = useState<Workstream[]>([]);
  const [processes, setProcesses] = useState<ProcessRow[]>([]);
  const [loadCycles, setLoadCycles] = useState<LoadCycle[]>([]);
  const [deliverables, setDeliverables] = useState<DeliverableRow[]>([]);
  const [members, setMembers] = useState<Member[]>([]);
  const [objectRoles, setObjectRoles] = useState<ObjectRole[]>([]);
  const [perms, setPerms] = useState<Set<string> | null>(null);
  const [trash, setTrash] = useState(false);
  const [trashed, setTrashed] = useState<{ waves: Wave[]; objects: MigrationObject[]; sites: Site[]; systems: SystemRow[]; systemDetails: SystemDetailRow[]; workstreams: Workstream[]; processes: ProcessRow[]; loadCycles: LoadCycle[]; deliverables: DeliverableRow[] }>({
    waves: [],
    objects: [],
    sites: [],
    systems: [],
    systemDetails: [],
    workstreams: [],
    processes: [],
    loadCycles: [],
    deliverables: [],
  });
  const [error, setError] = useState<string | null>(null);
  const reload = useCallback(async () => {
    try {
      const granted = new Set(await api.getPermissions(project.id));
      setPerms(granted);
      // Nur laden, wofuer das Leserecht besteht
      const [w, o, s, y] = await Promise.all([
        granted.has('waves.read') ? api.listWaves(project.id) : Promise.resolve([] as Wave[]),
        granted.has('objects.read') ? api.listObjects(project.id) : Promise.resolve([] as MigrationObject[]),
        granted.has('sites.read') ? api.listSites(project.id) : Promise.resolve([] as Site[]),
        granted.has('systems.read') ? api.listSystems(project.id) : Promise.resolve([] as SystemRow[]),
      ]);
      setWaves(w);
      setObjects(o);
      setSites(s);
      setSystems(y);
      setSystemDetails(granted.has('systems.read') ? await api.listSystemDetails(project.id) : []);
      setDeliverables(granted.has('deliverables.read') ? await api.listDeliverables(project.id) : []);
      // Workstreams, Prozesse, Load Cycles und (fuer Owner/Zuordnung) die Projektmitglieder
      const [ws, pr, lc, mb] = await Promise.all([
        granted.has('workstreams.read') ? api.listWorkstreams(project.id) : Promise.resolve([] as Workstream[]),
        granted.has('processes.read') ? api.listProcesses(project.id) : Promise.resolve([] as ProcessRow[]),
        granted.has('load_cycles.read') ? api.listLoadCycles(project.id) : Promise.resolve([] as LoadCycle[]),
        (granted.has('workstreams.read') || granted.has('objects.read')) && granted.has('members.read') ? api.listMembers(project.id) : Promise.resolve([] as Member[]),
      ]);
      setObjectRoles(granted.has('objects.read') ? await api.listObjectRoles(project.id) : []);
      setWorkstreams(ws);
      setProcesses(pr);
      setLoadCycles(lc);
      setMembers(mb);
      if (trash) {
        const [tw, to, ts, ty] = await Promise.all([
          granted.has('waves.read') ? api.listWaves(project.id, true) : Promise.resolve([] as Wave[]),
          granted.has('objects.read') ? api.listObjects(project.id, true) : Promise.resolve([] as MigrationObject[]),
          granted.has('sites.read') ? api.listSites(project.id, true) : Promise.resolve([] as Site[]),
          granted.has('systems.read') ? api.listSystems(project.id, true) : Promise.resolve([] as SystemRow[]),
        ]);
        const [tws, tpr, tlc] = await Promise.all([
          granted.has('workstreams.read') ? api.listWorkstreams(project.id, true) : Promise.resolve([] as Workstream[]),
          granted.has('processes.read') ? api.listProcesses(project.id, true) : Promise.resolve([] as ProcessRow[]),
          granted.has('load_cycles.read') ? api.listLoadCycles(project.id, true) : Promise.resolve([] as LoadCycle[]),
        ]);
        const tsd = granted.has('systems.read') ? await api.listSystemDetails(project.id, true) : [];
        const tdl = granted.has('deliverables.read') ? await api.listDeliverables(project.id, true) : [];
        setTrashed({ waves: tw, objects: to, sites: ts, systems: ty, systemDetails: tsd, workstreams: tws, processes: tpr, loadCycles: tlc, deliverables: tdl });
      }
      setError(null);
    } catch (e) {
      setError((e as Error).message);
    }
  }, [project.id, trash]);

  useEffect(() => {
    void reload();
  }, [reload]);

  // Gemerkte Welle gibt es evtl. nicht mehr: dann auf "Alle" zurueck
  const activeWaveFilter = ''; // kein Wellenfilter mehr: die Scope-Matrix zeigt alle Wellen

  /** Fuehrt eine Anlage aus, laedt neu und zeigt Fehler an. Gibt true bei Erfolg zurueck. */
  const run = async (action: () => Promise<unknown>): Promise<boolean> => {
    try {
      await action();
      await reload();
      return true;
    } catch (e) {
      setError((e as Error).message);
      return false;
    }
  };

  /** Fuehrt eine Papierkorb-Aktion aus; Fehler (z. B. "wird noch verwendet") werden angezeigt. */
  const act = async (fn: () => Promise<unknown>) => {
    try {
      await fn();
      setError(null);
    } catch (e) {
      setError((e as Error).message);
    }
    await reload();
  };

  const actionsFor = (kind: StructureKind): RowActions => ({
    trash,
    setTrash,
    archive: (id) => void act(() => api.archiveStructure(project.id, kind, id, 'archive')),
    restore: (id) => void act(() => api.archiveStructure(project.id, kind, id, 'restore')),
    remove: (id) => void act(() => api.deleteStructure(project.id, kind, id)),
    canArchive: can('archive.manage'),
  });

  /** Speichert eine Zelländerung; bei Fehler Meldung zeigen und den Serverstand neu laden. */
  // Einfuegen/Ausfuellen schickt viele Aenderungen auf einmal: erst nach der letzten neu laden
  const editBatch = useRef(createEditBatcher()).current;
  const edit =
    (update: (projectId: string, id: string, patch: Record<string, unknown>) => Promise<unknown>): EditFn =>
    (id, patch) =>
      editBatch(
        () => update(project.id, id, patch),
        async (errors) => {
          setError(errors.length ? errors.join(' ') : null);
          await reload();
        },
      );

  const can = (permission: string) => perms?.has(permission) ?? false;
  /** Import-Knopf fuer die Liste (nur im Formular mit Schreibrecht sichtbar) */
  /** Kommentar-Log je Zeile (Recht comments.write zum Schreiben; Lesen wie die Liste selbst) */
  const cm = (entityType: string): GridComments => ({ entityType, projectId: project.id, canWrite: can('comments.write'), canWriteDocuments: can('documents.write') });
  const importer = (kind: ImportKind) => <StructureImport projectId={project.id} kind={kind} onImported={() => void reload()} />;
  const visibleTabs = TABS.filter((x) => can(x.perm));
  const activeTab: TabKey | undefined = visibleTabs.some((x) => x.key === tab) ? tab : visibleTabs[0]?.key;

  return (
    <>
      <div className="toolbar">
        <Button design="Transparent" onClick={onBack}>
          {backLabel}
        </Button>
        <Title level="H2" style={{ marginRight: 'auto' }}>
          {project.code} – {project.name}
        </Title>
      </div>

      {visibleTabs.length > 0 && (
        <TabContainer
          collapsed
          className="project-tabs"
          onTabSelect={(e) => {
            const key = (e.detail.tab as HTMLElement).dataset.key as TabKey | undefined;
            if (key && key !== activeTab) {
              setTrash(false); // Papierkorb gilt je Liste, beim Wechsel wieder die aktiven Eintraege zeigen
              setTab(key);
            }
          }}
        >
          {visibleTabs.map((x) => (
            <Tab key={x.key} data-key={x.key} text={t(x.label)} selected={x.key === activeTab} />
          ))}
        </TabContainer>
      )}

      {error && (
        <MessageStrip design="Negative" onClose={() => setError(null)}>
          {error}
        </MessageStrip>
      )}

      <div style={GRID_AREA}>
        {perms !== null && visibleTabs.length === 0 && (
          <MessageStrip design="Information" hideCloseButton>
            {t('auth.noAccess')}
          </MessageStrip>
        )}
        {activeTab === 'scope' && (
          <ScopeTab commentsCfg={cm('migration_scope')} project={project} waves={waves} objects={objects} sites={sites} systems={systems} waveFilter={activeWaveFilter} canWrite={can('scope.write')} actions={actionsFor('scope')} onError={setError} />
        )}
        {activeTab === 'mapping' && <MappingTab canArchive={can('archive.manage')} canComment={can('comments.write')} canDocuments={can('documents.write')} project={project} objects={objects} sites={sites} systems={systems} canWrite={can('mapping.write')} onError={setError} />}
        {activeTab === 'flow_designer' && <FlowDesigner projectId={project.id} canWrite={can('flows.write')} canArchive={can('archive.manage')} />}
        {activeTab === 'flow_runs' && <FlowRuns projectId={project.id} loadCycles={loadCycles} objects={objects} canWrite={can('flow_tasks.write')} />}
        {activeTab === 'members' && <MembersTab commentsCfg={cm('project_member')} project={project} canManage={can('members.manage')} onError={setError} />}
        {activeTab === 'waves' && <WavesTab commentsCfg={cm('wave')} importer={importer('waves')} waves={trash ? trashed.waves : waves} canWrite={can('waves.write')} onEdit={edit(api.updateWave)} actions={actionsFor('waves')} onCreate={(b) => run(() => api.createWave(project.id, b))} />}
        {activeTab === 'objects' && (
          <ObjectsTab
            commentsCfg={cm('migration_object')}
            importer={importer('objects')}
            objects={trash ? trashed.objects : objects}
            canWrite={can('objects.write')}
            onEdit={edit(api.updateObject)}
            actions={actionsFor('objects')}
            onCreate={(b) => run(() => api.createObject(project.id, b))}
            workstreams={workstreams}
            processes={processes}
            systems={systems}
            members={members}
            objectRoles={objectRoles}
            onSetRole={(objectId, roleId, userIds) => run(() => api.setObjectRole(project.id, objectId, roleId, userIds))}
          />
        )}
        {activeTab === 'sites' && <SitesTab commentsCfg={cm('site')} importer={importer('sites')} sites={trash ? trashed.sites : sites} canWrite={can('sites.write')} onEdit={edit(api.updateSite)} actions={actionsFor('sites')} onCreate={(b) => run(() => api.createSite(project.id, b))} />}
        {activeTab === 'workstreams' && (
          <WorkstreamsTab
            projectId={project.id}
            commentsCfg={cm('workstream')}
            importer={importer('workstreams')}
            rows={trash ? trashed.workstreams : workstreams}
            members={members}
            canWrite={can('workstreams.write')}
            onEdit={edit(api.updateWorkstream)}
            actions={actionsFor('workstreams')}
            onCreate={(b) => run(() => api.createWorkstream(project.id, b))}
            onChanged={() => void reload()}
          />
        )}
        {activeTab === 'processes' && (
          <ProcessesTab commentsCfg={cm('process')} importer={importer('processes')} rows={trash ? trashed.processes : processes} canWrite={can('processes.write')} onEdit={edit(api.updateProcess)} actions={actionsFor('processes')} onCreate={(b) => run(() => api.createProcess(project.id, b))} />
        )}
        {activeTab === 'load_cycles' && (
          <LoadCyclesTab commentsCfg={cm('load_cycle')} importer={importer('load_cycles')} rows={trash ? trashed.loadCycles : loadCycles} canWrite={can('load_cycles.write')} onEdit={edit(api.updateLoadCycle)} actions={actionsFor('load_cycles')} onCreate={(b) => run(() => api.createLoadCycle(project.id, b))} />
        )}
        {activeTab === 'deliverables' && (
          <DeliverablesTab
            commentsCfg={cm('deliverable')}
            importer={importer('deliverables')}
            rows={trash ? trashed.deliverables : deliverables}
            allRows={deliverables}
            canWrite={can('deliverables.write')}
            onEdit={edit(api.updateDeliverable)}
            actions={actionsFor('deliverables')}
            onCreate={(b) => run(() => api.createDeliverable(project.id, { ...b }))}
          />
        )}
        {activeTab === 'systems' && (
          // Zwei Listen: Systeme (Kopf) oben, System Details (SID + Client) darunter
          <div style={{ ...GRID_AREA, overflowY: 'auto', gap: '1.5rem' }}>
            <section style={STACKED_SECTION}>
              <Title level="H4">{t('tab.systems')}</Title>
              <SystemsTab commentsCfg={cm('system')} importer={importer('systems')} systems={trash ? trashed.systems : systems} canWrite={can('systems.write')} onEdit={edit(api.updateSystem)} actions={actionsFor('systems')} onCreate={(b) => run(() => api.createSystem(project.id, b))} />
            </section>
            <section style={STACKED_SECTION}>
              <Title level="H4">{t('sysd.title')}</Title>
              <SystemDetailsTab
                commentsCfg={cm('system_detail')}
                importer={importer('system_details')}
                rows={trash ? trashed.systemDetails : systemDetails}
                systems={systems}
                canWrite={can('systems.write')}
                onEdit={edit(api.updateSystemDetail)}
                actions={actionsFor('system_details')}
                onCreate={(b) => run(() => api.createSystemDetail(project.id, b))}
              />
            </section>
          </div>
        )}
      </div>
    </>
  );
}

function WavesTab({ waves, canWrite, onEdit, actions, onCreate, importer, commentsCfg }: { importer?: ReactNode; commentsCfg?: GridComments; waves: Wave[]; canWrite: boolean; onEdit: EditFn; actions: RowActions; onCreate: (b: { wave_id: string; sequence_no: number; name: string; planned_golive?: string }) => Promise<boolean> }) {
  const { t } = useI18n();
  const { keys, label } = useLookups();
  const [waveId, setWaveId] = useState('');
  const idError = useIdCheck('wave_id')(waveId);
  const [no, setNo] = useState('');
  const [name, setName] = useState('');
  const [golive, setGolive] = useState('');
  const columns = useMemo<GridColumn<Wave>[]>(
    () => [
      { field: 'wave_id', headerName: t('waves.id'), editor: 'upper', maxWidth: 160 },
      { field: 'sequence_no', headerName: t('waves.no'), editor: 'number', maxWidth: 110 },
      { field: 'name', headerName: t('waves.name'), editor: 'text', minWidth: 220 },
      { field: 'scope_description', headerName: t('waves.scopeDescription'), editor: 'text', minWidth: 240 },
      { field: 'planned_golive', headerName: t('waves.golive'), editor: 'date' },
      { field: 'actual_golive', headerName: t('waves.actualGolive'), editor: 'date' },
      { field: 'status_key', headerName: t('waves.status'), editor: { options: keys('wave_status') }, format: (v) => label('wave_status', v as string) },
    ],
    [t, keys, label],
  );
  const submit = async (e: FormEvent) => {
    e.preventDefault();
    const ok = await onCreate({ wave_id: waveId, sequence_no: Number(no), name, ...(golive ? { planned_golive: golive } : {}) });
    if (ok) {
      setWaveId('');
      setNo('');
      setName('');
      setGolive('');
    }
  };
  return (
    <>
      {canWrite && !actions.trash && (
      <form onSubmit={submit} className="toolbar panel">
        <IdInput kind="wave_id" placeholder={t('waves.id')} value={waveId} onChange={setWaveId} />
        <Input required type="Number" placeholder={t('waves.no')} value={no} onInput={(e) => setNo(inputValue(e))} style={{ width: 90 }} />
        <Input required placeholder={t('waves.name')} value={name} onInput={(e) => setName(inputValue(e))} style={{ minWidth: 260 }} />
        <DateField placeholder={t('waves.golive')} value={golive} onChange={setGolive} width={230} />
        <Button design="Emphasized" type="Submit" disabled={Boolean(idError)}>
          {t('waves.add')}
        </Button>
        {importer}
      </form>
      )}
      {waves.length === 0 && <p>{t('waves.none')}</p>}
      <FioriGrid rows={waves} columns={columns} {...gridActions(canWrite, actions)} onCellEdit={(row, field, value) => fieldEdit(row, field, value, onEdit)} getRowId={(r) => r.id} exportName="waves" comments={commentsCfg} />
    </>
  );
}

function SitesTab({ sites, canWrite, onEdit, actions, onCreate, importer, commentsCfg }: { importer?: ReactNode; commentsCfg?: GridComments; sites: Site[]; canWrite: boolean; onEdit: EditFn; actions: RowActions; onCreate: (b: { site_id: string; site_name: string; country_code: string; unit_level: string }) => Promise<boolean> }) {
  const { t } = useI18n();
  const [id, setId] = useState('');
  const idError = useIdCheck('site_id')(id);
  const [name, setName] = useState('');
  const [country, setCountry] = useState('');
  const [level, setLevel] = useState('site');
  const { keys, label } = useLookups();
  const columns = useMemo<GridColumn<Site>[]>(
    () => [
      { field: 'site_id', headerName: t('sites.id'), editor: 'upper', maxWidth: 150 },
      { field: 'site_name', headerName: t('sites.name'), editor: 'text', minWidth: 200 },
      { field: 'country_code', headerName: t('sites.country'), editor: 'text', maxWidth: 130 },
      { field: 'unit_level', headerName: t('sites.level'), editor: { options: keys('unit_level') }, format: (v) => label('unit_level', v as string) },
      { field: 'note', headerName: t('common.note'), editor: 'longtext', minWidth: 220 },
    ],
    [t, keys, label],
  );
  const submit = async (e: FormEvent) => {
    e.preventDefault();
    const ok = await onCreate({ site_id: id, site_name: name, country_code: country, unit_level: level });
    if (ok) {
      setId('');
      setName('');
      setCountry('');
    }
  };
  return (
    <>
      {canWrite && !actions.trash && (
      <form onSubmit={submit} className="toolbar panel">
        <IdInput kind="site_id" placeholder={t('sites.id')} value={id} onChange={setId} width={140} />
        <Input required placeholder={t('sites.name')} value={name} onInput={(e) => setName(inputValue(e))} style={{ minWidth: 240 }} />
        <Input required maxlength={2} placeholder={t('sites.country')} value={country} onInput={(e) => setCountry(inputValue(e))} style={{ width: 100 }} />
        <Select style={{ width: '9rem' }} accessibleName={t('sites.level')} onChange={(e) => setLevel(optionValue(e))}>
          {keys('unit_level').map((k) => (
            <Option key={k} value={k} selected={level === k}>
              {label('unit_level', k)}
            </Option>
          ))}
        </Select>
        <Button design="Emphasized" type="Submit" disabled={Boolean(idError)}>
          {t('sites.add')}
        </Button>
        {importer}
      </form>
      )}
      {sites.length === 0 && <p>{t('sites.none')}</p>}
      <FioriGrid rows={sites} columns={columns} {...gridActions(canWrite, actions)} onCellEdit={(row, field, value) => fieldEdit(row, field, value, onEdit)} getRowId={(r) => r.id} exportName="sites" comments={commentsCfg} />
    </>
  );
}

function SystemsTab({ systems, canWrite, onEdit, actions, onCreate, importer, commentsCfg }: { importer?: ReactNode; commentsCfg?: GridComments; systems: SystemRow[]; canWrite: boolean; onEdit: EditFn; actions: RowActions; onCreate: (b: { system_id: string; system_name: string; system_type: SystemRow['system_type'] }) => Promise<boolean> }) {
  const { t } = useI18n();
  const [id, setId] = useState('');
  const idError = useIdCheck('system_id')(id);
  const [name, setName] = useState('');
  const [type, setType] = useState('source');
  const { keys, label } = useLookups();
  const columns = useMemo<GridColumn<SystemRow>[]>(
    () => [
      { field: 'system_id', headerName: t('systems.id'), editor: 'upper', maxWidth: 150 },
      { field: 'system_name', headerName: t('systems.name'), editor: 'text', minWidth: 200 },
      { field: 'system_type', headerName: t('systems.type'), editor: { options: keys('system_type') }, format: (v) => label('system_type', v as string) },
    ],
    [t, keys, label],
  );
  const submit = async (e: FormEvent) => {
    e.preventDefault();
    const ok = await onCreate({ system_id: id, system_name: name, system_type: type });
    if (ok) {
      setId('');
      setName('');
    }
  };
  return (
    <>
      {canWrite && !actions.trash && (
      <form onSubmit={submit} className="toolbar panel">
        <IdInput kind="system_id" placeholder={t('systems.id')} value={id} onChange={setId} width={140} />
        <Input required placeholder={t('systems.name')} value={name} onInput={(e) => setName(inputValue(e))} style={{ minWidth: 240 }} />
        <Select style={{ width: '10rem' }} accessibleName={t('systems.type')} onChange={(e) => setType(optionValue(e))}>
          {keys('system_type').map((k) => (
            <Option key={k} value={k} selected={type === k}>
              {label('system_type', k)}
            </Option>
          ))}
        </Select>
        <Button design="Emphasized" type="Submit" disabled={Boolean(idError)}>
          {t('systems.add')}
        </Button>
        {importer}
      </form>
      )}
      {systems.length === 0 && <p>{t('systems.none')}</p>}
      <FioriGrid rows={systems} columns={columns} {...gridActions(canWrite, actions)} onCellEdit={(row, field, value) => fieldEdit(row, field, value, onEdit)} getRowId={(r) => r.id} exportName="systems" comments={commentsCfg} />
    </>
  );
}

function CheckList<T extends { id: string }>({ title, items, label, selected, onChange }: { title: string; items: T[]; label: (i: T) => string; selected: string[]; onChange: (ids: string[]) => void }) {
  const { t } = useI18n();
  return (
    <div style={{ minWidth: 220, maxHeight: 220, overflow: 'auto' }}>
      <strong>{title}</strong>{' '}
      <Button design="Transparent" onClick={() => onChange(selected.length === items.length ? [] : items.map((i) => i.id))}>
        {t('scope.allNone')}
      </Button>
      {items.map((i) => (
        <div key={i.id}>
          <CheckBox
            text={label(i)}
            checked={selected.includes(i.id)}
            onChange={(e) => {
              const on = checkedValue(e);
              onChange(on ? [...selected.filter((s) => s !== i.id), i.id] : selected.filter((s) => s !== i.id));
            }}
          />
        </div>
      ))}
    </div>
  );
}

function ScopeTab({ project, waves, objects, sites, systems, waveFilter, canWrite, actions, onError, commentsCfg }: { commentsCfg?: GridComments; project: Project; waves: Wave[]; objects: MigrationObject[]; sites: Site[]; systems: SystemRow[]; waveFilter: string; canWrite: boolean; actions: RowActions; onError: (m: string | null) => void }) {
  const { t } = useI18n();
  const [targetWave, setTargetWave] = useState('');
  const [rows, setRows] = useState<ScopeRow[]>([]);
  const [selObjects, setSelObjects] = useState<string[]>([]);
  const [selSites, setSelSites] = useState<string[]>([]);
  const [selSystems, setSelSystems] = useState<string[]>([]);
  const [info, setInfo] = useState<string | null>(null);
  const [showGenerate, setShowGenerate] = useState(false);

  const { keys: lookupKeys, label: scopeLabel } = useLookups();
  // Quellsysteme: Typ wie '%source%' (auch Source and Target)
  const sourceSystems = systemsWithRole(systems, 'source', (k) => scopeLabel('system_type', k));
  const scopeKeys = useMemo(() => lookupKeys('scope_value'), [lookupKeys]);
  // Ziel fuer neue Zeilen: eigene Wahl, sonst die Vorauswahl oben, sonst die erste Welle
  const generateWave = targetWave || waveFilter || waves[0]?.id || '';
  const visibleRows = useMemo(() => (waveFilter ? rows.filter((r) => r.wave_id === waveFilter) : rows), [rows, waveFilter]);

  const columns = useMemo<GridColumn<ScopeRow>[]>(
    () => [
      { field: 'wave_key', headerName: t('common.wave'), width: 260, minWidth: 200, format: (_v, r) => `${r.wave_key} ${r.wave_name}` },
      { field: 'object_id', headerName: t('scope.object'), width: 180, minWidth: 150 },
      { field: 'object_name', headerName: t('scope.objectName'), minWidth: 170 },
      { field: 'site_id', headerName: t('scope.site'), maxWidth: 130 },
      { field: 'site_name', headerName: t('scope.siteName'), minWidth: 150 },
      { field: 'system_id', headerName: t('scope.source'), maxWidth: 140 },
      {
        field: 'scope',
        headerName: t('scope.scope'),
        editor: { options: scopeKeys },
        format: (v) => scopeLabel('scope_value', v as string),
        maxWidth: 140,
        cellStyle: (v) => scopeStyle(v as string, scopeLabel('scope_value', v as string)),
      },
      {
        field: 'volume',
        headerName: t('scope.volume'),
        editor: 'number',
        align: 'end',
        maxWidth: 150,
        valueGetter: (r) => (r.volume == null ? null : Number(r.volume)),
        valueSetter: (r, v) => ({ ...r, volume: v === null || v === undefined || v === '' ? null : String(Math.trunc(Number(v))) }),
        format: (v) => (v == null ? '' : Number(v).toLocaleString('de-CH')),
      },
      { field: 'note', headerName: t('common.note'), editor: 'longtext', minWidth: 220 },
    ],
    [t, scopeKeys, scopeLabel],
  );

  const load = useCallback(async () => {
    try {
      setRows(await api.listScope(project.id, undefined, actions.trash));
      onError(null);
    } catch (e) {
      onError((e as Error).message);
    }
  }, [project.id, onError, actions.trash]);

  useEffect(() => {
    void load();
  }, [load]);

  const generate = async () => {
    try {
      const res = await api.generateScope(project.id, {
        wave_id: generateWave,
        migration_object_ids: selObjects,
        site_ref_ids: selSites,
        source_system_ids: selSystems,
      });
      setInfo(t('scope.created', { created: res.created, existing: res.requested - res.created }));
      await load();
    } catch (e) {
      onError((e as Error).message);
    }
  };

  /** Scope-Zeilen: Aktionen wirken auf die eigene, lokal geladene Liste (Papierkorb-Ansicht = eigene Abfrage). */
  const scopeActions: RowActions = {
    ...actions,
    archive: (id) => void scopeAct(() => api.archiveStructure(project.id, 'scope', id, 'archive')),
    restore: (id) => void scopeAct(() => api.archiveStructure(project.id, 'scope', id, 'restore')),
    remove: (id) => void scopeAct(() => api.deleteStructure(project.id, 'scope', id)),
  };
  const scopeAct = async (fn: () => Promise<unknown>) => {
    try {
      await fn();
      onError(null);
    } catch (e) {
      onError((e as Error).message);
    }
    await load();
  };

  /** Zellaenderung speichern; bei Fehler Meldung zeigen und Stand neu laden. */
  const onCellEdit = async (row: ScopeRow, field: string) => {
    const patch: { scope?: ScopeValue; volume?: number | null; note?: string | null } =
      field === 'scope' ? { scope: row.scope } : field === 'note' ? { note: row.note || null } : { volume: row.volume === null ? null : Number(row.volume) };
    try {
      await api.updateScope(project.id, row.id, patch);
      onError(null);
    } catch (e) {
      onError((e as Error).message);
      await load();
    }
  };

  if (waves.length === 0 || objects.length === 0 || sites.length === 0 || sourceSystems.length === 0) {
    return (
      <MessageStrip design="Information" hideCloseButton>
        {t('scope.requirements')}
      </MessageStrip>
    );
  }

  return (
    <>
      <div className="toolbar">
        <span style={{ color: 'var(--sapContent_LabelColor, #556b82)' }}>{canWrite ? t('scope.editHint') : t('auth.readOnly')}</span>
        {canWrite && !actions.trash && (
          <span style={{ marginLeft: 'auto', display: 'flex', gap: '0.5rem' }}>
            <StructureImport projectId={project.id} kind="scope" onImported={() => void load()} />
            <Button design="Default" onClick={() => setShowGenerate((v) => !v)}>
              {t('scope.generate')}
            </Button>
          </span>
        )}
      </div>

      {canWrite && !actions.trash && showGenerate && (
        <div className="panel">
          <Title level="H5">{t('scope.generateTitle')}</Title>
          <p>{t('scope.generateHint')}</p>
          <div className="toolbar" style={{ marginBottom: '0.5rem' }}>
            <Label showColon>{t('scope.forWave')}</Label>
            <Select style={{ minWidth: '14rem' }} onChange={(e) => setTargetWave(optionValue(e))}>
              {waves.map((w) => (
                <Option key={w.id} value={w.id} selected={generateWave === w.id}>
                  {w.wave_id} – {w.name}
                </Option>
              ))}
            </Select>
          </div>
          <div style={{ display: 'flex', gap: '1.5rem', flexWrap: 'wrap' }}>
            <CheckList title={t('scope.objects')} items={objects} label={(o) => `${o.object_id} ${o.object_name}`} selected={selObjects} onChange={setSelObjects} />
            <CheckList title={t('scope.sites')} items={sites} label={(s) => `${s.site_id} ${s.site_name}`} selected={selSites} onChange={setSelSites} />
            <CheckList title={t('scope.sources')} items={sourceSystems} label={(s) => `${s.system_id} ${s.system_name}`} selected={selSystems} onChange={setSelSystems} />
          </div>
          <p>
            <Button design="Emphasized" onClick={() => void generate()} disabled={!selObjects.length || !selSites.length || !selSystems.length}>
              {t('scope.generate')}
            </Button>{' '}
            {info}
          </p>
        </div>
      )}

      <FioriGrid rows={visibleRows} columns={columns} getRowId={(r) => r.id} {...gridActions(canWrite, scopeActions)} onCellEdit={(row, field) => void onCellEdit(row, field)} exportName="scope" comments={commentsCfg} />
    </>
  );
}

/** Standardwerte fuer neue Mitglieder: gueltig ab heute, ohne Ende (9999-12-31). */
const OPEN_END = '9999-12-31';
function todayIso(): string {
  const d = new Date();
  const p = (n: number) => String(n).padStart(2, '0');
  return `${d.getFullYear()}-${p(d.getMonth() + 1)}-${p(d.getDate())}`;
}

function MembersTab({ project, canManage, onError, commentsCfg }: { commentsCfg?: GridComments; project: Project; canManage: boolean; onError: (m: string | null) => void }) {
  const { t } = useI18n();
  const [members, setMembers] = useState<Member[]>([]);
  const [objectRoles, setObjectRoles] = useState<ObjectRole[]>([]);
  const [options, setOptions] = useState<MemberOptions>({ users: [], roles: [] });
  const [userId, setUserId] = useState('');
  const [roleId, setRoleId] = useState('');
  const [from, setFrom] = useState(todayIso);
  const [to, setTo] = useState(OPEN_END);

  const load = useCallback(async () => {
    try {
      setMembers(await api.listMembers(project.id));
      if (canManage) setOptions(await api.memberOptions(project.id));
      onError(null);
    } catch (e) {
      onError((e as Error).message);
    }
  }, [project.id, canManage, onError]);

  useEffect(() => {
    void load();
  }, [load]);

  const remove = useCallback(
    async (id: string) => {
      try {
        await api.removeMember(project.id, id);
        await load();
      } catch (e) {
        onError((e as Error).message);
      }
    },
    [project.id, load, onError],
  );

  const columns = useMemo<GridColumn<Member>[]>(
    () => [
      { field: 'display_name', headerName: t('members.user'), minWidth: 220 },
      { field: 'email', headerName: t('members.email'), minWidth: 200 },
      { field: 'organisation', headerName: t('members.organisation') },
      { field: 'role_name', headerName: t('members.role'), ...(canManage ? { editor: { options: options.roles.map((r) => r.name) } } : {}) },
      { field: 'valid_from', headerName: t('members.from'), ...(canManage ? { editor: 'date' as const } : {}) },
      { field: 'valid_to', headerName: t('members.to'), ...(canManage ? { editor: 'date' as const } : {}) },
      { field: 'note', headerName: t('common.note'), minWidth: 220, ...(canManage ? { editor: 'longtext' as const } : {}) },
      ...(canManage
        ? [
            {
              field: 'remove',
              headerName: '',
              maxWidth: 140,
              render: (row: Member) => (
                <Button design="Transparent" onClick={() => void remove(row.id)}>
                  {t('members.remove')}
                </Button>
              ),
            } satisfies GridColumn<Member>,
          ]
        : []),
    ],
    [t, canManage, remove, options.roles],
  );

  const onCellEdit = async (row: Member, field: string, value: unknown) => {
    if (field !== 'valid_from' && field !== 'valid_to' && field !== 'role_name' && field !== 'note') return;
    try {
      const patch = field === 'role_name' ? { role_id: options.roles.find((r) => r.name === value)?.id } : { [field]: value === '' ? null : value };
      await api.updateMember(project.id, row.id, patch);
      onError(null);
    } catch (err) {
      onError((err as Error).message);
    }
    await load();
  };

  const submit = async (e: FormEvent) => {
    e.preventDefault();
    try {
      await api.addMember(project.id, { user_id: userId, role_id: roleId, ...(from ? { valid_from: from } : {}), ...(to ? { valid_to: to } : {}) });
      setUserId('');
      setRoleId('');
      setFrom(todayIso());
      setTo(OPEN_END);
      await load();
    } catch (err) {
      onError((err as Error).message);
    }
  };

  return (
    <>
      {canManage && (
        <form onSubmit={submit} className="toolbar panel">
          <Select style={{ minWidth: '16rem' }} onChange={(e) => setUserId(optionValue(e))}>
            <Option value="" selected={userId === ''}>
              {t('members.selectUser')}
            </Option>
            {options.users.map((u) => (
              <Option key={u.id} value={u.id} selected={userId === u.id}>
                {u.display_name} – {u.organisation}
              </Option>
            ))}
          </Select>
          <Select style={{ minWidth: '14rem' }} onChange={(e) => setRoleId(optionValue(e))}>
            <Option value="" selected={roleId === ''}>
              {t('members.selectRole')}
            </Option>
            {options.roles.map((r) => (
              <Option key={r.id} value={r.id} selected={roleId === r.id}>
                {r.name} {r.external_allowed ? t('members.externalRole') : ''}
              </Option>
            ))}
          </Select>
          <DateField placeholder={t('members.from')} value={from} onChange={setFrom} />
          <DateField placeholder={t('members.to')} value={to} onChange={setTo} />
          <Button design="Emphasized" type="Submit" disabled={!userId || !roleId}>
            {t('members.add')}
          </Button>
        </form>
      )}
      {members.length === 0 && <p>{t('members.none')}</p>}
      <FioriGrid rows={members} columns={columns} getRowId={(r) => r.id} onCellEdit={(row, field, value) => void onCellEdit(row, field, value)} exportName="members" comments={commentsCfg} />
    </>
  );
}
