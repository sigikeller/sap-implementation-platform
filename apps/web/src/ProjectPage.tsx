import { CSSProperties, FormEvent, useCallback, useEffect, useState } from 'react';
import type { CellValueChangedEvent } from 'ag-grid-community';
import { DataGrid, ColDef } from './DataGrid';
import { api, MigrationObject, Project, ScopeRow, ScopeValue, Site, SystemRow, Wave } from './api';

type Tab = 'scope' | 'waves' | 'objects' | 'sites' | 'systems';
const TABS: { key: Tab; label: string }[] = [
  { key: 'scope', label: 'Scope-Matrix' },
  { key: 'waves', label: 'Wellen' },
  { key: 'objects', label: 'Migrationsobjekte' },
  { key: 'sites', label: 'Standorte' },
  { key: 'systems', label: 'Systeme' },
];


const WAVE_COLS: ColDef<Wave>[] = [
  { field: 'sequence_no', headerName: 'Nr.', filter: 'agNumberColumnFilter', cellDataType: 'number', editable: true, maxWidth: 110 },
  { field: 'name', headerName: 'Name', editable: true, minWidth: 220 },
  { field: 'planned_golive', headerName: 'Go-live geplant (JJJJ-MM-TT)', editable: true },
  { field: 'status_key', headerName: 'Status' },
];
const OBJECT_COLS: ColDef<MigrationObject>[] = [
  { field: 'object_id', headerName: 'Objekt-ID', editable: true, maxWidth: 140 },
  { field: 'object_name', headerName: 'Name', editable: true, minWidth: 200 },
  { field: 'object_description', headerName: 'Beschreibung', editable: true, minWidth: 240 },
  { field: 'status_key', headerName: 'Status' },
];
const SITE_COLS: ColDef<Site>[] = [
  { field: 'site_id', headerName: 'Standort-ID', editable: true, maxWidth: 150 },
  { field: 'site_name', headerName: 'Name', editable: true, minWidth: 200 },
  { field: 'country_code', headerName: 'Land', editable: true, maxWidth: 120 },
  { field: 'unit_level', headerName: 'Ebene', editable: true, cellEditor: 'agSelectCellEditor', cellEditorParams: { values: ['site', 'country'] } },
];
const SYSTEM_COLS: ColDef<SystemRow>[] = [
  { field: 'system_id', headerName: 'System-ID', editable: true, maxWidth: 150 },
  { field: 'system_name', headerName: 'Name', editable: true, minWidth: 200 },
  { field: 'system_type', headerName: 'Typ', editable: true, cellEditor: 'agSelectCellEditor', cellEditorParams: { values: ['source', 'target', 'staging', 'other'] } },
];

/** Leere Eingabe in optionalen Feldern bedeutet "leeren" (null). */
function cellEdit<T extends { id: string }>(
  e: CellValueChangedEvent<T>,
  onEdit: (id: string, patch: Record<string, unknown>) => Promise<void>,
) {
  const field = e.colDef.field;
  if (!e.data || !field) return;
  const value = e.newValue === '' || e.newValue === undefined ? null : e.newValue;
  void onEdit(e.data.id, { [field]: value });
}

const formStyle: CSSProperties = { display: 'flex', gap: '0.5rem', flexWrap: 'wrap', margin: '1rem 0' };

