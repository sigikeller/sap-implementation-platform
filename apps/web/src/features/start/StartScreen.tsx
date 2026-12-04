import type { ReactNode } from 'react';
import { Label } from '@ui5/webcomponents-react/Label';
import { Option } from '@ui5/webcomponents-react/Option';
import { Select } from '@ui5/webcomponents-react/Select';
import { Title } from '@ui5/webcomponents-react/Title';
import type { Project } from '../../lib/api';
import { TextKey, useI18n } from '../../lib/i18n';
import type { TabKey } from '../project/ProjectPage';
import { optionValue } from '../../lib/ui5';

export type StartTarget = 'create' | 'config' | 'users' | 'roles' | 'flows';

const svg = (children: ReactNode) => (
  <svg viewBox="0 0 24 24" width="56" height="56" fill="none" stroke="currentColor" strokeWidth="1.5" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true">
    {children}
  </svg>
);

const CONFIG_TILES: { key: StartTarget; title: TextKey; subtitle: TextKey; icon: ReactNode }[] = [
  { key: 'create', title: 'start.create', subtitle: 'start.createSub', icon: svg(<><rect x="4" y="4" width="16" height="16" rx="2" /><path d="M12 8v8M8 12h8" /></>) },
  { key: 'config', title: 'start.config', subtitle: 'start.configSub', icon: svg(<><circle cx="12" cy="12" r="3" /><path d="M12 3v3M12 18v3M3 12h3M18 12h3M5.6 5.6l2.1 2.1M16.3 16.3l2.1 2.1M18.4 5.6l-2.1 2.1M7.7 16.3l-2.1 2.1" /></>) },
  { key: 'users', title: 'start.users', subtitle: 'start.usersSub', icon: svg(<><circle cx="9" cy="8" r="3.2" /><path d="M3 20c0-3.3 2.7-6 6-6s6 2.7 6 6" /><circle cx="17" cy="9" r="2.4" /><path d="M16.5 14.2c2.6.2 4.5 2.4 4.5 5.1" /></>) },
  { key: 'flows', title: 'start.flows', subtitle: 'start.flowsSub', icon: svg(<><circle cx="5" cy="6" r="2.5" /><circle cx="12" cy="6" r="2.5" /><circle cx="19" cy="6" r="2.5" /><rect x="2" y="13" width="6" height="4" rx="1" /><rect x="9" y="13" width="6" height="4" rx="1" /><rect x="16" y="13" width="6" height="4" rx="1" /><path d="M8 15h1M15 15h1" /></>) },
  { key: 'roles', title: 'start.roles', subtitle: 'start.rolesSub', icon: svg(<><path d="M12 3l7 3v5c0 4.5-3 8-7 10-4-2-7-5.5-7-10V6z" /><path d="M9 12l2 2 4-4" /></>) },
];

