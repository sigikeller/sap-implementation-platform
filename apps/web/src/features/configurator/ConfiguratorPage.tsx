import { CSSProperties, useEffect, useState } from 'react';
import { Button } from '@ui5/webcomponents-react/Button';
import { Input } from '@ui5/webcomponents-react/Input';
import { Label } from '@ui5/webcomponents-react/Label';
import { MessageStrip } from '@ui5/webcomponents-react/MessageStrip';
import { Option } from '@ui5/webcomponents-react/Option';
import { Select } from '@ui5/webcomponents-react/Select';
import { Title } from '@ui5/webcomponents-react/Title';
import { api, ID_KINDS, MAX_ID_LENGTH, Settings } from '../../lib/api';
import { LANGS, Lang, TextKey, useI18n } from '../../lib/i18n';
import { useSettings } from '../../lib/settings';
import { inputValue, optionValue } from '../../lib/ui5';
import { LookupsAdmin } from './LookupsAdmin';
import { RolesAdmin } from './RolesAdmin';
import { UsersAdmin } from './UsersAdmin';

type PatternKey = keyof Settings['id_patterns'];
const PATTERN_KEYS: PatternKey[] = [...ID_KINDS];

const FIELD: CSSProperties = { display: 'flex', flexDirection: 'column', gap: '0.25rem', minWidth: 320 };

/** Gibt true zurueck, wenn der Text als regulaerer Ausdruck gueltig ist (leer = gueltig, kein Muster). */
function isValidRegex(source: string): boolean {
  if (!source) return true;
  try {
    new RegExp(source);
    return true;
  } catch {
    return false;
  }
}

function PatternRow({ kind, value, onChange, hint, onHintChange }: { kind: PatternKey; value: string; onChange: (v: string) => void; hint: string; onHintChange: (v: string) => void }) {
  const { t } = useI18n();
  const [sample, setSample] = useState('');
  const valid = isValidRegex(value);
  const verdict = !sample || !value || !valid ? null : new RegExp(value).test(sample);
  return (
    <div className="toolbar" style={{ alignItems: 'flex-start' }}>
      <div style={FIELD}>
        <Label>{t(`cfg.pattern.${kind}` as TextKey)}</Label>
        <Input
          value={value}
          onInput={(e) => onChange(inputValue(e))}
          valueState={valid ? 'None' : 'Negative'}
          valueStateMessage={<div>{t('cfg.regexInvalid')}</div>}
          style={{ fontFamily: 'monospace' }}
        />
      </div>
      <div style={FIELD}>
        <Label>{t('cfg.patternHint')}</Label>
        <Input value={hint} maxlength={200} placeholder="max. 10 characters capital A-Z 0-9 _ -" onInput={(e) => onHintChange(inputValue(e))} />
      </div>
      <div style={{ ...FIELD, minWidth: 200 }}>
        <Label>{t('cfg.testValue')}</Label>
        <Input
          value={sample}
          onInput={(e) => setSample(inputValue(e).toUpperCase())}
          valueState={verdict === null ? 'None' : verdict ? 'Positive' : 'Negative'}
          valueStateMessage={<div>{verdict ? t('cfg.testOk') : hint || t('cfg.testBad')}</div>}
        />
      </div>
    </div>
  );
}

function LogoField({ label, value, onChange }: { label: string; value: string; onChange: (v: string) => void }) {
  const { t } = useI18n();
  return (
    <div className="toolbar" style={{ alignItems: 'flex-end' }}>
      <div style={FIELD}>
        <Label>{label}</Label>
        <Input value={value} onInput={(e) => onChange(inputValue(e))} placeholder="https://" />
      </div>
      {value.startsWith('https://') && (
        <div style={{ display: 'flex', flexDirection: 'column', gap: '0.25rem' }}>
          <Label>{t('cfg.preview')}</Label>
          <img src={value} alt="" style={{ height: 40, maxWidth: 200, objectFit: 'contain' }} />
        </div>
      )}
    </div>
  );
}

