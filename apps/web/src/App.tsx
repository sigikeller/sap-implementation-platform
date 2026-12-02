import { FormEvent, useCallback, useEffect, useMemo, useRef, useState } from 'react';
import { Button } from '@ui5/webcomponents-react/Button';
import { Input } from '@ui5/webcomponents-react/Input';
import { MessageStrip } from '@ui5/webcomponents-react/MessageStrip';
import { Option } from '@ui5/webcomponents-react/Option';
import { Select } from '@ui5/webcomponents-react/Select';
import { ShellBar } from '@ui5/webcomponents-react/ShellBar';
import { Title } from '@ui5/webcomponents-react/Title';
import { api, currentDevUser, DevUser, LandscapeType, Project, setDevUser } from './lib/api';
import { useLookups } from './lib/lookups';
import { FioriGrid, GridColumn } from './components/grid/FioriGrid';
import { ConfiguratorPage } from './features/configurator/ConfiguratorPage';
import { LANGS, Lang, useI18n } from './lib/i18n';
import { ProjectPage, TABS, TabKey } from './features/project/ProjectPage';
import { StartScreen, StartTarget } from './features/start/StartScreen';
import { RolesAdmin } from './features/configurator/RolesAdmin';
import { FlowDesigner } from './features/flows/FlowDesigner';
import { UsersAdmin } from './features/configurator/UsersAdmin';
import { useSettings } from './lib/settings';
import { inputValue, optionValue } from './lib/ui5';

