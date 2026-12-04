import { FormEvent, useCallback, useEffect, useMemo, useState } from 'react';
import { Button } from '@ui5/webcomponents-react/Button';
import { Input } from '@ui5/webcomponents-react/Input';
import { Label } from '@ui5/webcomponents-react/Label';
import { MessageStrip } from '@ui5/webcomponents-react/MessageStrip';
import { Option } from '@ui5/webcomponents-react/Option';
import { Select } from '@ui5/webcomponents-react/Select';
import { Title } from '@ui5/webcomponents-react/Title';
import { api, LookupRow } from '../../lib/api';
import { FioriGrid, GridColumn } from '../../components/grid/FioriGrid';
import { TextKey, useI18n } from '../../lib/i18n';
import { inputValue, optionValue } from '../../lib/ui5';
import { reloadLookups } from '../../lib/lookups';

/** Pflegbare Auswahllisten (wie CONFIGURABLE_LISTS in der API; die API prueft selbst). */
export const LOOKUP_LIST_KEYS = [
  'document_type',
  'transformation_type',
  'mapping_rule',
  'field_usage',
  'data_classification',
  'interface_type',
  'protocol',
  'pattern',
  'org_type',
  'landscape_type',
  'project_status',
  'wave_status',
  'object_status',
  'mapping_status',
  'load_cycle_status',
  'load_cycle_type',
  'system_type',
  'system_tier',
  'unit_level',
  'scope_value',
  'migration_approach',
  'complexity',
  'deliverable_area',
  'deliverable_document_type',
  'store_location',
  'deliverable_formality',
] as const;

/**
 * Auswahllisten (lookup_value) pflegen: Werte anlegen, Text und Reihenfolge aendern, deaktivieren.
 * Der Schluessel ist nach dem Anlegen fest (Importe und Exporte verwenden ihn); Werte werden deaktiviert statt geloescht.
 */
export function LookupsAdmin() {
  const { t } = useI18n();
  const [rows, setRows] = useState<LookupRow[]>([]);
  const [list, setList] = useState<string>(LOOKUP_LIST_KEYS[0]);
  const [key, setKey] = useState('');
  const [label, setLabel] = useState('');
  const [error, setError] = useState<string | null>(null);

  const load = useCallback(async () => {
    try {
      setRows(await api.listAdminLookups());
    } catch (e) {
      setError((e as Error).message);
    }
  }, []);
  useEffect(() => {
    void load();
  }, [load]);

  const run = async (fn: () => Promise<unknown>) => {
    try {
      await fn();
      setError(null);
      return true;
    } catch (e) {
      setError((e as Error).message);
      return false;
    } finally {
      await load();
      void reloadLookups();
    }
  };

  const listName = (k: string) => t(`lists.${k}` as TextKey);
  const visible = useMemo(() => rows.filter((r) => r.list_key === list), [rows, list]);

  const columns = useMemo<GridColumn<LookupRow>[]>(
    () => [
      { field: 'key', headerName: t('lists.f.key'), maxWidth: 220 },
      { field: 'label', headerName: t('lists.f.label'), editor: 'text', minWidth: 280 },
      { field: 'sort_order', headerName: t('lists.f.sort_order'), editor: 'number', align: 'end', maxWidth: 160 },
      { field: 'is_active', headerName: t('lists.f.is_active'), editor: 'boolean', maxWidth: 140 },
      { field: 'protected', headerName: t('lists.f.protected'), maxWidth: 160, format: (v) => (v ? t('lists.protectedYes') : '') },
    ],
    [t],
  );

  const onEdit = (row: LookupRow, field: string, value: unknown) => {
    if (field === 'is_active' && value === false && row.protected) {
      setError(t('lists.protectedHint'));
      void load();
      return;
    }
    if (field === 'label' && (typeof value !== 'string' || value.trim() === '')) {
      setError(t('lists.labelRequired'));
      void load();
      return;
    }
    if (field === 'sort_order' && (value === null || value === '')) {
      void load();
      return;
    }
    void run(() => api.updateLookup(row.id, { [field]: value }));
  };

  const add = async (e: FormEvent) => {
    e.preventDefault();
    if (await run(() => api.createLookup({ list_key: list, key: key.trim(), label: label.trim() }))) {
      setKey('');
      setLabel('');
    }
  };

  return (
    <section className="panel" style={{ display: 'flex', flexDirection: 'column', gap: '0.5rem' }}>
      <Title level="H4">{t('lists.title')}</Title>
      <p style={{ color: 'var(--sapContent_LabelColor, #556b82)' }}>{t('lists.hint')}</p>
      {error && (
        <MessageStrip design="Negative" onClose={() => setError(null)}>
          {error}
        </MessageStrip>
      )}
      <div className="toolbar" style={{ alignItems: 'center' }}>
        <Label>{t('lists.list')}</Label>
        <Select style={{ minWidth: '16rem' }} accessibleName={t('lists.list')} onChange={(e) => setList(optionValue(e))}>
          {LOOKUP_LIST_KEYS.map((k) => (
            <Option key={k} value={k} selected={k === list}>
              {listName(k)}
            </Option>
          ))}
        </Select>
      </div>
      <form className="toolbar" onSubmit={(e) => void add(e)}>
        <Input placeholder={t('lists.f.key')} value={key} maxlength={50} onInput={(e) => setKey(inputValue(e))} style={{ width: 160 }} />
        <Input placeholder={t('lists.f.label')} value={label} maxlength={200} onInput={(e) => setLabel(inputValue(e))} style={{ minWidth: 320 }} />
        <Button design="Emphasized" type="Submit" disabled={!key.trim() || !label.trim()}>
          {t('lists.add')}
        </Button>
      </form>
      <div style={{ height: 360, display: 'flex', flexDirection: 'column' }}>
        <FioriGrid rows={visible} columns={columns} getRowId={(r) => r.id} onCellEdit={onEdit} exportName={`list-${list}`} gridKey="lookup-values" />
      </div>
    </section>
  );
}
