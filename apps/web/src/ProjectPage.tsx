import { CSSProperties, FormEvent, ReactNode, useCallback, useEffect, useState } from 'react';
import { api, MigrationObject, Project, ScopeRow, ScopeValue, Site, SystemRow, Wave } from './api';

type Tab = 'scope' | 'waves' | 'objects' | 'sites' | 'systems';
const TABS: { key: Tab; label: string }[] = [
  { key: 'scope', label: 'Scope-Matrix' },
  { key: 'waves', label: 'Wellen' },
  { key: 'objects', label: 'Migrationsobjekte' },
  { key: 'sites', label: 'Standorte' },
  { key: 'systems', label: 'Systeme' },
];

const cell: CSSProperties = { padding: '4px 8px', textAlign: 'left', borderBottom: '1px solid #ddd' };
const formStyle: CSSProperties = { display: 'flex', gap: '0.5rem', flexWrap: 'wrap', margin: '1rem 0' };

function Table({ head, children }: { head: string[]; children: ReactNode }) {
  return (
    <table style={{ borderCollapse: 'collapse', width: '100%' }}>
      <thead>
        <tr>
          {head.map((h) => (
            <th key={h} style={cell}>
              {h}
            </th>
          ))}
        </tr>
      </thead>
      <tbody>{children}</tbody>
    </table>
  );
}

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
      {tab === 'waves' && <WavesTab waves={waves} onCreate={(b) => run(() => api.createWave(project.id, b))} />}
      {tab === 'objects' && <ObjectsTab objects={objects} onCreate={(b) => run(() => api.createObject(project.id, b))} />}
      {tab === 'sites' && <SitesTab sites={sites} onCreate={(b) => run(() => api.createSite(project.id, b))} />}
      {tab === 'systems' && <SystemsTab systems={systems} onCreate={(b) => run(() => api.createSystem(project.id, b))} />}
    </div>
  );
}

function WavesTab({ waves, onCreate }: { waves: Wave[]; onCreate: (b: { sequence_no: number; name: string; planned_golive?: string }) => Promise<boolean> }) {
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
      <Table head={['Nr.', 'Name', 'Go-live geplant', 'Status']}>
        {waves.map((w) => (
          <tr key={w.id}>
            <td style={cell}>{w.sequence_no}</td>
            <td style={cell}>{w.name}</td>
            <td style={cell}>{w.planned_golive ?? ''}</td>
            <td style={cell}>{w.status_key}</td>
          </tr>
        ))}
      </Table>
      {waves.length === 0 && <p>Noch keine Wellen.</p>}
      <form onSubmit={submit} style={formStyle}>
        <input required type="number" min={1} placeholder="Nr." value={no} onChange={(e) => setNo(e.target.value)} style={{ width: 70 }} />
        <input required placeholder="Name (z. B. Welle 1 Schweiz)" value={name} onChange={(e) => setName(e.target.value)} />
        <input type="date" value={golive} onChange={(e) => setGolive(e.target.value)} />
        <button type="submit">Welle anlegen</button>
      </form>
    </>
  );
}

function ObjectsTab({ objects, onCreate }: { objects: MigrationObject[]; onCreate: (b: { object_id: string; object_name: string; object_description?: string }) => Promise<boolean> }) {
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
      <Table head={['Objekt-ID', 'Name', 'Beschreibung', 'Status']}>
        {objects.map((o) => (
          <tr key={o.id}>
            <td style={cell}>{o.object_id}</td>
            <td style={cell}>{o.object_name}</td>
            <td style={cell}>{o.object_description ?? ''}</td>
            <td style={cell}>{o.status_key}</td>
          </tr>
        ))}
      </Table>
      {objects.length === 0 && <p>Noch keine Migrationsobjekte.</p>}
      <form onSubmit={submit} style={formStyle}>
        <input required maxLength={10} placeholder="ID (z. B. GLA)" value={id} onChange={(e) => setId(e.target.value)} style={{ width: 110 }} />
        <input required placeholder="Name (z. B. G/L Account)" value={name} onChange={(e) => setName(e.target.value)} />
        <input placeholder="Beschreibung" value={desc} onChange={(e) => setDesc(e.target.value)} />
        <button type="submit">Objekt anlegen</button>
      </form>
    </>
  );
}

