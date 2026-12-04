import { describe, expect, it } from 'vitest';
import {
  DEFAULT_ID_HINT,
  DELIVERABLE_ID_HINT,
  DELIVERABLE_ID_PATTERN,
  DEFAULT_ID_PATTERN,
  DEFAULT_SETTINGS,
  DEFAULT_WAVE_ID_PATTERN,
  idPatternMessage,
  matchesPattern,
  mergeSettings,
  settingsSchema,
} from './settings.schemas';

describe('ID-Standardmuster', () => {
  const ok = ['W1', 'W_1', 'WAVE 1', 'CH-W1', 'A', '1', '_', 'A B-C', 'EU_WAVE-2', 'ABCDEFGHIJ'];
  const bad = ['w1', ' W1', 'W1 ', '-W1', 'W1-', '', 'W#1', 'Welle', 'A  ', 'ä', 'ABCDEFGHIJK'];
  it.each(ok)('erlaubt %j', (v) => expect(matchesPattern(DEFAULT_WAVE_ID_PATTERN, v)).toBe(true));
  it.each(bad)('lehnt %j ab', (v) => expect(matchesPattern(DEFAULT_WAVE_ID_PATTERN, v)).toBe(false));
  it('entspricht der Vorgabe (1-10 Zeichen)', () => {
    expect(DEFAULT_ID_PATTERN).toBe('^(?=.{1,10}$)[A-Z0-9_](?:[A-Z0-9_ -]*[A-Z0-9_])?$');
  });
  it('ohne Muster ist alles erlaubt', () => {
    expect(matchesPattern(null, 'irgendwas')).toBe(true);
  });
});

describe('Muster fuer Deliverable-IDs', () => {
  it.each(['N/R', 'DMS', 'SATP_R', 'DVP_R', 'A/B-C'])('erlaubt %j', (v) => expect(matchesPattern(DELIVERABLE_ID_PATTERN, v)).toBe(true));
  it.each(['/NR', 'NR/', 'n/r', 'ABCDEFGHIJK'])('lehnt %j ab', (v) => expect(matchesPattern(DELIVERABLE_ID_PATTERN, v)).toBe(false));
  it('ist Standard fuer deliverable_id, mit eigenem Hinweis', () => {
    const s = mergeSettings({});
    expect(s.id_patterns.deliverable_id).toBe(DELIVERABLE_ID_PATTERN);
    expect(s.id_pattern_hints.deliverable_id).toBe(DELIVERABLE_ID_HINT);
    expect(s.id_patterns.wave_id).toBe(DEFAULT_ID_PATTERN);
  });
});

describe('Hinweis zum ID-Muster', () => {
  it('Standard-Hinweis nur zum Standardmuster, gespeicherter Hinweis gewinnt', () => {
    expect(mergeSettings({}).id_pattern_hints.wave_id).toBe(DEFAULT_ID_HINT);
    expect(mergeSettings({ id_patterns: { site_id: '^[A-Z]{2}$' } }).id_pattern_hints.site_id).toBeNull();
    expect(mergeSettings({ id_pattern_hints: { site_id: 'two letters' } }).id_pattern_hints.site_id).toBe('two letters');
  });
  it('Fehlermeldung: Hinweis, sonst Muster', () => {
    expect(idPatternMessage('wave_id', 'w1', DEFAULT_ID_PATTERN, DEFAULT_ID_HINT)).toBe(`wave_id "w1" is invalid: ${DEFAULT_ID_HINT}`);
    expect(idPatternMessage('site_id', 'x', '^[A-Z]$', null)).toBe('site_id "x" is invalid: must match ^[A-Z]$');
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

  it('Hinweis: leer = kein Hinweis, hoechstens 200 Zeichen', () => {
    expect(settingsSchema.parse({ ...base, id_pattern_hints: { ...base.id_pattern_hints, wave_id: ' ' } }).id_pattern_hints.wave_id).toBeNull();
    expect(settingsSchema.safeParse({ ...base, id_pattern_hints: { ...base.id_pattern_hints, wave_id: 'x'.repeat(201) } }).success).toBe(false);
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
