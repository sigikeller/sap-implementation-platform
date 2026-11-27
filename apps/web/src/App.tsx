import { FormEvent, useEffect, useState } from 'react';
import { api, LANDSCAPE_TYPES, LandscapeType, Project } from './api';
import { ProjectPage } from './ProjectPage';

export function App() {
  const [projects, setProjects] = useState<Project[]>([]);
  const [error, setError] = useState<string | null>(null);
  const [loading, setLoading] = useState(true);
  const [code, setCode] = useState('');
  const [name, setName] = useState('');
  const [landscape, setLandscape] = useState<LandscapeType>('brownfield');
  const [selected, setSelected] = useState<Project | null>(null);

  const load = async () => {
    try {
      setProjects(await api.listProjects());
      setError(null);
    } catch (e) {
      setError((e as Error).message);
    } finally {
      setLoading(false);
    }
  };

  useEffect(() => {
    void load();
  }, []);

  const onSubmit = async (event: FormEvent) => {
    event.preventDefault();
    try {
      await api.createProject({ code, name, landscape_type: landscape });
      setCode('');
      setName('');
      await load();
    } catch (e) {
      setError((e as Error).message);
    }
  };

  return (
    <main style={{ maxWidth: 1100, margin: '2rem auto', padding: '0 1rem', fontFamily: 'system-ui, sans-serif' }}>
      <h1>SAP Projektplattform</h1>
      {selected ? (
        <ProjectPage project={selected} onBack={() => setSelected(null)} />
      ) : (
        <>
      <h2>Projekte</h2>
      {error && (
        <p role="alert" style={{ color: '#b00020' }}>
          {error}
        </p>
      )}
      {loading ? (
        <p>Lade …</p>
      ) : projects.length === 0 ? (
        <p>Noch keine Projekte.</p>
      ) : (
        <table style={{ borderCollapse: 'collapse', width: '100%' }}>
          <thead>
            <tr>
              <th align="left">Code</th>
              <th align="left">Name</th>
              <th align="left">Landschaft</th>
              <th align="left">Status</th>
            </tr>
          </thead>
          <tbody>
            {projects.map((p) => (
              <tr key={p.id}>
                <td>
                  <button type="button" onClick={() => setSelected(p)} style={{ border: 'none', background: 'none', color: '#0645ad', cursor: 'pointer', padding: 0 }}>
                    {p.code}
                  </button>
                </td>
                <td>{p.name}</td>
                <td>{p.landscape_type}</td>
                <td>{p.status_key}</td>
              </tr>
            ))}
          </tbody>
        </table>
      )}

      <h2>Projekt anlegen</h2>
      <form onSubmit={onSubmit} style={{ display: 'flex', gap: '0.5rem', flexWrap: 'wrap' }}>
        <input required placeholder="Code" value={code} maxLength={30} onChange={(e) => setCode(e.target.value)} />
        <input required placeholder="Name" value={name} maxLength={200} onChange={(e) => setName(e.target.value)} />
        <select value={landscape} onChange={(e) => setLandscape(e.target.value as LandscapeType)}>
          {LANDSCAPE_TYPES.map((t) => (
            <option key={t} value={t}>
              {t}
            </option>
          ))}
        </select>
        <button type="submit">Anlegen</button>
      </form>
        </>
      )}
    </main>
  );
}
