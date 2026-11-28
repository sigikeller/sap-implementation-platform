import { createContext, ReactNode, useCallback, useContext, useEffect, useMemo, useState } from 'react';

/**
 * Einfache Mehrsprachigkeit: Englisch ist die Quelle, Deutsch muss jeden Schluessel liefern
 * (der Compiler meldet fehlende Texte). Weitere Sprachen = weiteres Objekt unten + Eintrag in LANGS.
 */
const en = {
  'app.title': 'SAP Project Platform',
  'app.language': 'Language',
  'common.allProjects': '← All projects',
  'common.create': 'Create',
  'common.loading': 'Loading …',
  'common.allWaves': 'All waves',
  'common.wave': 'Wave',
  'common.rowsOf': '{shown} of {total} rows',

  'grid.search': 'Search all columns …',
  'grid.resetFilters': 'Reset filters',
  'grid.resetColumns': 'Reset columns',
  'grid.exportCsv': 'Export CSV',

  'projects.title': 'Projects',
  'projects.none': 'No projects yet.',
  'projects.code': 'Code',
  'projects.name': 'Name',
  'projects.landscape': 'Landscape',
  'projects.status': 'Status',
  'projects.new': 'New project',
  'projects.openHint': 'Click a row to open the project.',

  'tab.scope': 'Scope matrix',
  'tab.waves': 'Waves',
  'tab.objects': 'Migration objects',
  'tab.sites': 'Sites',
  'tab.systems': 'Systems',

  'waves.no': 'No.',
  'waves.name': 'Name',
  'waves.golive': 'Planned go-live (YYYY-MM-DD)',
  'waves.status': 'Status',
  'waves.add': 'Add wave',
  'waves.none': 'No waves yet.',

  'objects.id': 'Object ID',
  'objects.name': 'Name',
  'objects.description': 'Description',
  'objects.status': 'Status',
  'objects.add': 'Add object',
  'objects.none': 'No migration objects yet.',

  'sites.id': 'Site ID',
  'sites.name': 'Name',
  'sites.country': 'Country',
  'sites.level': 'Level',
  'sites.levelSite': 'Site',
  'sites.levelCountry': 'Country',
  'sites.add': 'Add site',
  'sites.none': 'No sites yet.',

  'systems.id': 'System ID',
  'systems.name': 'Name',
  'systems.type': 'Type',
  'systems.typeSource': 'Source',
  'systems.typeTarget': 'Target',
  'systems.typeStaging': 'Staging',
  'systems.typeOther': 'Other',
  'systems.add': 'Add system',
  'systems.none': 'No systems yet.',

  'scope.object': 'Object',
  'scope.objectName': 'Object name',
  'scope.site': 'Site',
  'scope.siteName': 'Site name',
  'scope.source': 'Source',
  'scope.scope': 'Scope',
  'scope.volume': 'Volume',
  'scope.editHint': 'Double-click or press Enter to edit Scope and Volume. Changes are saved when you leave the cell.',
  'scope.requirements': 'The scope matrix needs at least one wave, one migration object, one site and one source system. Create them in the other tabs.',
  'scope.generate': 'Generate rows',
  'scope.generateTitle': 'Generate scope rows',
  'scope.generateHint': 'Select objects, sites and source systems. All combinations are created with scope “tbd”. Existing rows stay unchanged.',
  'scope.forWave': 'For wave',
  'scope.objects': 'Objects',
  'scope.sites': 'Sites',
  'scope.sources': 'Source systems',
  'scope.allNone': 'All / none',
  'scope.created': '{created} new rows created ({existing} already existed).',
} as const;

export type TextKey = keyof typeof en;

