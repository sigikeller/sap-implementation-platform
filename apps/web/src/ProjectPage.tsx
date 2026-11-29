import { FormEvent, useCallback, useEffect, useMemo, useState } from 'react';
import type { CellValueChangedEvent } from 'ag-grid-community';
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
import { api, MigrationObject, Project, ScopeRow, ScopeValue, Site, SystemRow, Wave } from './api';
import { ColDef, DataGrid } from './DataGrid';
import { TextKey, useI18n } from './i18n';
import { useSettings, matchesPattern } from './settings';
import { checkedValue, inputValue, optionValue } from './ui5';

type TabKey = 'scope' | 'waves' | 'objects' | 'sites' | 'systems';
const TABS: { key: TabKey; label: TextKey }[] = [
  { key: 'scope', label: 'tab.scope' },
  { key: 'waves', label: 'tab.waves' },
  { key: 'objects', label: 'tab.objects' },
  { key: 'sites', label: 'tab.sites' },
  { key: 'systems', label: 'tab.systems' },
];

type EditFn = (id: string, patch: Record<string, unknown>) => Promise<void>;

/** Leere Eingabe in optionalen Feldern bedeutet "leeren" (null). */
function cellEdit<T extends { id: string }>(e: CellValueChangedEvent<T>, onEdit: EditFn) {
  const field = e.colDef.field;
  if (!e.data || !field) return;
  const value = e.newValue === '' || e.newValue === undefined ? null : e.newValue;
  void onEdit(e.data.id, { [field]: value });
}

/** Vorauswahl der Welle je Projekt merken (nur Komfort, kein Fachwert). */
const waveKey = (projectId: string) => `ui.wave.${projectId}`;
function storedWave(projectId: string): string {
  try {
    return localStorage.getItem(waveKey(projectId)) ?? '';
  } catch {
    return '';
  }
}

const GRID_AREA = { flex: 1, minHeight: 0, display: 'flex', flexDirection: 'column', gap: '0.5rem' } as const;

export function ProjectPage({ project, onBack }: { project: Project; onBack: () => void }) {
  const { t } = useI18n();
  const [tab, setTab] = useState<TabKey>('scope');
  const [waves, setWaves] = useState<Wave[]>([]);
  const [objects, setObjects] = useState<MigrationObject[]>([]);
  const [sites, setSites] = useState<Site[]>([]);
  const [systems, setSystems] = useState<SystemRow[]>([]);
  const [error, setError] = useState<string | null>(null);
  const [waveFilter, setWaveFilterState] = useState<string>(() => storedWave(project.id));

  const setWaveFilter = (id: string) => {
    setWaveFilterState(id);
    try {
      localStorage.setItem(waveKey(project.id), id);
    } catch {
      /* ignorieren */
    }
  };

  const reload = useCallback(async () => {
    try {
      const [w, o, s, y] = await Promise.all([
        api.listWaves(project.id),
        api.listObjects(project.id),
        api.listSites(project.id),
        api.listSystems(project.id),
      ]);
      setWaves(w);
      setObjects(o);
      setSites(s);
      setSystems(y);
      setError(null);
    } catch (e) {
      setError((e as Error).message);
    }
  }, [project.id]);

  useEffect(() => {
    void reload();
  }, [reload]);

  // Gemerkte Welle gibt es evtl. nicht mehr: dann auf "Alle" zurueck
  const activeWaveFilter = waves.some((w) => w.id === waveFilter) ? waveFilter : '';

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

  /** Speichert eine Zelländerung; bei Fehler Meldung zeigen und den Serverstand neu laden. */
  const edit =
    (update: (projectId: string, id: string, patch: Record<string, unknown>) => Promise<unknown>): EditFn =>
    async (id, patch) => {
      try {
        await update(project.id, id, patch);
        setError(null);
      } catch (e) {
        setError((e as Error).message);
      }
      await reload();
    };

  return (
    <>
      <div className="toolbar">
        <Button design="Transparent" onClick={onBack}>
          {t('common.allProjects')}
        </Button>
        <Title level="H2" style={{ marginRight: 'auto' }}>
          {project.code} – {project.name}
        </Title>
        <Label showColon for="wave-filter">
          {t('common.wave')}
        </Label>
        <Select id="wave-filter" style={{ minWidth: '14rem' }} onChange={(e) => setWaveFilter(optionValue(e))}>
          <Option value="" selected={activeWaveFilter === ''}>
            {t('common.allWaves')}
          </Option>
          {waves.map((w) => (
            <Option key={w.id} value={w.id} selected={activeWaveFilter === w.id}>
              {w.wave_id} – {w.name}
            </Option>
          ))}
        </Select>
      </div>

      <TabContainer onTabSelect={(e) => setTab((e.detail.tab as unknown as HTMLElement).dataset.key as TabKey)}>
        {TABS.map((x) => (
          <Tab key={x.key} text={t(x.label)} data-key={x.key} selected={tab === x.key} />
        ))}
      </TabContainer>

      {error && (
        <MessageStrip design="Negative" onClose={() => setError(null)}>
          {error}
        </MessageStrip>
      )}

      <div style={GRID_AREA}>
        {tab === 'scope' && (
          <ScopeTab project={project} waves={waves} objects={objects} sites={sites} systems={systems} waveFilter={activeWaveFilter} onError={setError} />
        )}
        {tab === 'waves' && <WavesTab waves={waves} onEdit={edit(api.updateWave)} onCreate={(b) => run(() => api.createWave(project.id, b))} />}
        {tab === 'objects' && <ObjectsTab objects={objects} onEdit={edit(api.updateObject)} onCreate={(b) => run(() => api.createObject(project.id, b))} />}
        {tab === 'sites' && <SitesTab sites={sites} onEdit={edit(api.updateSite)} onCreate={(b) => run(() => api.createSite(project.id, b))} />}
        {tab === 'systems' && <SystemsTab systems={systems} onEdit={edit(api.updateSystem)} onCreate={(b) => run(() => api.createSystem(project.id, b))} />}
      </div>
    </>
  );
}

