import { createContext, ReactNode, useCallback, useContext, useEffect, useMemo, useState } from 'react';
import { api, ID_KINDS, Me, Settings } from './api';
import { useI18n } from './i18n';

const FALLBACK: Settings = {
  branding: { app_title: 'SAP Project Platform', customer_name: null, company_logo_url: null, customer_logo_url: null },
  defaults: { language: 'en' },
  id_patterns: Object.fromEntries(ID_KINDS.map((k) => [k, null])) as Settings['id_patterns'],
  id_pattern_hints: Object.fromEntries(ID_KINDS.map((k) => [k, null])) as Settings['id_pattern_hints'],
};

interface SettingsCtx {
  settings: Settings;
  me: Me | null;
  reload: () => Promise<void>;
}

const Ctx = createContext<SettingsCtx | null>(null);

/** Prueft einen Wert gegen ein Muster; leeres oder ungueltiges Muster schraenkt nicht ein. */
export function matchesPattern(pattern: string | null | undefined, value: string): boolean {
  if (!pattern) return true;
  try {
    return new RegExp(pattern).test(value);
  } catch {
    return true;
  }
}

/** Laedt Einstellungen und Benutzer einmal beim Start (und nach dem Speichern im Konfigurator). */
export function SettingsProvider({ children }: { children: ReactNode }) {
  const { applyDefaultLang } = useI18n();
  const [settings, setSettings] = useState<Settings>(FALLBACK);
  const [me, setMe] = useState<Me | null>(null);

  const reload = useCallback(async () => {
    try {
      const [s, m] = await Promise.all([api.getSettings(), api.getMe()]);
      setSettings(s);
      setMe(m);
      applyDefaultLang(s.defaults.language);
    } catch {
      /* ohne Einstellungen mit den Standardwerten weiterarbeiten; Fehler zeigen die Seiten selbst */
    }
  }, [applyDefaultLang]);

  useEffect(() => {
    void reload();
  }, [reload]);

  useEffect(() => {
    document.title = settings.branding.app_title;
  }, [settings.branding.app_title]);

  const value = useMemo(() => ({ settings, me, reload }), [settings, me, reload]);
  return <Ctx.Provider value={value}>{children}</Ctx.Provider>;
}

export function useSettings(): SettingsCtx {
  const ctx = useContext(Ctx);
  if (!ctx) throw new Error('useSettings used outside of SettingsProvider');
  return ctx;
}