export function ProjectPage({ project, onBack }: { project: Project; onBack: () => void }) {
  const [tab, setTab] = useState<Tab>('scope');
  const [waves, setWaves] = useState<Wave[]>([]);
  const [objects, setObjects] = useState<MigrationObject[]>([]);
  const [sites, setSites] = useState<Site[]>([]);
  const [systems, setSystems] = useState<SystemRow[]>([]);
  const [error, setError] = useState<string | null>(null);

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
    (update: (projectId: string, id: string, patch: Record<string, unknown>) => Promise<unknown>) =>
    async (id: string, patch: Record<string, unknown>): Promise<void> => {
      try {
        await update(project.id, id, patch);
        setError(null);
      } catch (e) {
        setError((e as Error).message);
      }
      await reload();
    };

  return (
    <div>
      <p>
        <button onClick={onBack}>← Alle Projekte</button>
      </p>
      <h2>
        {project.code} – {project.name}
      </h2>
      <nav style={{ display: 'flex', gap: '0.5rem', borderBottom: '2px solid #ccc', marginBottom: '1rem' }}>
        {TABS.map((t) => (
          <button
            key={t.key}
            onClick={() => setTab(t.key)}
            style={{ border: 'none', background: tab === t.key ? '#e6efff' : 'transparent', padding: '0.5rem 0.8rem', cursor: 'pointer', fontWeight: tab === t.key ? 700 : 400 }}
          >
            {t.label}
          </button>
        ))}
      </nav>
      {error && (
        <p role="alert" style={{ color: '#b00020' }}>
          {error}
        </p>
      )}
      {tab === 'scope' && <ScopeTab project={project} waves={waves} objects={objects} sites={sites} systems={systems} onError={setError} />}
      {tab === 'waves' && <WavesTab waves={waves} onEdit={edit(api.updateWave)} onCreate={(b) => run(() => api.createWave(project.id, b))} />}
      {tab === 'objects' && <ObjectsTab objects={objects} onEdit={edit(api.updateObject)} onCreate={(b) => run(() => api.createObject(project.id, b))} />}
      {tab === 'sites' && <SitesTab sites={sites} onEdit={edit(api.updateSite)} onCreate={(b) => run(() => api.createSite(project.id, b))} />}
      {tab === 'systems' && <SystemsTab systems={systems} onEdit={edit(api.updateSystem)} onCreate={(b) => run(() => api.createSystem(project.id, b))} />}
    </div>
  );
}

function WavesTab({ waves, onEdit, onCreate }: { waves: Wave[]; onEdit: (id: string, patch: Record<string, unknown>) => Promise<void>; onCreate: (b: { sequence_no: number; name: string; planned_golive?: string }) => Promise<boolean> }) {
  const [no, setNo] = useState('');
  const [name, setName] = useState('');
  const [golive, setGolive] = useState('');
  const submit = async (e: FormEvent) => {
    e.preventDefault();
    const ok = await onCreate({ sequence_no: Number(no), name, ...(golive ? { planned_golive: golive } : {}) });
    if (ok) {
      setNo('');
      setName('');
      setGolive('');
    }
  };
  return (
    <>
      <DataGrid rows={waves} columns={WAVE_COLS} onCellValueChanged={(e) => cellEdit(e, onEdit)} getRowId={(r) => r.id} exportName="wellen" height={Math.min(460, 140 + waves.length * 42)} />
      <form onSubmit={submit} style={formStyle}>
        <input required type="number" min={1} placeholder="Nr." value={no} onChange={(e) => setNo(e.target.value)} style={{ width: 70 }} />
        <input required placeholder="Name (z. B. Welle 1 Schweiz)" value={name} onChange={(e) => setName(e.target.value)} />
        <input type="date" value={golive} onChange={(e) => setGolive(e.target.value)} />
        <button type="submit">Welle anlegen</button>
      </form>
    </>
  );
}

function ObjectsTab({ objects, onEdit, onCreate }: { objects: MigrationObject[]; onEdit: (id: string, patch: Record<string, unknown>) => Promise<void>; onCreate: (b: { object_id: string; object_name: string; object_description?: string }) => Promise<boolean> }) {
  const [id, setId] = useState('');
  const [name, setName] = useState('');
  const [desc, setDesc] = useState('');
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
      <DataGrid rows={objects} columns={OBJECT_COLS} onCellValueChanged={(e) => cellEdit(e, onEdit)} getRowId={(r) => r.id} exportName="migrationsobjekte" />
      <form onSubmit={submit} style={formStyle}>
        <input required maxLength={10} placeholder="ID (z. B. GLA)" value={id} onChange={(e) => setId(e.target.value)} style={{ width: 110 }} />
        <input required placeholder="Name (z. B. G/L Account)" value={name} onChange={(e) => setName(e.target.value)} />
        <input placeholder="Beschreibung" value={desc} onChange={(e) => setDesc(e.target.value)} />
        <button type="submit">Objekt anlegen</button>
      </form>
    </>
  );
}

