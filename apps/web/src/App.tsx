import type { CellValueChangedEvent } from 'ag-grid-community';
import { FormEvent, useCallback, useEffect, useMemo, useRef, useState } from 'react';
import { Button } from '@ui5/webcomponents-react/Button';
import { Input } from '@ui5/webcomponents-react/Input';
import { MessageStrip } from '@ui5/webcomponents-react/MessageStrip';
import { Option } from '@ui5/webcomponents-react/Option';
import { Select } from '@ui5/webcomponents-react/Select';
import { ShellBar } from '@ui5/webcomponents-react/ShellBar';
import { Title } from '@ui5/webcomponents-react/Title';
import { api, currentDevUser, DevUser, LANDSCAPE_TYPES, LandscapeType, Project, setDevUser } from './api';
import { ColDef, DataGrid, dateColumn } from './DataGrid';
import { ConfiguratorPage } from './ConfiguratorPage';
import { LANGS, Lang, useI18n } from './i18n';
import { ProjectPage, TABS, TabKey } from './ProjectPage';
import { StartScreen, StartTarget } from './StartScreen';
import { UsersAdmin } from './UsersAdmin';
import { useSettings } from './settings';
import { inputValue, optionValue } from './ui5';

export function App() {
  const { t, lang, setLang } = useI18n();
  const { settings, me } = useSettings();
  const [view, setView] = useState<'home' | 'projects' | 'configurator' | 'users'>('home');
  const { branding } = settings;
  const [projects, setProjects] = useState<Project[]>([]);
  const [error, setError] = useState<string | null>(null);
  const [code, setCode] = useState('');
  const [name, setName] = useState('');
  const [trash, setTrash] = useState(false);
  const [landscape, setLandscape] = useState<LandscapeType>('brownfield');
  const [selected, setSelected] = useState<Project | null>(null);
  const codeInput = useRef<HTMLElement>(null);
  const [programId, setProgramId] = useState<string>(() => {
    try {
      return localStorage.getItem('ui.program') ?? '';
    } catch {
      return '';
    }
  });
  const [initialTab, setInitialTab] = useState<TabKey | undefined>(undefined);
  const [artifacts, setArtifacts] = useState<TabKey[] | null>(null);
  const [devUsers, setDevUsers] = useState<DevUser[]>([]);

  const load = useCallback(async () => {
    try {
      setProjects(await api.listProjects(trash));
      setError(null);
    } catch (e) {
      setError((e as Error).message);
    }
  }, [trash]);

  useEffect(() => {
    void load();
  }, [load]);

  // Benutzerumschalter: nur im Dev-Modus verfuegbar (die API liefert die Liste sonst mit 404)
  useEffect(() => {
    api.listDevUsers().then(setDevUsers).catch(() => setDevUsers([]));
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

  const columns = useMemo<ColDef<Project>[]>(
    () => [
      { field: 'code', headerName: t('projects.code'), maxWidth: 180, cellStyle: { cursor: 'pointer', fontWeight: 600, color: '#0070f2' } },
      { field: 'name', headerName: t('projects.name'), minWidth: 260, editable: true },
      { field: 'landscape_type', headerName: t('projects.landscape'), editable: true, cellEditor: 'agSelectCellEditor', cellEditorParams: { values: [...LANDSCAPE_TYPES] } },
      { field: 'start_date', headerName: t('projects.start'), editable: true, ...dateColumn },
      { field: 'end_date', headerName: t('projects.end'), editable: true, ...dateColumn },
      { field: 'status_key', headerName: t('projects.status') },
    ],
    [t],
  );

  /** Projekt archivieren, wiederherstellen oder (aus dem Papierkorb) endgueltig loeschen. */
  const projectAction = async (row: Project, action: 'archive' | 'restore' | 'delete') => {
    try {
      if (action === 'delete') await api.deleteProject(row.id);
      else await api.archiveProject(row.id, action);
      setError(null);
    } catch (err) {
      setError((err as Error).message);
    }
    await load();
  };

  const onProjectChanged = async (e: CellValueChangedEvent<Project>) => {
    const field = e.colDef.field;
    if (!e.data || !field) return;
    try {
      await api.updateProject(e.data.id, { [field]: e.newValue === '' ? null : e.newValue });
      setError(null);
    } catch (err) {
      setError((err as Error).message);
    }
    await load();
  };

  // Gewaehltes Programm fuer die Artefakt-Kacheln: gemerkte Wahl, sonst das erste
  const program = projects.find((p) => p.id === programId) ?? projects[0];
  const programKey = program?.id;
  useEffect(() => {
    if (!programKey) {
      setArtifacts([]);
      return;
    }
    setArtifacts(null);
    api
      .getPermissions(programKey)
      .then((granted) => setArtifacts(TABS.filter((x) => granted.includes(x.perm)).map((x) => x.key)))
      .catch(() => setArtifacts([]));
  }, [programKey]);
  const chooseProgram = (id: string) => {
    setProgramId(id);
    try {
      localStorage.setItem('ui.program', id);
    } catch {
      /* nur Komfort */
    }
  };
  const openArtifact = (tab: TabKey) => {
    if (!program) return;
    setInitialTab(tab);
    setSelected(program);
    setView('projects');
  };

  const canCreate = Boolean(me?.is_admin || me?.is_internal);
  const configTiles: StartTarget[] = [...(canCreate ? (['create'] as const) : []), ...(me?.is_admin ? (['config', 'users'] as const) : [])];
  const openTile = (target: StartTarget) => {
    setSelected(null);
    setInitialTab(undefined);
    if (target === 'create') {
      setView('projects');
      // Formular "Neues Projekt" ist oben auf der Projektseite; Cursor ins erste Feld
      setTimeout(() => codeInput.current?.focus(), 100);
    } else setView(target === 'config' ? 'configurator' : 'users');
  };

  return (
    <div className="app">
      <ShellBar
        primaryTitle={branding.app_title}
        secondaryTitle={branding.customer_name ?? undefined}
        logo={branding.company_logo_url ? <img src={branding.company_logo_url} alt="" /> : undefined}
      />
      <main className="content">
        <div className="toolbar" style={{ alignItems: 'center' }}>
          {branding.customer_logo_url && <img src={branding.customer_logo_url} alt={branding.customer_name ?? ''} style={{ height: 36, maxWidth: 200, objectFit: 'contain' }} />}
          <Button design={view === 'home' ? 'Emphasized' : 'Transparent'} onClick={() => { setSelected(null); setTrash(false); setView('home'); }}>
            {t('nav.home')}
          </Button>
          <Button design={view === 'projects' ? 'Emphasized' : 'Transparent'} onClick={() => { setSelected(null); setView('projects'); }}>
            {t('nav.projects')}
          </Button>
          {me?.is_admin && (
            <Button design={view === 'configurator' ? 'Emphasized' : 'Transparent'} onClick={() => setView('configurator')}>
              {t('nav.configurator')}
            </Button>
          )}
          {devUsers.length > 0 && (
            <>
              <span style={{ marginLeft: 'auto' }}>{t('auth.devUser')}:</span>
              <Select
                style={{ minWidth: '18rem' }}
                onChange={(e) => {
                  const id = optionValue(e);
                  if (id && id !== currentDevUser()) {
                    setDevUser(id);
                    window.location.reload();
                  }
                }}
              >
                {devUsers.map((u) => (
                  <Option key={u.id} value={u.id} selected={currentDevUser() === u.id}>
                    {u.display_name}
                  </Option>
                ))}
              </Select>
            </>
          )}
          <span style={{ marginLeft: devUsers.length > 0 ? '1rem' : 'auto' }}>{t('app.language')}:</span>
          <Select style={{ width: '9rem' }} onChange={(e) => setLang(optionValue(e) as Lang)}>
            {(Object.keys(LANGS) as Lang[]).map((l) => (
              <Option key={l} value={l} selected={lang === l}>
                {LANGS[l]}
              </Option>
            ))}
          </Select>
        </div>

        {error && (
          <MessageStrip design="Negative" onClose={() => setError(null)}>
            {error}
          </MessageStrip>
        )}

        {view === 'home' ? (
          <>
            <StartScreen config={configTiles} artifacts={artifacts} programs={projects} programId={program?.id ?? ''} onProgramChange={chooseProgram} onOpen={openTile} onOpenArtifact={openArtifact} />
            <div>
              <Button design="Transparent" onClick={() => setView('projects')}>
                {t('start.open')}
              </Button>
            </div>
          </>
        ) : view === 'users' && me?.is_admin ? (
          <UsersAdmin />
        ) : view === 'configurator' && me?.is_admin ? (
          <ConfiguratorPage />
        ) : selected ? (
          <ProjectPage key={`${selected.id}-${initialTab ?? ''}`} project={selected} initialTab={initialTab} onBack={() => { setSelected(null); setInitialTab(undefined); }} />
        ) : (
          <>
            <Title level="H2">{t('projects.title')}</Title>
            {(me?.is_admin || me?.is_internal) && (
            <form onSubmit={onSubmit} className="toolbar panel" aria-label={t('projects.new')}>
              <Input ref={codeInput as never} required placeholder={t('projects.code')} value={code} maxlength={30} onInput={(e) => setCode(inputValue(e))} />
              <Input required placeholder={t('projects.name')} value={name} maxlength={200} onInput={(e) => setName(inputValue(e))} style={{ minWidth: 260 }} />
              <Select style={{ width: '10rem' }} onChange={(e) => setLandscape(optionValue(e) as LandscapeType)}>
                {LANDSCAPE_TYPES.map((l) => (
                  <Option key={l} value={l} selected={landscape === l}>
                    {l}
                  </Option>
                ))}
              </Select>
              <Button design="Emphasized" type="Submit">
                {t('common.create')}
              </Button>
            </form>
            )}
            {projects.length === 0 ? (
              <p>{me?.is_admin ? t('projects.none') : t('auth.noAccess')}</p>
            ) : (
              <>
                <span style={{ color: 'var(--sapContent_LabelColor, #556b82)' }}>{trash ? t('common.trashHint') : t('projects.openHint')}</span>
                <DataGrid rows={projects} columns={columns} getRowId={(r) => r.id} onRowClicked={(r, col) => col === 'code' && !trash && (setInitialTab(undefined), setSelected(r))} onCellValueChanged={(e) => void onProjectChanged(e)} trash={trash} onTrashChange={setTrash} readOnly={trash} onArchive={me?.is_admin && !trash ? (r) => void projectAction(r, 'archive') : undefined} onRestore={me?.is_admin && trash ? (r) => void projectAction(r, 'restore') : undefined} onDelete={me?.is_admin && trash ? (r) => void projectAction(r, 'delete') : undefined} exportName="projects" />
              </>
            )}
          </>
        )}
      </main>
    </div>
  );
}