function WavesTab({ waves, onEdit, onCreate }: { waves: Wave[]; onEdit: EditFn; onCreate: (b: { wave_id: string; sequence_no: number; name: string; planned_golive?: string }) => Promise<boolean> }) {
  const { t } = useI18n();
  const { settings } = useSettings();
  const idPattern = settings.id_patterns.wave_id;
  const [waveId, setWaveId] = useState('');
  const idBad = waveId !== '' && !matchesPattern(idPattern, waveId);
  const [no, setNo] = useState('');
  const [name, setName] = useState('');
  const [golive, setGolive] = useState('');
  const columns = useMemo<ColDef<Wave>[]>(
    () => [
      { field: 'wave_id', headerName: t('waves.id'), editable: true, maxWidth: 160 },
      { field: 'sequence_no', headerName: t('waves.no'), filter: 'agNumberColumnFilter', cellDataType: 'number', editable: true, maxWidth: 110 },
      { field: 'name', headerName: t('waves.name'), editable: true, minWidth: 220 },
      { field: 'planned_golive', headerName: t('waves.golive'), editable: true },
      { field: 'status_key', headerName: t('waves.status') },
    ],
    [t],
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
      <form onSubmit={submit} className="toolbar panel">
        <Input
          required
          maxlength={20}
          placeholder={t('waves.id')}
          value={waveId}
          onInput={(e) => setWaveId(inputValue(e))}
          valueState={idBad ? 'Negative' : 'None'}
          valueStateMessage={<div>{t('waves.idInvalid', { pattern: idPattern ?? '' })}</div>}
          style={{ width: 150 }}
        />
        <Input required type="Number" placeholder={t('waves.no')} value={no} onInput={(e) => setNo(inputValue(e))} style={{ width: 90 }} />
        <Input required placeholder={t('waves.name')} value={name} onInput={(e) => setName(inputValue(e))} style={{ minWidth: 260 }} />
        <Input placeholder={t('waves.golive')} value={golive} onInput={(e) => setGolive(inputValue(e))} style={{ width: 230 }} />
        <Button design="Emphasized" type="Submit" disabled={idBad}>
          {t('waves.add')}
        </Button>
      </form>
      {waves.length === 0 && <p>{t('waves.none')}</p>}
      <DataGrid rows={waves} columns={columns} onCellValueChanged={(e) => cellEdit(e, onEdit)} getRowId={(r) => r.id} exportName="waves" />
    </>
  );
}

function ObjectsTab({ objects, onEdit, onCreate }: { objects: MigrationObject[]; onEdit: EditFn; onCreate: (b: { object_id: string; object_name: string; object_description?: string }) => Promise<boolean> }) {
  const { t } = useI18n();
  const [id, setId] = useState('');
  const [name, setName] = useState('');
  const [desc, setDesc] = useState('');
  const columns = useMemo<ColDef<MigrationObject>[]>(
    () => [
      { field: 'object_id', headerName: t('objects.id'), editable: true, maxWidth: 140 },
      { field: 'object_name', headerName: t('objects.name'), editable: true, minWidth: 200 },
      { field: 'object_description', headerName: t('objects.description'), editable: true, minWidth: 240 },
      { field: 'status_key', headerName: t('objects.status') },
    ],
    [t],
  );
  const submit = async (e: FormEvent) => {
    e.preventDefault();
    const ok = await onCreate({ object_id: id, object_name: name, ...(desc ? { object_description: desc } : {}) });
    if (ok) {
      setId('');
      setName('');
      setDesc('');
    }
  };
  return (
    <>
      <form onSubmit={submit} className="toolbar panel">
        <Input required maxlength={10} placeholder={t('objects.id')} value={id} onInput={(e) => setId(inputValue(e))} style={{ width: 130 }} />
        <Input required placeholder={t('objects.name')} value={name} onInput={(e) => setName(inputValue(e))} style={{ minWidth: 240 }} />
        <Input placeholder={t('objects.description')} value={desc} onInput={(e) => setDesc(inputValue(e))} style={{ minWidth: 260 }} />
        <Button design="Emphasized" type="Submit">
          {t('objects.add')}
        </Button>
      </form>
      {objects.length === 0 && <p>{t('objects.none')}</p>}
      <DataGrid rows={objects} columns={columns} onCellValueChanged={(e) => cellEdit(e, onEdit)} getRowId={(r) => r.id} exportName="migration-objects" />
    </>
  );
}

