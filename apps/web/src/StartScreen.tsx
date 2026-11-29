import type { ReactNode } from 'react';
import { Title } from '@ui5/webcomponents-react/Title';
import { useI18n } from './i18n';
import type { TextKey } from './i18n';

export type StartTarget = 'create' | 'config' | 'users';

interface TileDef {
  key: StartTarget;
  title: TextKey;
  subtitle: TextKey;
  icon: ReactNode;
}

const svg = (children: ReactNode) => (
  <svg viewBox="0 0 24 24" width="56" height="56" fill="none" stroke="currentColor" strokeWidth="1.5" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true">
    {children}
  </svg>
);

const TILES: TileDef[] = [
  { key: 'create', title: 'start.create', subtitle: 'start.createSub', icon: svg(<><rect x="4" y="4" width="16" height="16" rx="2" /><path d="M12 8v8M8 12h8" /></>) },
  { key: 'config', title: 'start.config', subtitle: 'start.configSub', icon: svg(<><circle cx="12" cy="12" r="3" /><path d="M12 3v3M12 18v3M3 12h3M18 12h3M5.6 5.6l2.1 2.1M16.3 16.3l2.1 2.1M18.4 5.6l-2.1 2.1M7.7 16.3l-2.1 2.1" /></>) },
  { key: 'users', title: 'start.users', subtitle: 'start.usersSub', icon: svg(<><circle cx="9" cy="8" r="3.2" /><path d="M3 20c0-3.3 2.7-6 6-6s6 2.7 6 6" /><circle cx="17" cy="9" r="2.4" /><path d="M16.5 14.2c2.6.2 4.5 2.4 4.5 5.1" /></>) },
];

/** Startbildschirm im Fiori-Kachelstil. `allowed` bestimmt, welche Kacheln der Benutzer sieht. */
export function StartScreen({ allowed, onOpen }: { allowed: StartTarget[]; onOpen: (target: StartTarget) => void }) {
  const { t } = useI18n();
  const tiles = TILES.filter((x) => allowed.includes(x.key));
  return (
    <div className="start">
      <Title level="H2">{t('start.title')}</Title>
      <div className="tile-grid">
        {tiles.map((x) => (
          <button key={x.key} type="button" className="tile" onClick={() => onOpen(x.key)}>
            <span className="tile-title">{t(x.title)}</span>
            <span className="tile-sub">{t(x.subtitle)}</span>
            <span className="tile-icon">{x.icon}</span>
          </button>
        ))}
      </div>
    </div>
  );
}
