import { ReactNode, useEffect, useState } from 'react';
import { Bar } from '@ui5/webcomponents-react/Bar';
import { Button } from '@ui5/webcomponents-react/Button';
import { Dialog } from '@ui5/webcomponents-react/Dialog';
import { Input } from '@ui5/webcomponents-react/Input';
import { Label } from '@ui5/webcomponents-react/Label';
import { Option } from '@ui5/webcomponents-react/Option';
import { Select } from '@ui5/webcomponents-react/Select';
import { TextArea } from '@ui5/webcomponents-react/TextArea';
import { Title } from '@ui5/webcomponents-react/Title';
import type { MappingLookups } from '../../lib/api';
import type { FieldDef } from './mappingFields';
import { toApiValue } from './mappingFields';
import { useI18n } from '../../lib/i18n';
import { inputValue, optionValue } from '../../lib/ui5';

export interface DialogSection {
  title?: string;
  fields: FieldDef[];
}

interface Props {
  open: boolean;
  title: string;
  sections: DialogSection[];
  /** Beschriftung eines Feldes (Uebersetzung) */
  labelOf: (name: string) => string;
  /** Aktueller Datensatz; leer bei neuem Datensatz */
  record: Record<string, unknown>;
  /** neuer Datensatz: alle gefuellten Felder werden gesendet, sonst nur die geaenderten */
  isNew?: boolean;
  lookups: MappingLookups;
  sites: { id: string; site_id: string; site_name: string }[];
  systems: { id: string; system_id: string; system_name: string }[];
  canWrite: boolean;
  /** Inhalt oberhalb der Felder (z. B. Objekt-Auswahl) */
  top?: ReactNode;
  /** Inhalt unterhalb der Felder (z. B. Kommentar-Log) */
  bottom?: ReactNode;
  /** Pflichtangabe vor dem Speichern, z. B. Objekt gewaehlt */
  canSubmit?: boolean;
  onSave: (patch: Record<string, unknown>) => Promise<boolean>;
  onClose: () => void;
}

const asText = (v: unknown): string => (v === null || v === undefined ? '' : String(v));

/**
 * Detail-Fenster: zeigt alle Felder eines Datensatzes in Abschnitten und laesst Aenderungen zu.
 * Ohne Schreibrecht sind alle Felder gesperrt. Gesendet werden nur geaenderte Felder (bei neuen alle gefuellten).
 */
export function FieldsDialog({ open, title, sections, labelOf, record, isNew = false, lookups, sites, systems, canWrite, top, bottom, canSubmit = true, onSave, onClose }: Props) {
  const { t } = useI18n();
  const [draft, setDraft] = useState<Record<string, string>>({});
  const [busy, setBusy] = useState(false);

  // Beim Oeffnen bzw. Datensatzwechsel mit den gespeicherten Werten fuellen
  useEffect(() => {
    if (!open) return;
    const next: Record<string, string> = {};
    for (const s of sections) for (const f of s.fields) next[f.name] = asText(record[f.name]);
    setDraft(next);
  }, [open, record]); // eslint-disable-line react-hooks/exhaustive-deps

  const set = (name: string, value: string) => setDraft((d) => ({ ...d, [name]: value }));

  const save = async () => {
    const patch: Record<string, unknown> = {};
    for (const s of sections) {
      for (const f of s.fields) {
        const now = draft[f.name] ?? '';
        const before = asText(record[f.name]);
        if (isNew ? now !== '' : now !== before) patch[f.name] = toApiValue(f.kind, now);
      }
    }
    if (!isNew && Object.keys(patch).length === 0) {
      onClose();
      return;
    }
    setBusy(true);
    try {
      if (await onSave(patch)) onClose();
    } finally {
      setBusy(false);
    }
  };

  const widget = (f: FieldDef) => {
    const value = draft[f.name] ?? '';
    const disabled = !canWrite;
    switch (f.kind) {
      case 'area':
        return <TextArea rows={3} value={value} disabled={disabled} onInput={(e) => set(f.name, inputValue(e))} style={{ width: '100%' }} />;
      case 'int':
        return <Input type="Number" value={value} disabled={disabled} onInput={(e) => set(f.name, inputValue(e))} style={{ width: '100%' }} />;
      case 'bool':
        return (
          <Select disabled={disabled} style={{ width: '100%' }} onChange={(e) => set(f.name, optionValue(e))}>
            <Option value="" selected={value === ''}>{t('map.empty')}</Option>
            <Option value="true" selected={value === 'true'}>{t('map.yes')}</Option>
            <Option value="false" selected={value === 'false'}>{t('map.no')}</Option>
          </Select>
        );
      case 'site':
      case 'system':
      case 'lookup': {
        const options =
          f.kind === 'site'
            ? sites.map((s) => ({ id: s.id, text: `${s.site_id} – ${s.site_name}` }))
            : f.kind === 'system'
              ? systems.map((s) => ({ id: s.id, text: `${s.system_id} – ${s.system_name}` }))
              : (lookups[f.list ?? ''] ?? []).map((l) => ({ id: l.id, text: l.label }));
        return (
          <Select disabled={disabled} style={{ width: '100%' }} onChange={(e) => set(f.name, optionValue(e))}>
            <Option value="" selected={value === ''}>{t('map.empty')}</Option>
            {options.map((o) => (
              <Option key={o.id} value={o.id} selected={value === o.id}>
                {o.text}
              </Option>
            ))}
          </Select>
        );
      }
      default:
        return <Input value={value} disabled={disabled} onInput={(e) => set(f.name, inputValue(e))} style={{ width: '100%' }} />;
    }
  };

  return (
    <Dialog
      open={open}
      headerText={title}
      style={{ width: 'min(960px, 96vw)' }}
      onClose={onClose}
      footer={
        <Bar
          design="Footer"
          endContent={
            <>
              {canWrite && (
                <Button design="Emphasized" disabled={busy || !canSubmit} onClick={() => void save()}>
                  {t('map.save')}
                </Button>
              )}
              <Button design="Transparent" onClick={onClose}>
                {canWrite ? t('map.cancel') : t('common.close')}
              </Button>
            </>
          }
        />
      }
    >
      <div style={{ display: 'flex', flexDirection: 'column', gap: '1rem', padding: '0.25rem' }}>
        {top}
        {sections.map((s, i) => (
          <section key={i}>
            {s.title && <Title level="H5">{s.title}</Title>}
            <div style={{ display: 'grid', gridTemplateColumns: 'repeat(auto-fit, minmax(280px, 1fr))', gap: '0.75rem 1rem', marginTop: '0.5rem' }}>
              {s.fields.map((f) => (
                <div key={f.name} style={{ display: 'flex', flexDirection: 'column', gap: '0.25rem', gridColumn: f.kind === 'area' ? '1 / -1' : undefined }}>
                  <Label>{labelOf(f.name)}</Label>
                  {widget(f)}
                </div>
              ))}
            </div>
          </section>
        ))}
        {bottom}
      </div>
    </Dialog>
  );
}
