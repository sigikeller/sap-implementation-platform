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
  'common.archive': 'Archive',
  'common.restore': 'Restore',
  'common.deleteForever': 'Delete permanently',
  'common.showTrash': 'Show trash',
  'common.confirmDelete': 'Delete this entry permanently? This cannot be undone.',
  'common.trashHint': 'Trash: archived entries can be restored or deleted permanently. Entries still in use cannot be deleted.',
  'common.loading': 'Loading …',
  'common.allWaves': 'All waves',
  'common.wave': 'Wave',
  'common.rowsOf': '{shown} of {total} rows',

  'adm.users': 'Users',
  'adm.usersHint': 'Create users and change them directly in the table (double-click a cell). Deactivated users can no longer be added to projects.',
  'adm.organisations': 'Organisations',
  'adm.orgHint': 'Internal = type "owner". Customers and partners are external.',
  'adm.name': 'Name',
  'adm.email': 'Email',
  'adm.organisation': 'Organisation',
  'adm.type': 'Type',
  'adm.admin': 'Administrator',
  'adm.guest': 'Guest',
  'adm.status': 'Status',
  'adm.addUser': 'Create user',
  'adm.addOrg': 'Create organisation',
  'adm.selectOrg': 'Select organisation',

  'projects.start': 'Start',
  'projects.end': 'End',
  'waves.actualGolive': 'Actual go-live',
  'roles.title': 'Roles and permissions',
  'roles.hint': 'Define roles and tick which permissions each role grants. A role marked "external" may be given to customer and partner users. Changes apply immediately.',
  'roles.key': 'Key',
  'roles.name': 'Name',
  'roles.description': 'Description',
  'roles.external': 'External allowed',
  'roles.add': 'Create role',
  'roles.matrix': 'Permission matrix',
  'roles.permission': 'Permission',

  'grid.search': 'Search all columns …',
  'grid.resetFilters': 'Reset filters',
  'grid.resetColumns': 'Reset columns',
  'grid.exportCsv': 'Export CSV',
  'grid.exportXlsx': 'Export Excel (.xlsx)',

  'projects.title': 'Projects',
  'projects.none': 'No projects yet.',
  'projects.code': 'Code',
  'projects.name': 'Name',
  'projects.landscape': 'Landscape',
  'projects.status': 'Status',
  'projects.new': 'New project',
  'projects.openHint': 'Click the project code to open a project. Double-click other cells to edit them.',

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
  'nav.projects': 'Projects',
  'nav.configurator': 'Configurator',

  'waves.id': 'Wave ID',
  'waves.idInvalid': 'Not allowed by the ID pattern: {pattern}',

  'cfg.title': 'Configurator',
  'cfg.adminOnly': 'Only administrators can change these settings.',
  'cfg.saved': 'Settings saved.',
  'cfg.save': 'Save',
  'cfg.reset': 'Discard changes',
  'cfg.branding': 'Branding',
  'cfg.appTitle': 'Application title',
  'cfg.customerName': 'Customer name',
  'cfg.companyLogo': 'Company logo (https URL)',
  'cfg.customerLogo': 'Customer logo (https URL)',
  'cfg.logoHint': 'Logos are not stored in the database. Enter the address of an image that is reachable over https.',
  'cfg.preview': 'Preview',
  'cfg.defaults': 'Defaults',
  'cfg.defaultLanguage': 'Default language',
  'cfg.defaultLanguageHint': 'Applies to users who have not chosen a language themselves.',
  'cfg.patterns': 'ID patterns',
  'cfg.patternsHint': 'Regular expression (JavaScript syntax) that IDs must match. Leave empty for no restriction.',
  'cfg.pattern.wave_id': 'Wave ID',
  'cfg.pattern.object_id': 'Migration object ID',
  'cfg.pattern.site_id': 'Site ID',
  'cfg.pattern.system_id': 'System ID',
  'cfg.testValue': 'Test value',
  'cfg.testOk': 'matches',
  'cfg.testBad': 'does not match',
  'cfg.regexInvalid': 'Not a valid regular expression',
  'tab.members': 'Members',
  'members.user': 'User',
  'members.email': 'E-mail',
  'members.organisation': 'Organisation',
  'members.role': 'Role',
  'members.from': 'Valid from (YYYY-MM-DD)',
  'members.to': 'Valid to (YYYY-MM-DD)',
  'members.add': 'Add member',
  'members.remove': 'Remove',
  'members.none': 'No members yet.',
  'members.selectUser': 'Select user',
  'members.selectRole': 'Select role',
  'members.externalRole': '(external allowed)',

  'auth.noAccess': 'You have no access to any project yet.',
  'auth.devUser': 'Test as',
  'auth.readOnly': 'Read-only: you do not have permission to change this.',
} as const;

