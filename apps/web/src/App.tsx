import { FormEvent, useCallback, useEffect, useMemo, useState } from 'react';
import { Button } from '@ui5/webcomponents-react/Button';
import { Input } from '@ui5/webcomponents-react/Input';
import { MessageStrip } from '@ui5/webcomponents-react/MessageStrip';
import { Option } from '@ui5/webcomponents-react/Option';
import { Select } from '@ui5/webcomponents-react/Select';
import { ShellBar } from '@ui5/webcomponents-react/ShellBar';
import { Title } from '@ui5/webcomponents-react/Title';
import { api, LANDSCAPE_TYPES, LandscapeType, Project } from './api';
import { ColDef, DataGrid } from './DataGrid';
import { LANGS, Lang, useI18n } from './i18n';
import { ProjectPage } from './ProjectPage';
import { inputValue, optionValue } from './ui5';

export function App() {
  const { t, lang, setLang } = useI18n();
  const [projects, setProjects] = useState<Project[]>([]);
  const [error, setError] = useState<string | null>(null);
  const [code, setCode] = useState('');
  const [name, setName] = useState('');
  const [landscape, setLandscape] = useState<LandscapeType>('brownfield');
  const [selected, setSelected] = useState<Project | null>(null);

  const load = useCallback(async () => {
    try {
      setProjects(await api.listProjects());
      setError(null);
    } catch (e) {
      setError((e as Error).message);
    }
  }, []);

  useEffect(() => {
    void load();
  }, [load]);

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
      { field: 'code', headerName: t('projects.code'), maxWidth: 180 },
      { field: 'name', headerName: t('projects.name'), minWidth: 260 },
      { field: 'landscape_type', headerName: t('projects.landscape') },
      { field: 'status_key', headerName: t('projects.status') },
    ],
    [t],
  );

  return (
    <div className="app">
      <ShellBar primaryTitle={t('app.title')} />
      <main className="content">
        <div className="toolbar" style={{ justifyContent: 'flex-end' }}>
          <span style={{ alignSelf: 'center' }}>{t('app.language')}:</span>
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

        {selected ? (
          <ProjectPage project={selected} onBack={() => setSelected(null)} />
        ) : (
          <>
            <Title level="H2">{t('projects.title')}</Title>
            <form onSubmit={onSubmit} className="toolbar panel" aria-label={t('projects.new')}>
              <Input required placeholder={t('projects.code')} value={code} maxlength={30} onInput={(e) => setCode(inputValue(e))} />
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
            {projects.length === 0 ? (
              <p>{t('projects.none')}</p>
            ) : (
              <>
                <span style={{ color: 'var(--sapContent_LabelColor, #556b82)' }}>{t('projects.openHint')}</span>
                <DataGrid rows={projects} columns={columns} getRowId={(r) => r.id} onRowClicked={setSelected} exportName="projects" />
              </>
            )}
          </>
        )}
      </main>
    </div>
  );
}