function SitesTab({ sites, onEdit, onCreate }: { sites: Site[]; onEdit: EditFn; onCreate: (b: { site_id: string; site_name: string; country_code: string; unit_level: 'country' | 'site' }) => Promise<boolean> }) {
  const { t } = useI18n();
  const [id, setId] = useState('');
  const [name, setName] = useState('');
  const [country, setCountry] = useState('');
  const [level, setLevel] = useState<'country' | 'site'>('site');
  const columns = useMemo<ColDef<Site>[]>(
    () => [
      { field: 'site_id', headerName: t('sites.id'), editable: true, maxWidth: 150 },
      { field: 'site_name', headerName: t('sites.name'), editable: true, minWidth: 200 },
      { field: 'country_code', headerName: t('sites.country'), editable: true, maxWidth: 130 },
      { field: 'unit_level', headerName: t('sites.level'), editable: true, cellEditor: 'agSelectCellEditor', cellEditorParams: { values: ['site', 'country'] } },
    ],
    [t],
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
      <form onSubmit={submit} className="toolbar panel">
        <Input required maxlength={10} placeholder={t('sites.id')} value={id} onInput={(e) => setId(inputValue(e))} style={{ width: 130 }} />
        <Input required placeholder={t('sites.name')} value={name} onInput={(e) => setName(inputValue(e))} style={{ minWidth: 240 }} />
        <Input required maxlength={2} placeholder={t('sites.country')} value={country} onInput={(e) => setCountry(inputValue(e))} style={{ width: 100 }} />
        <Select style={{ width: '9rem' }} onChange={(e) => setLevel(optionValue(e) as 'country' | 'site')}>
          <Option value="site" selected={level === 'site'}>
            {t('sites.levelSite')}
          </Option>
          <Option value="country" selected={level === 'country'}>
            {t('sites.levelCountry')}
          </Option>
        </Select>
        <Button design="Emphasized" type="Submit">
          {t('sites.add')}
        </Button>
      </form>
      {sites.length === 0 && <p>{t('sites.none')}</p>}
      <DataGrid rows={sites} columns={columns} onCellValueChanged={(e) => cellEdit(e, onEdit)} getRowId={(r) => r.id} exportName="sites" />
    </>
  );
}