function SitesTab({ sites, onEdit, onCreate }: { sites: Site[]; onEdit: (id: string, patch: Record<string, unknown>) => Promise<void>; onCreate: (b: { site_id: string; site_name: string; country_code: string; unit_level: 'country' | 'site' }) => Promise<boolean> }) {
  const [id, setId] = useState('');
  const [name, setName] = useState('');
  const [country, setCountry] = useState('');
  const [level, setLevel] = useState<'country' | 'site'>('site');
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
      <DataGrid rows={sites} columns={SITE_COLS} onCellValueChanged={(e) => cellEdit(e, onEdit)} getRowId={(r) => r.id} exportName="standorte" />
      <form onSubmit={submit} style={formStyle}>
        <input required maxLength={10} placeholder="ID (z. B. CH01)" value={id} onChange={(e) => setId(e.target.value)} style={{ width: 110 }} />
        <input required placeholder="Name" value={name} onChange={(e) => setName(e.target.value)} />
        <input required maxLength={2} minLength={2} placeholder="Land (CH)" value={country} onChange={(e) => setCountry(e.target.value)} style={{ width: 80 }} />
        <select value={level} onChange={(e) => setLevel(e.target.value as 'country' | 'site')}>
          <option value="site">Standort</option>
          <option value="country">Land</option>
        </select>
        <button type="submit">Standort anlegen</button>
      </form>
    </>
  );
}

function SystemsTab({ systems, onEdit, onCreate }: { systems: SystemRow[]; onEdit: (id: string, patch: Record<string, unknown>) => Promise<void>; onCreate: (b: { system_id: string; system_name: string; system_type: SystemRow['system_type'] }) => Promise<boolean> }) {
  const [id, setId] = useState('');
  const [name, setName] = useState('');
  const [type, setType] = useState<SystemRow['system_type']>('source');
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
      <DataGrid rows={systems} columns={SYSTEM_COLS} onCellValueChanged={(e) => cellEdit(e, onEdit)} getRowId={(r) => r.id} exportName="systeme" />
      <form onSubmit={submit} style={formStyle}>
        <input required maxLength={10} placeholder="ID (z. B. ECC100)" value={id} onChange={(e) => setId(e.target.value)} style={{ width: 120 }} />
        <input required placeholder="Name" value={name} onChange={(e) => setName(e.target.value)} />
        <select value={type} onChange={(e) => setType(e.target.value as SystemRow['system_type'])}>
          <option value="source">Quelle (source)</option>
          <option value="target">Ziel (target)</option>
          <option value="staging">Staging</option>
          <option value="other">Sonstige</option>
        </select>
        <button type="submit">System anlegen</button>
      </form>
    </>
  );
}

function CheckList<T extends { id: string }>({ title, items, label, selected, onChange }: { title: string; items: T[]; label: (i: T) => string; selected: string[]; onChange: (ids: string[]) => void }) {
  const toggle = (id: string) => onChange(selected.includes(id) ? selected.filter((s) => s !== id) : [...selected, id]);
  return (
    <fieldset style={{ minWidth: 200 }}>
      <legend>{title}</legend>
      <button type="button" onClick={() => onChange(selected.length === items.length ? [] : items.map((i) => i.id))}>
        alle / keine
      </button>
      {items.map((i) => (
        <label key={i.id} style={{ display: 'block' }}>
          <input type="checkbox" checked={selected.includes(i.id)} onChange={() => toggle(i.id)} /> {label(i)}
        </label>
      ))}
    </fieldset>
  );
}