const de: Record<TextKey, string> = {
  'app.title': 'SAP Projektplattform',
  'app.language': 'Sprache',
  'common.allProjects': '← Alle Projekte',
  'common.create': 'Anlegen',
  'common.loading': 'Lade …',
  'common.allWaves': 'Alle Wellen',
  'common.wave': 'Welle',
  'common.rowsOf': '{shown} von {total} Zeilen',

  'grid.search': 'In allen Spalten suchen …',
  'grid.resetFilters': 'Filter zurücksetzen',
  'grid.resetColumns': 'Spalten zurücksetzen',
  'grid.exportCsv': 'Export CSV',

  'projects.title': 'Projekte',
  'projects.none': 'Noch keine Projekte.',
  'projects.code': 'Code',
  'projects.name': 'Name',
  'projects.landscape': 'Landschaft',
  'projects.status': 'Status',
  'projects.new': 'Neues Projekt',
  'projects.openHint': 'Zeile anklicken, um das Projekt zu öffnen.',

  'tab.scope': 'Scope-Matrix',
  'tab.waves': 'Wellen',
  'tab.objects': 'Migrationsobjekte',
  'tab.sites': 'Standorte',
  'tab.systems': 'Systeme',

  'waves.no': 'Nr.',
  'waves.name': 'Name',
  'waves.golive': 'Go-live geplant (JJJJ-MM-TT)',
  'waves.status': 'Status',
  'waves.add': 'Welle anlegen',
  'waves.none': 'Noch keine Wellen.',

  'objects.id': 'Objekt-ID',
  'objects.name': 'Name',
  'objects.description': 'Beschreibung',
  'objects.status': 'Status',
  'objects.add': 'Objekt anlegen',
  'objects.none': 'Noch keine Migrationsobjekte.',

  'sites.id': 'Standort-ID',
  'sites.name': 'Name',
  'sites.country': 'Land',
  'sites.level': 'Ebene',
  'sites.levelSite': 'Standort',
  'sites.levelCountry': 'Land',
  'sites.add': 'Standort anlegen',
  'sites.none': 'Noch keine Standorte.',

  'systems.id': 'System-ID',
  'systems.name': 'Name',
  'systems.type': 'Typ',
  'systems.typeSource': 'Quelle',
  'systems.typeTarget': 'Ziel',
  'systems.typeStaging': 'Staging',
  'systems.typeOther': 'Sonstige',
  'systems.add': 'System anlegen',
  'systems.none': 'Noch keine Systeme.',

  'scope.object': 'Objekt',
  'scope.objectName': 'Objektname',
  'scope.site': 'Standort',
  'scope.siteName': 'Standortname',
  'scope.source': 'Quelle',
  'scope.scope': 'Scope',
  'scope.volume': 'Volumen',
  'scope.editHint': 'Doppelklick oder Enter bearbeitet Scope und Volumen. Gespeichert wird beim Verlassen der Zelle.',
  'scope.requirements': 'Für die Scope-Matrix brauchst du mindestens eine Welle, ein Migrationsobjekt, einen Standort und ein Quellsystem. Lege sie in den anderen Reitern an.',
  'scope.generate': 'Zeilen erzeugen',
  'scope.generateTitle': 'Scope-Zeilen erzeugen',
  'scope.generateHint': 'Wähle Objekte, Standorte und Quellsysteme. Es entstehen alle Kombinationen mit Scope „tbd“. Vorhandene bleiben unverändert.',
  'scope.forWave': 'Für Welle',
  'scope.objects': 'Objekte',
  'scope.sites': 'Standorte',
  'scope.sources': 'Quellsysteme',
  'scope.allNone': 'Alle / keine',
  'scope.created': '{created} neue Zeilen angelegt ({existing} existierten bereits).',
};

export const LANGS = { en: 'English', de: 'Deutsch' } as const;
export type Lang = keyof typeof LANGS;
const DICTIONARIES: Record<Lang, Record<TextKey, string>> = { en, de };
const STORAGE_KEY = 'ui.lang';

function initialLang(): Lang {
  try {
    const stored = localStorage.getItem(STORAGE_KEY);
    if (stored === 'en' || stored === 'de') return stored;
  } catch {
    /* Speicher nicht verfuegbar: Standard nehmen */
  }
  return 'en';
}

interface I18n {
  lang: Lang;
  setLang: (lang: Lang) => void;
  t: (key: TextKey, params?: Record<string, string | number>) => string;
}

const Ctx = createContext<I18n | null>(null);

export function I18nProvider({ children }: { children: ReactNode }) {
  const [lang, setLangState] = useState<Lang>(initialLang);

  useEffect(() => {
    document.documentElement.lang = lang;
  }, [lang]);

  const setLang = useCallback((next: Lang) => {
    setLangState(next);
    try {
      localStorage.setItem(STORAGE_KEY, next);
    } catch {
      /* ignorieren */
    }
  }, []);

  const value = useMemo<I18n>(
    () => ({
      lang,
      setLang,
      t: (key, params) => {
        let text = DICTIONARIES[lang][key];
        if (params) for (const [k, v] of Object.entries(params)) text = text.split(`{${k}}`).join(String(v));
        return text;
      },
    }),
    [lang, setLang],
  );

  return <Ctx.Provider value={value}>{children}</Ctx.Provider>;
}

export function useI18n(): I18n {
  const ctx = useContext(Ctx);
  if (!ctx) throw new Error('useI18n ausserhalb von I18nProvider verwendet');
  return ctx;
}