function SystemsTab({ systems, onEdit, onCreate }: { systems: SystemRow[]; onEdit: EditFn; onCreate: (b: { system_id: string; system_name: string; system_type: SystemRow['system_type'] }) => Promise<boolean> }) {
  const { t } = useI18n();
  const [id, setId] = useState('');
  const [name, setName] = useState('');
  const [type, setType] = useState<SystemRow['system_type']>('source');
  const columns = useMemo<ColDef<SystemRow>[]>(
    () => [
      { field: 'system_id', headerName: t('systems.id'), editable: true, maxWidth: 150 },
      { field: 'system_name', headerName: t('systems.name'), editable: true, minWidth: 200 },
      { field: 'system_type', headerName: t('systems.type'), editable: true, cellEditor: 'agSelectCellEditor', cellEditorParams: { values: ['source', 'target', 'staging', 'other'] } },
    ],
    [t],
  );
  const submit = async (e: FormEvent) => {
    e.preventDefault();
    const ok = await onCreate({ system_id: id, system_name: name, system_type: type });
    if (ok) {
      setId('');
      setName('');
    }
  };
  const typeOptions: { value: SystemRow['system_type']; label: TextKey }[] = [
    { value: 'source', label: 'systems.typeSource' },
    { value: 'target', label: 'systems.typeTarget' },
    { value: 'staging', label: 'systems.typeStaging' },
    { value: 'other', label: 'systems.typeOther' },
  ];
  return (
    <>
      <form onSubmit={submit} className="toolbar panel">
        <Input required maxlength={10} placeholder={t('systems.id')} value={id} onInput={(e) => setId(inputValue(e))} style={{ width: 130 }} />
        <Input required placeholder={t('systems.name')} value={name} onInput={(e) => setName(inputValue(e))} style={{ minWidth: 240 }} />
        <Select style={{ width: '10rem' }} onChange={(e) => setType(optionValue(e) as SystemRow['system_type'])}>
          {typeOptions.map((o) => (
            <Option key={o.value} value={o.value} selected={type === o.value}>
              {t(o.label)}
            </Option>
          ))}
        </Select>
        <Button design="Emphasized" type="Submit">
          {t('systems.add')}
        </Button>
      </form>
      {systems.length === 0 && <p>{t('systems.none')}</p>}
      <DataGrid rows={systems} columns={columns} onCellValueChanged={(e) => cellEdit(e, onEdit)} getRowId={(r) => r.id} exportName="systems" />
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

function ScopeTab({ project, waves, objects, sites, systems, waveFilter, onError }: { project: Project; waves: Wave[]; objects: MigrationObject[]; sites: Site[]; systems: SystemRow[]; waveFilter: string; onError: (m: string | null) => void }) {
  const { t } = useI18n();
  const [targetWave, setTargetWave] = useState('');
  const [rows, setRows] = useState<ScopeRow[]>([]);
  const [selObjects, setSelObjects] = useState<string[]>([]);
  const [selSites, setSelSites] = useState<string[]>([]);
  const [selSystems, setSelSystems] = useState<string[]>([]);
  const [info, setInfo] = useState<string | null>(null);
  const [showGenerate, setShowGenerate] = useState(false);

  const sourceSystems = systems.filter((s) => s.system_type === 'source');
  // Ziel fuer neue Zeilen: eigene Wahl, sonst die Vorauswahl oben, sonst die erste Welle
  const generateWave = targetWave || waveFilter || waves[0]?.id || '';
  const visibleRows = useMemo(() => (waveFilter ? rows.filter((r) => r.wave_id === waveFilter) : rows), [rows, waveFilter]);

  const columns = useMemo<ColDef<ScopeRow>[]>(
    () => [
      { field: 'wave_key', headerName: t('common.wave'), minWidth: 160, valueFormatter: (p) => (p.data ? `${p.data.wave_key} ${p.data.wave_name}` : '') },
      { field: 'object_id', headerName: t('scope.object'), maxWidth: 130 },
      { field: 'object_name', headerName: t('scope.objectName'), minWidth: 170 },
      { field: 'site_id', headerName: t('scope.site'), maxWidth: 130 },
      { field: 'site_name', headerName: t('scope.siteName'), minWidth: 150 },
      { field: 'system_id', headerName: t('scope.source'), maxWidth: 140 },
      {
        field: 'scope',
        headerName: t('scope.scope'),
        editable: true,
        cellEditor: 'agSelectCellEditor',
        cellEditorParams: { values: ['tbd', 'yes', 'no'] },
        maxWidth: 120,
        cellStyle: (p) => (p.value === 'yes' ? { background: '#e3f6e3' } : p.value === 'no' ? { background: '#f6e3e3' } : { background: '#fff6d6' }),
      },
      {
        colId: 'volume',
        headerName: t('scope.volume'),
        editable: true,
        filter: 'agNumberColumnFilter',
        type: 'rightAligned',
        maxWidth: 150,
        valueGetter: (p) => (p.data?.volume == null ? null : Number(p.data.volume)),
        valueSetter: (p) => {
          if (!p.data) return false;
          const raw = p.newValue;
          p.data.volume = raw === null || raw === undefined || raw === '' ? null : String(Math.trunc(Number(raw)));
          return true;
        },
        valueFormatter: (p) => (p.value == null ? '' : Number(p.value).toLocaleString('de-CH')),
      },
    ],
    [t],
  );

  const load = useCallback(async () => {
    try {
      setRows(await api.listScope(project.id));
      onError(null);
    } catch (e) {
      onError((e as Error).message);
    }
  }, [project.id, onError]);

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

  /** Zellaenderung speichern; bei Fehler Meldung zeigen und Stand neu laden. */
  const onCellValueChanged = async (event: CellValueChangedEvent<ScopeRow>) => {
    const row = event.data;
    if (!row) return;
    const patch: { scope?: ScopeValue; volume?: number | null } =
      event.colDef.field === 'scope' ? { scope: row.scope } : { volume: row.volume === null ? null : Number(row.volume) };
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
        <span style={{ color: 'var(--sapContent_LabelColor, #556b82)' }}>{t('scope.editHint')}</span>
        <Button design="Default" style={{ marginLeft: 'auto' }} onClick={() => setShowGenerate((v) => !v)}>
          {t('scope.generate')}
        </Button>
      </div>

      {showGenerate && (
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

      <DataGrid rows={visibleRows} columns={columns} getRowId={(r) => r.id} onCellValueChanged={(e) => void onCellValueChanged(e)} exportName="scope" />
    </>
  );
}
