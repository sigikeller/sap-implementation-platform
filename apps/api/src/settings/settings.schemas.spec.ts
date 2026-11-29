import { describe, expect, it } from 'vitest';
import { DEFAULT_SETTINGS, DEFAULT_WAVE_ID_PATTERN, matchesPattern, mergeSettings, settingsSchema } from './settings.schemas';

describe('Wave-ID-Standardmuster', () => {
  const ok = ['W1', 'W_1', 'WAVE 1', 'CH-W1', 'A', '1', '_', 'A B-C', 'EU_WAVE-2'];
  const bad = ['w1', ' W1', 'W1 ', '-W1', 'W1-', '', 'W#1', 'Welle', 'A  ', 'ä'];
  it.each(ok)('erlaubt %j', (v) => expect(matchesPattern(DEFAULT_WAVE_ID_PATTERN, v)).toBe(true));
  it.each(bad)('lehnt %j ab', (v) => expect(matchesPattern(DEFAULT_WAVE_ID_PATTERN, v)).toBe(false));
  it('ohne Muster ist alles erlaubt', () => {
    expect(matchesPattern(null, 'irgendwas')).toBe(true);
  });
});

describe('settingsSchema', () => {
  const base = JSON.parse(JSON.stringify(DEFAULT_SETTINGS)) as typeof DEFAULT_SETTINGS;

  it('nimmt die Standardwerte an', () => {
    expect(settingsSchema.safeParse(base).success).toBe(true);
  });

  it('lehnt ungueltige regulaere Ausdruecke ab', () => {
    expect(settingsSchema.safeParse({ ...base, id_patterns: { ...base.id_patterns, wave_id: '([A-Z' } }).success).toBe(false);
  });

  it('Logos nur als https-Adresse; leer bedeutet kein Logo', () => {
    const withLogo = (url: string) => ({ ...base, branding: { ...base.branding, company_logo_url: url } });
    expect(settingsSchema.safeParse(withLogo('http://x.ch/l.png')).success).toBe(false);
    expect(settingsSchema.safeParse(withLogo('javascript:alert(1)')).success).toBe(false);
    const ok = settingsSchema.parse(withLogo('https://x.ch/l.png'));
    expect(ok.branding.company_logo_url).toBe('https://x.ch/l.png');
    expect(settingsSchema.parse(withLogo('')).branding.company_logo_url).toBeNull();
  });

  it('merge: gespeicherte Werte ueberschreiben Standard, Rest bleibt', () => {
    const merged = mergeSettings({ branding: { app_title: 'Kunde AG' }, id_patterns: { wave_id: null } });
    expect(merged.branding.app_title).toBe('Kunde AG');
    expect(merged.branding.customer_name).toBeNull();
    expect(merged.id_patterns.wave_id).toBeNull();
    expect(merged.defaults.language).toBe('en');
  });
});