/** Konfigurator: Mandanten-Einstellungen. Anzeigen duerfen alle, aendern nur Administratoren (die API prueft). */
export function ConfiguratorPage() {
  const { t } = useI18n();
  const { settings, me, reload } = useSettings();
  const isAdmin = Boolean(me?.is_admin);

  const [title, setTitle] = useState('');
  const [customer, setCustomer] = useState('');
  const [companyLogo, setCompanyLogo] = useState('');
  const [customerLogo, setCustomerLogo] = useState('');
  const [language, setLanguage] = useState<Lang>('en');
  const [patterns, setPatterns] = useState<Record<PatternKey, string>>(() => Object.fromEntries(PATTERN_KEYS.map((k) => [k, ''])) as Record<PatternKey, string>);
  const [hints, setHints] = useState<Record<PatternKey, string>>(() => Object.fromEntries(PATTERN_KEYS.map((k) => [k, ''])) as Record<PatternKey, string>);
  const [patternKind, setPatternKind] = useState<PatternKey>('wave_id');
  const [message, setMessage] = useState<{ type: 'Positive' | 'Negative'; text: string } | null>(null);

  const load = () => {
    setTitle(settings.branding.app_title);
    setCustomer(settings.branding.customer_name ?? '');
    setCompanyLogo(settings.branding.company_logo_url ?? '');
    setCustomerLogo(settings.branding.customer_logo_url ?? '');
    setLanguage(settings.defaults.language);
    setPatterns(Object.fromEntries(PATTERN_KEYS.map((k) => [k, settings.id_patterns[k] ?? ''])) as Record<PatternKey, string>);
    setHints(Object.fromEntries(PATTERN_KEYS.map((k) => [k, settings.id_pattern_hints?.[k] ?? ''])) as Record<PatternKey, string>);
    setMessage(null);
  };

  // Formular fuellen, sobald die Einstellungen geladen sind
  useEffect(load, [settings]); // eslint-disable-line react-hooks/exhaustive-deps

  const allValid = PATTERN_KEYS.every((k) => isValidRegex(patterns[k]));

  const save = async () => {
    const body: Settings = {
      branding: { app_title: title, customer_name: customer || null, company_logo_url: companyLogo || null, customer_logo_url: customerLogo || null },
      defaults: { language },
      id_patterns: Object.fromEntries(PATTERN_KEYS.map((k) => [k, patterns[k] || null])) as Settings['id_patterns'],
      id_pattern_hints: Object.fromEntries(PATTERN_KEYS.map((k) => [k, hints[k].trim() || null])) as Settings['id_pattern_hints'],
    };
    try {
      await api.saveSettings(body);
      await reload();
      setMessage({ type: 'Positive', text: t('cfg.saved') });
    } catch (e) {
      setMessage({ type: 'Negative', text: (e as Error).message });
    }
  };

  return (
    <div style={{ overflow: 'auto', flex: 1, display: 'flex', flexDirection: 'column', gap: '0.75rem' }}>
      <Title level="H2">{t('cfg.title')}</Title>
      {!isAdmin && (
        <MessageStrip design="Information" hideCloseButton>
          {t('cfg.adminOnly')}
        </MessageStrip>
      )}
      {message && (
        <MessageStrip design={message.type} onClose={() => setMessage(null)}>
          {message.text}
        </MessageStrip>
      )}

      <section className="panel">
        <Title level="H4">{t('cfg.branding')}</Title>
        <div className="toolbar" style={{ alignItems: 'flex-start' }}>
          <div style={FIELD}>
            <Label>{t('cfg.appTitle')}</Label>
            <Input value={title} maxlength={60} disabled={!isAdmin} onInput={(e) => setTitle(inputValue(e))} />
          </div>
          <div style={FIELD}>
            <Label>{t('cfg.customerName')}</Label>
            <Input value={customer} maxlength={100} disabled={!isAdmin} onInput={(e) => setCustomer(inputValue(e))} />
          </div>
        </div>
        <p style={{ color: 'var(--sapContent_LabelColor, #556b82)' }}>{t('cfg.logoHint')}</p>
        <fieldset disabled={!isAdmin} style={{ border: 'none', padding: 0, margin: 0 }}>
          <LogoField label={t('cfg.companyLogo')} value={companyLogo} onChange={setCompanyLogo} />
          <LogoField label={t('cfg.customerLogo')} value={customerLogo} onChange={setCustomerLogo} />
        </fieldset>
      </section>

      <section className="panel">
        <Title level="H4">{t('cfg.defaults')}</Title>
        <div style={FIELD}>
          <Label>{t('cfg.defaultLanguage')}</Label>
          <Select disabled={!isAdmin} style={{ width: '12rem' }} onChange={(e) => setLanguage(optionValue(e) as Lang)}>
            {(Object.keys(LANGS) as Lang[]).map((l) => (
              <Option key={l} value={l} selected={language === l}>
                {LANGS[l]}
              </Option>
            ))}
          </Select>
          <span style={{ color: 'var(--sapContent_LabelColor, #556b82)' }}>{t('cfg.defaultLanguageHint')}</span>
        </div>
      </section>

      <section className="panel">
        <Title level="H4">{t('cfg.patterns')}</Title>
        <p style={{ color: 'var(--sapContent_LabelColor, #556b82)' }}>{t('cfg.patternsHint', { n: MAX_ID_LENGTH })}</p>
        <div className="toolbar" style={{ alignItems: 'center' }}>
          <Label>{t('cfg.patternId')}</Label>
          <Select style={{ minWidth: '16rem' }} accessibleName={t('cfg.patternId')} onChange={(e) => setPatternKind(optionValue(e) as PatternKey)}>
            {PATTERN_KEYS.map((k) => (
              <Option key={k} value={k} selected={k === patternKind}>
                {t(`cfg.pattern.${k}` as TextKey)}
                {isValidRegex(patterns[k]) ? '' : ' ⚠'}
              </Option>
            ))}
          </Select>
        </div>
        <fieldset disabled={!isAdmin} style={{ border: 'none', padding: 0, margin: 0 }}>
          <PatternRow
            key={patternKind}
            kind={patternKind}
            value={patterns[patternKind]}
            onChange={(v) => setPatterns((p) => ({ ...p, [patternKind]: v }))}
            hint={hints[patternKind]}
            onHintChange={(v) => setHints((h) => ({ ...h, [patternKind]: v }))}
          />
        </fieldset>
      </section>

      {isAdmin && (
        <div className="toolbar">
          <Button design="Emphasized" disabled={!allValid || !title.trim()} onClick={() => void save()}>
            {t('cfg.save')}
          </Button>
          <Button design="Transparent" onClick={load}>
            {t('cfg.reset')}
          </Button>
        </div>
      )}

      {isAdmin && <LookupsAdmin />}
      {isAdmin && <RolesAdmin />}
      {isAdmin && <UsersAdmin />}
    </div>
  );
}