export function App() {
  const { t, lang, setLang } = useI18n();
  const { settings, me } = useSettings();
  const [view, setView] = useState<'home' | 'projects' | 'configurator' | 'users' | 'roles' | 'flows'>('home');
  const { branding } = settings;
  const [projects, setProjects] = useState<Project[]>([]);
  const [error, setError] = useState<string | null>(null);
  const [code, setCode] = useState('');
  const [name, setName] = useState('');
  const [trash, setTrash] = useState(false);
  const [landscape, setLandscape] = useState<LandscapeType>('brownfield');
  const { keys: lookupKeys, label: lookupLabel } = useLookups();
  const [selected, setSelected] = useState<Project | null>(null);
  const codeInput = useRef<HTMLElement>(null);
  // Auf der Startseite gewaehltes Projekt (Schluessel ui.program bleibt, damit die gemerkte Wahl erhalten bleibt)
  const [homeProjectId, setHomeProjectId] = useState<string>(() => {
    try {
      return localStorage.getItem('ui.program') ?? '';
    } catch {
      return '';
    }
  });
  const [initialTab, setInitialTab] = useState<TabKey | undefined>(undefined);
  // Von wo das Projekt geoeffnet wurde: dorthin fuehrt der Zurueck-Knopf
  const [openedFrom, setOpenedFrom] = useState<'home' | 'list'>('list');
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

  const columns = useMemo<GridColumn<Project>[]>(
    () => [
      { field: 'code', headerName: t('projects.code'), maxWidth: 180, link: true },
      { field: 'name', headerName: t('projects.name'), minWidth: 260, editor: 'text' },
      { field: 'landscape_type', headerName: t('projects.landscape'), editor: { options: lookupKeys('landscape_type') }, format: (v) => lookupLabel('landscape_type', v as string) },
      { field: 'start_date', headerName: t('projects.start'), editor: 'date' },
      { field: 'end_date', headerName: t('projects.end'), editor: 'date' },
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

  const onProjectChanged = async (row: Project, field: string, value: unknown) => {
    try {
      await api.updateProject(row.id, { [field]: value === '' ? null : value });
      setError(null);
    } catch (err) {
      setError((err as Error).message);
    }
    await load();
  };

  // Gewaehltes Projekt fuer die Artefakt-Kacheln: gemerkte Wahl, sonst das erste
  const homeProject = projects.find((p) => p.id === homeProjectId) ?? projects[0];
  const homeProjectKey = homeProject?.id;
  useEffect(() => {
    if (!homeProjectKey) {
      setArtifacts([]);
      return;
    }
    setArtifacts(null);
    api
      .getPermissions(homeProjectKey)
      .then((granted) => setArtifacts(TABS.filter((x) => granted.includes(x.perm)).map((x) => x.key)))
      .catch(() => setArtifacts([]));
  }, [homeProjectKey]);
  const chooseHomeProject = (id: string) => {
    setHomeProjectId(id);
    try {
      localStorage.setItem('ui.program', id);
    } catch {
      /* nur Komfort */
    }
  };
  const openArtifact = (tab: TabKey) => {
    if (!homeProject) return;
    setInitialTab(tab);
    setOpenedFrom('home');
    setSelected(homeProject);
    setView('projects');
  };

  const canCreate = Boolean(me?.is_admin || me?.is_internal);
  const configTiles: StartTarget[] = [...(canCreate ? (['create'] as const) : []), ...(me?.is_admin ? (['config', 'flows', 'roles', 'users'] as const) : [])];
  const openTile = (target: StartTarget) => {
    setSelected(null);
    setInitialTab(undefined);
    if (target === 'create') {
      setView('projects');
      // Formular "Neues Projekt" ist oben auf der Projektseite; Cursor ins erste Feld
      setTimeout(() => codeInput.current?.focus(), 100);
    } else setView(target === 'config' ? 'configurator' : target);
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
            <StartScreen config={configTiles} artifacts={artifacts} projects={projects} projectId={homeProject?.id ?? ''} onProjectChange={chooseHomeProject} onOpen={openTile} onOpenArtifact={openArtifact} />
            <div>
              <Button design="Transparent" onClick={() => { setSelected(null); setView('projects'); }}>
                {t('start.open')}
              </Button>
            </div>
          </>
        ) : view === 'flows' && me?.is_admin ? (
          <>
            <Title level="H2">{t('start.flows')}</Title>
            <FlowDesigner projectId={null} canWrite />
          </>
        ) : view === 'roles' && me?.is_admin ? (
          <RolesAdmin />
        ) : view === 'users' && me?.is_admin ? (
          <UsersAdmin />
        ) : view === 'configurator' && me?.is_admin ? (
          <ConfiguratorPage />
        ) : selected ? (
          <ProjectPage key={`${selected.id}-${initialTab ?? ''}`} project={selected} initialTab={initialTab} backLabel={openedFrom === 'home' ? t('common.backHome') : t('common.allProjects')} onBack={() => { setSelected(null); setInitialTab(undefined); if (openedFrom === 'home') setView('home'); }} />
        ) : (
          <>
            <Title level="H2">{t('projects.title')}</Title>
            {(me?.is_admin || me?.is_internal) && (
            <form onSubmit={onSubmit} className="toolbar panel" aria-label={t('projects.new')}>
              <Input ref={codeInput as never} required placeholder={t('projects.code')} value={code} maxlength={30} onInput={(e) => setCode(inputValue(e))} />
              <Input required placeholder={t('projects.name')} value={name} maxlength={200} onInput={(e) => setName(inputValue(e))} style={{ minWidth: 260 }} />
              <Select style={{ width: '10rem' }} onChange={(e) => setLandscape(optionValue(e) as LandscapeType)}>
                {lookupKeys('landscape_type').map((l) => (
                  <Option key={l} value={l} selected={landscape === l}>
                    {lookupLabel('landscape_type', l)}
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
                <FioriGrid rows={projects} columns={columns} getRowId={(r) => r.id} onRowClicked={(r, col) => col === 'code' && !trash && (setInitialTab(undefined), setOpenedFrom('list'), setSelected(r))} onCellEdit={(row, field, value) => void onProjectChanged(row, field, value)} trash={trash} onTrashChange={setTrash} readOnly={trash} onArchive={me?.is_admin && !trash ? (r) => void projectAction(r, 'archive') : undefined} onRestore={me?.is_admin && trash ? (r) => void projectAction(r, 'restore') : undefined} onDelete={me?.is_admin && trash ? (r) => void projectAction(r, 'delete') : undefined} exportName="projects" comments={{ entityType: 'project', projectIdOf: (r) => r.id, canWrite: canCreate, titleOf: (r) => `${r.code} – ${r.name}` }} />
              </>
            )}
          </>
        )}
      </main>
    </div>
  );
}