const SCOPE_COLS: ColDef<ScopeRow>[] = [
  { field: 'wave_no', headerName: 'Welle', filter: 'agNumberColumnFilter', maxWidth: 110, valueFormatter: (p) => (p.data ? `${p.data.wave_no} ${p.data.wave_name}` : ''), minWidth: 160 },
  { field: 'object_id', headerName: 'Objekt', maxWidth: 130 },
  { field: 'object_name', headerName: 'Objektname', minWidth: 170 },
  { field: 'site_id', headerName: 'Standort', maxWidth: 130 },
  { field: 'site_name', headerName: 'Standortname', minWidth: 150 },
  { field: 'system_id', headerName: 'Quelle', maxWidth: 140 },
  {
    field: 'scope',
    headerName: 'Scope',
    editable: true,
    cellEditor: 'agSelectCellEditor',
    cellEditorParams: { values: ['tbd', 'yes', 'no'] },
    maxWidth: 120,
    cellStyle: (p) => (p.value === 'yes' ? { background: '#e3f6e3' } : p.value === 'no' ? { background: '#f6e3e3' } : { background: '#fff6d6' }),
  },
  {
    colId: 'volume',
    headerName: 'Volumen',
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
];

function ScopeTab({ project, waves, objects, sites, systems, onError }: { project: Project; waves: Wave[]; objects: MigrationObject[]; sites: Site[]; systems: SystemRow[]; onError: (m: string | null) => void }) {
  const [targetWave, setTargetWave] = useState('');
  const [rows, setRows] = useState<ScopeRow[]>([]);
  const [selObjects, setSelObjects] = useState<string[]>([]);
  const [selSites, setSelSites] = useState<string[]>([]);
  const [selSystems, setSelSystems] = useState<string[]>([]);
  const [info, setInfo] = useState<string | null>(null);

  const sourceSystems = systems.filter((s) => s.system_type === 'source');
  const generateWave = targetWave || waves[0]?.id || '';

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
      setInfo(`${res.created} neue Zeilen angelegt (${res.requested - res.created} existierten bereits).`);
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
      event.colDef.field === 'scope'
        ? { scope: row.scope }
        : { volume: row.volume === null ? null : Number(row.volume) };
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
      <p>
        Für die Scope-Matrix brauchst du mindestens eine Welle, ein Migrationsobjekt, einen Standort und ein Quellsystem (Typ „source").
        Lege sie in den anderen Reitern an.
      </p>
    );
  }

  return (
    <>
      <p>Doppelklick oder Enter auf Scope und Volumen bearbeitet die Zelle. Gespeichert wird beim Verlassen der Zelle.</p>
      <DataGrid rows={rows} columns={SCOPE_COLS} getRowId={(r) => r.id} onCellValueChanged={(e) => void onCellValueChanged(e)} exportName="scope" height={520} />

      <h3>Scope-Zeilen erzeugen</h3>
      <p>
        Wähle Objekte, Standorte und Quellsysteme. Es entstehen alle Kombinationen mit Scope „tbd". Vorhandene bleiben unverändert.
      </p>
      <p>
        Für Welle:{' '}
        <select value={generateWave} onChange={(e) => setTargetWave(e.target.value)}>
          {waves.map((w) => (
            <option key={w.id} value={w.id}>
              {w.sequence_no} – {w.name}
            </option>
          ))}
        </select>
      </p>
      <div style={{ display: 'flex', gap: '1rem', flexWrap: 'wrap' }}>
        <CheckList title="Objekte" items={objects} label={(o) => `${o.object_id} ${o.object_name}`} selected={selObjects} onChange={setSelObjects} />
        <CheckList title="Standorte" items={sites} label={(s) => `${s.site_id} ${s.site_name}`} selected={selSites} onChange={setSelSites} />
        <CheckList title="Quellsysteme" items={sourceSystems} label={(s) => `${s.system_id} ${s.system_name}`} selected={selSystems} onChange={setSelSystems} />
      </div>
      <p>
        <button onClick={() => void generate()} disabled={!selObjects.length || !selSites.length || !selSystems.length}>
          Zeilen erzeugen
        </button>{' '}
        {info}
      </p>
    </>
  );
}