export type TextKey = keyof typeof en;

const de: Record<TextKey, string> = {
  'app.title': 'SAP Projektplattform',
  'app.language': 'Sprache',
  'common.allProjects': '← Alle Projekte',
  'common.create': 'Anlegen',
  'common.archive': 'Archivieren',
  'common.restore': 'Wiederherstellen',
  'common.deleteForever': 'Endgültig löschen',
  'common.showTrash': 'Papierkorb anzeigen',
  'common.confirmDelete': 'Diesen Eintrag endgültig löschen? Das kann nicht rückgängig gemacht werden.',
  'common.trashHint': 'Papierkorb: Archivierte Einträge lassen sich wiederherstellen oder endgültig löschen. Verwendete Einträge können nicht gelöscht werden.',
  'common.loading': 'Lade …',
  'common.allWaves': 'Alle Wellen',
  'common.wave': 'Welle',
  'common.rowsOf': '{shown} von {total} Zeilen',

  'adm.users': 'Benutzer',
  'adm.usersHint': 'Benutzer anlegen und direkt in der Tabelle ändern (Doppelklick auf eine Zelle). Deaktivierte Benutzer können nicht mehr zu Projekten hinzugefügt werden.',
  'adm.organisations': 'Organisationen',
  'adm.orgHint': 'Intern = Typ "owner". Kunden und Partner sind extern.',
  'adm.name': 'Name',
  'adm.email': 'E-Mail',
  'adm.organisation': 'Organisation',
  'adm.type': 'Typ',
  'adm.admin': 'Administrator',
  'adm.guest': 'Gast',
  'adm.status': 'Status',
  'adm.addUser': 'Benutzer anlegen',
  'adm.addOrg': 'Organisation anlegen',
  'adm.selectOrg': 'Organisation wählen',

  'projects.start': 'Start',
  'projects.end': 'Ende',
  'waves.actualGolive': 'Go-live (Ist)',
  'roles.title': 'Rollen und Rechte',
  'roles.hint': 'Rollen definieren und ankreuzen, welche Rechte jede Rolle gibt. Eine als „extern" markierte Rolle darf Kunden- und Partnerbenutzern zugewiesen werden. Änderungen gelten sofort.',
  'roles.key': 'Schlüssel',
  'roles.name': 'Name',
  'roles.description': 'Beschreibung',
  'roles.external': 'Extern erlaubt',
  'roles.add': 'Rolle anlegen',
  'roles.matrix': 'Rechte-Matrix',
  'roles.permission': 'Recht',

  'grid.search': 'In allen Spalten suchen …',
  'grid.resetFilters': 'Filter zurücksetzen',
  'grid.resetColumns': 'Spalten zurücksetzen',
  'grid.exportCsv': 'Export CSV',
  'grid.exportXlsx': 'Excel exportieren (.xlsx)',

  'projects.title': 'Projekte',
  'projects.none': 'Noch keine Projekte.',
  'projects.code': 'Code',
  'projects.name': 'Name',
  'projects.landscape': 'Landschaft',
  'projects.status': 'Status',
  'projects.new': 'Neues Projekt',
  'projects.openHint': 'Projektcode anklicken, um das Projekt zu öffnen. Andere Zellen per Doppelklick bearbeiten.',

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
  'nav.projects': 'Projekte',
  'nav.configurator': 'Konfigurator',

  'waves.id': 'Wave-ID',
  'waves.idInvalid': 'Entspricht nicht dem ID-Muster: {pattern}',

  'cfg.title': 'Konfigurator',
  'cfg.adminOnly': 'Nur Administratoren können diese Einstellungen ändern.',
  'cfg.saved': 'Einstellungen gespeichert.',
  'cfg.save': 'Speichern',
  'cfg.reset': 'Änderungen verwerfen',
  'cfg.branding': 'Erscheinungsbild',
  'cfg.appTitle': 'Titel der Anwendung',
  'cfg.customerName': 'Name des Kunden',
  'cfg.companyLogo': 'Firmenlogo (https-Adresse)',
  'cfg.customerLogo': 'Kundenlogo (https-Adresse)',
  'cfg.logoHint': 'Logos werden nicht in der Datenbank gespeichert. Gib die Adresse eines Bildes an, das über https erreichbar ist.',
  'cfg.preview': 'Vorschau',
  'cfg.defaults': 'Voreinstellungen',
  'cfg.defaultLanguage': 'Standardsprache',
  'cfg.defaultLanguageHint': 'Gilt für Benutzer, die selbst keine Sprache gewählt haben.',
  'cfg.patterns': 'ID-Muster',
  'cfg.patternsHint': 'Regulärer Ausdruck (JavaScript-Syntax), dem IDs entsprechen müssen. Leer lassen für keine Einschränkung.',
  'cfg.pattern.wave_id': 'Wave-ID',
  'cfg.pattern.object_id': 'ID des Migrationsobjekts',
  'cfg.pattern.site_id': 'Standort-ID',
  'cfg.pattern.system_id': 'System-ID',
  'cfg.testValue': 'Testwert',
  'cfg.testOk': 'passt',
  'cfg.testBad': 'passt nicht',
  'cfg.regexInvalid': 'Kein gültiger regulärer Ausdruck',
  'tab.members': 'Mitglieder',
  'members.user': 'Benutzer',
  'members.email': 'E-Mail',
  'members.organisation': 'Organisation',
  'members.role': 'Rolle',
  'members.from': 'Gültig ab (JJJJ-MM-TT)',
  'members.to': 'Gültig bis (JJJJ-MM-TT)',
  'members.add': 'Mitglied hinzufügen',
  'members.remove': 'Entfernen',
  'members.none': 'Noch keine Mitglieder.',
  'members.selectUser': 'Benutzer wählen',
  'members.selectRole': 'Rolle wählen',
  'members.externalRole': '(extern erlaubt)',

  'auth.noAccess': 'Du hast noch keinen Zugriff auf ein Projekt.',
  'auth.devUser': 'Testen als',
  'auth.readOnly': 'Nur lesend: Du darfst das nicht ändern.',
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
  /** Standardsprache des Mandanten: wirkt nur, solange der Benutzer keine eigene Wahl getroffen hat. */
  applyDefaultLang: (lang: Lang) => void;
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

  const applyDefaultLang = useCallback((next: Lang) => {
    try {
      if (localStorage.getItem(STORAGE_KEY)) return;
    } catch {
      /* Speicher nicht verfuegbar: Standard anwenden */
    }
    setLangState(next);
  }, []);

  const value = useMemo<I18n>(
    () => ({
      lang,
      setLang,
      applyDefaultLang,
      t: (key, params) => {
        let text = DICTIONARIES[lang][key];
        if (params) for (const [k, v] of Object.entries(params)) text = text.split(`{${k}}`).join(String(v));
        return text;
      },
    }),
    [lang, setLang, applyDefaultLang],
  );

  return <Ctx.Provider value={value}>{children}</Ctx.Provider>;
}

export function useI18n(): I18n {
  const ctx = useContext(Ctx);
  if (!ctx) throw new Error('useI18n ausserhalb von I18nProvider verwendet');
  return ctx;
}