const ARTIFACT_TILES: { key: TabKey; title: TextKey; icon: ReactNode }[] = [
  { key: 'scope', title: 'tab.scope', icon: svg(<><rect x="4" y="4" width="16" height="16" rx="1" /><path d="M4 10h16M4 15h16M10 4v16M15 4v16" /></>) },
  { key: 'mapping', title: 'tab.mapping', icon: svg(<><rect x="3" y="5" width="6" height="5" rx="1" /><rect x="15" y="14" width="6" height="5" rx="1" /><path d="M9 7.5h3v9h3" /></>) },
  { key: 'waves', title: 'tab.waves', icon: svg(<path d="M2 9c3-4 5 4 8 0s5 4 8 0M2 15c3-4 5 4 8 0s5 4 8 0" />) },
  { key: 'objects', title: 'tab.objects', icon: svg(<><path d="M12 3l8 4v10l-8 4-8-4V7z" /><path d="M4 7l8 4 8-4M12 11v10" /></>) },
  { key: 'sites', title: 'tab.sites', icon: svg(<><path d="M12 21s7-6.2 7-11a7 7 0 10-14 0c0 4.8 7 11 7 11z" /><circle cx="12" cy="10" r="2.5" /></>) },
  { key: 'systems', title: 'tab.systems', icon: svg(<><ellipse cx="12" cy="6" rx="7" ry="3" /><path d="M5 6v6c0 1.7 3.1 3 7 3s7-1.3 7-3V6M5 12v6c0 1.7 3.1 3 7 3s7-1.3 7-3v-6" /></>) },
  { key: 'workstreams', title: 'tab.workstreams', icon: svg(<><path d="M4 6h16M4 12h10M4 18h6" /><circle cx="18" cy="15" r="3" /><path d="M18 18v3" /></>) },
  { key: 'processes', title: 'tab.processes', icon: svg(<><rect x="2" y="9" width="5" height="6" rx="1" /><rect x="9.5" y="9" width="5" height="6" rx="1" /><rect x="17" y="9" width="5" height="6" rx="1" /><path d="M7 12h2.5M14.5 12H17" /></>) },
  { key: 'load_cycles', title: 'tab.loadCycles', icon: svg(<><path d="M20 12a8 8 0 11-2.3-5.7" /><path d="M20 4v5h-5" /><path d="M12 8v4l3 2" /></>) },
  { key: 'deliverables', title: 'tab.deliverables', icon: svg(<><path d="M7 3h7l4 4v14H7z" /><path d="M14 3v4h4" /><path d="M10 13l2 2 4-4" /></>) },
  { key: 'flow_designer', title: 'tab.flowDesigner', icon: svg(<><rect x="2" y="9" width="5" height="6" rx="1" /><rect x="9.5" y="4" width="5" height="6" rx="1" /><rect x="9.5" y="14" width="5" height="6" rx="1" /><rect x="17" y="9" width="5" height="6" rx="1" /><path d="M7 12h1.5V7h1M7 12h1.5v5h1M14.5 7h1.5v5h1M14.5 17h1.5v-5" /></>) },
  { key: 'flow_runs', title: 'tab.flowRuns', icon: svg(<><path d="M3 12h4l2-5 4 10 2-5h6" /><circle cx="12" cy="12" r="10" /></>) },
  { key: 'members', title: 'tab.members', icon: svg(<><circle cx="9" cy="8" r="3.2" /><path d="M3 20c0-3.3 2.7-6 6-6s6 2.7 6 6" /><circle cx="17" cy="9" r="2.4" /><path d="M16.5 14.2c2.6.2 4.5 2.4 4.5 5.1" /></>) },
];

interface Props {
  /** Konfigurations-Kacheln, die der Benutzer sehen darf */
  config: StartTarget[];
  /** Artefakte des gewaehlten Projekts, fuer die ein Leserecht besteht (null = noch unbekannt) */
  artifacts: TabKey[] | null;
  projects: Project[];
  projectId: string;
  onProjectChange: (id: string) => void;
  onOpen: (target: StartTarget) => void;
  onOpenArtifact: (tab: TabKey) => void;
}

/** Startbildschirm im Fiori-Kachelstil mit Kachelgruppen "Configuration" und "Project Artifacts". */
export function StartScreen({ config, artifacts, projects, projectId, onProjectChange, onOpen, onOpenArtifact }: Props) {
  const { t } = useI18n();
  return (
    <div className="start">
      {config.length > 0 && (
        <section>
          <Title level="H4" className="tile-group-title">
            {t('start.groupConfig')}
          </Title>
          <div className="tile-grid">
            {CONFIG_TILES.filter((x) => config.includes(x.key)).map((x) => (
              <button key={x.key} type="button" className="tile" onClick={() => onOpen(x.key)}>
                <span className="tile-title">{t(x.title)}</span>
                <span className="tile-sub">{t(x.subtitle)}</span>
                <span className="tile-icon">{x.icon}</span>
              </button>
            ))}
          </div>
        </section>
      )}

      <section>
        <div className="toolbar" style={{ alignItems: 'center', marginBottom: '0.5rem' }}>
          <Title level="H4" className="tile-group-title">
            {t('start.groupArtifacts')}
          </Title>
          {projects.length > 0 && (
            <>
              <Label showColon style={{ marginLeft: '1rem' }}>
                {t('start.project')}
              </Label>
              <Select style={{ minWidth: '18rem' }} onChange={(e) => onProjectChange(optionValue(e))}>
                {projects.map((p) => (
                  <Option key={p.id} value={p.id} selected={p.id === projectId}>
                    {p.code} – {p.name}
                  </Option>
                ))}
              </Select>
            </>
          )}
        </div>
        {projects.length === 0 ? (
          <span className="tile-sub">{t('start.noProject')}</span>
        ) : (
          <div className="tile-grid">
            {ARTIFACT_TILES.filter((x) => artifacts?.includes(x.key)).map((x) => (
              <button key={x.key} type="button" className="tile tile-small" onClick={() => onOpenArtifact(x.key)}>
                <span className="tile-title">{t(x.title)}</span>
                <span className="tile-icon">{x.icon}</span>
              </button>
            ))}
          </div>
        )}
      </section>
    </div>
  );
}