function SitesTab({ sites, onCreate }: { sites: Site[]; onCreate: (b: { site_id: string; site_name: string; country_code: string; unit_level: 'country' | 'site' }) => Promise<boolean> }) {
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
      <Table head={['Standort-ID', 'Name', 'Land', 'Ebene']}>
        {sites.map((s) => (
          <tr key={s.id}>
            <td style={cell}>{s.site_id}</td>
            <td style={cell}>{s.site_name}</td>
            <td style={cell}>{s.country_code}</td>
            <td style={cell}>{s.unit_level}</td>
          </tr>
        ))}
      </Table>
      {sites.length === 0 && <p>Noch keine Standorte.</p>}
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

function SystemsTab({ systems, onCreate }: { systems: SystemRow[]; onCreate: (b: { system_id: string; system_name: string; system_type: SystemRow['system_type'] }) => Promise<boolean> }) {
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
      <Table head={['System-ID', 'Name', 'Typ']}>
        {systems.map((s) => (
          <tr key={s.id}>
            <td style={cell}>{s.system_id}</td>
            <td style={cell}>{s.system_name}</td>
            <td style={cell}>{s.system_type}</td>
          </tr>
        ))}
      </Table>
      {systems.length === 0 && <p>Noch keine Systeme.</p>}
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

function ScopeTab({ project, waves, objects, sites, systems, onError }: { project: Project; waves: Wave[]; objects: MigrationObject[]; sites: Site[]; systems: SystemRow[]; onError: (m: string | null) => void }) {
  const [waveId, setWaveId] = useState('');
  const [rows, setRows] = useState<ScopeRow[]>([]);
  const [selObjects, setSelObjects] = useState<string[]>([]);
  const [selSites, setSelSites] = useState<string[]>([]);
  const [selSystems, setSelSystems] = useState<string[]>([]);
  const [info, setInfo] = useState<string | null>(null);

  const sourceSystems = systems.filter((s) => s.system_type === 'source');
  const activeWave = waveId || waves[0]?.id || '';

  const load = useCallback(async () => {
    if (!activeWave) {
      setRows([]);
      return;
    }
    try {
      setRows(await api.listScope(project.id, activeWave));
      onError(null);
    } catch (e) {
      onError((e as Error).message);
    }
  }, [project.id, activeWave, onError]);

  useEffect(() => {
    void load();
  }, [load]);

  const generate = async () => {
    try {
      const res = await api.generateScope(project.id, {
        wave_id: activeWave,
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

  const save = async (row: ScopeRow, patch: { scope?: ScopeValue; volume?: number | null }) => {
    try {
      const updated = await api.updateScope(project.id, row.id, patch);
      setRows((current) => current.map((r) => (r.id === updated.id ? updated : r)));
      onError(null);
    } catch (e) {
      onError((e as Error).message);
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
      <p>
        Welle:{' '}
        <select value={activeWave} onChange={(e) => setWaveId(e.target.value)}>
          {waves.map((w) => (
            <option key={w.id} value={w.id}>
              {w.sequence_no} – {w.name}
            </option>
          ))}
        </select>
      </p>

      <Table head={['Objekt', 'Standort', 'Quelle', 'Scope', 'Volumen']}>
        {rows.map((r) => (
          <tr key={r.id}>
            <td style={cell}>
              {r.object_id} <small>{r.object_name}</small>
            </td>
            <td style={cell}>
              {r.site_id} <small>{r.site_name}</small>
            </td>
            <td style={cell}>{r.system_id}</td>
            <td style={cell}>
              <select value={r.scope} onChange={(e) => void save(r, { scope: e.target.value as ScopeValue })}>
                <option value="tbd">tbd</option>
                <option value="yes">yes</option>
                <option value="no">no</option>
              </select>
            </td>
            <td style={cell}>
              <input
                type="number"
                min={0}
                defaultValue={r.volume ?? ''}
                key={`${r.id}-${r.volume ?? ''}`}
                style={{ width: 110 }}
                onBlur={(e) => {
                  const v = e.target.value === '' ? null : Number(e.target.value);
                  const current = r.volume === null ? null : Number(r.volume);
                  if (v !== current) void save(r, { volume: v });
                }}
              />
            </td>
          </tr>
        ))}
      </Table>
      {rows.length === 0 && <p>Für diese Welle gibt es noch keine Scope-Zeilen. Erzeuge sie unten.</p>}

      <h3>Scope-Zeilen erzeugen</h3>
      <p>Wähle Objekte, Standorte und Quellsysteme. Es entstehen alle Kombinationen mit Scope „tbd". Vorhandene bleiben unverändert.</p>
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
