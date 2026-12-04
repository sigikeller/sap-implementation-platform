import { FormEvent, ReactNode, useMemo, useState } from 'react';
import { Button } from '@ui5/webcomponents-react/Button';
import { Input } from '@ui5/webcomponents-react/Input';
import { Option } from '@ui5/webcomponents-react/Option';
import { Select } from '@ui5/webcomponents-react/Select';
import { DeliverableRow } from '../../lib/api';
import { useLookups } from '../../lib/lookups';
import { TextKey, useI18n } from '../../lib/i18n';
import { FioriGrid, GridColumn, GridComments } from '../../components/grid/FioriGrid';
import { IdInput, useIdCheck } from '../../components/id/IdInput';
import { inputValue, optionValue } from '../../lib/ui5';
import { EditFn, fieldEdit, gridActions, RowActions } from './gridSupport';

/** Auswahlfelder der Deliverables: Feld -> Auswahlliste (im Konfigurator pflegbar) */
export const DELIVERABLE_LISTS = {
  area: 'deliverable_area',
  document_type: 'deliverable_document_type',
  store_location: 'store_location',
  formality: 'deliverable_formality',
} as const;

/** Parent-Spalte: Deliverable-ID -> UUID (leer = kein Parent); unbekannte ID = undefined (Aenderung wird nicht gesendet) */
export function parentRefFor(rows: { id: string; deliverable_id: string }[], key: unknown): string | null | undefined {
  const k = String(key ?? '').trim();
  if (k === '') return null;
  return rows.find((r) => r.deliverable_id === k)?.id;
}

export interface DeliverableCreate {
  deliverable_id: string;
  name: string;
  area?: string;
  document_type?: string;
  store_location?: string;
  formality?: string;
}

/**
 * Project Deliverables: eine Zeile je Deliverable (z. B. DMS Data Migration Strategy, Word/pdf, eDMS, Formal).
 * Parent = Deliverable-ID desselben Projekts (auch die eigene = Kopf einer Gruppe). Gruppierbar nach Area oder Parent.
 */
export function DeliverablesTab({
  rows,
  allRows,
  canWrite,
  onEdit,
  actions,
  onCreate,
  importer,
  commentsCfg,
}: {
  rows: DeliverableRow[];
  /** aktive Deliverables (Auswahl fuer Parent) */
  allRows: DeliverableRow[];
  canWrite: boolean;
  onEdit: EditFn;
  actions: RowActions;
  onCreate: (b: DeliverableCreate) => Promise<boolean>;
  importer?: ReactNode;
  commentsCfg?: GridComments;
}) {
  const { t } = useI18n();
  const { keys, label } = useLookups();
  const [id, setId] = useState('');
  const idError = useIdCheck('deliverable_id')(id);
  const [name, setName] = useState('');
  const [choice, setChoice] = useState<Partial<Record<keyof typeof DELIVERABLE_LISTS, string>>>({});

  const columns = useMemo<GridColumn<DeliverableRow>[]>(() => {
    const listColumn = (field: keyof typeof DELIVERABLE_LISTS, header: TextKey, minWidth: number): GridColumn<DeliverableRow> => ({
      field,
      headerName: t(header),
      editor: { options: ['', ...keys(DELIVERABLE_LISTS[field])] },
      format: (v) => label(DELIVERABLE_LISTS[field], v as string),
      minWidth,
      maxWidth: minWidth + 60,
    });
    return [
      listColumn('area', 'dlv.f.area', 140),
      { field: 'deliverable_id', headerName: t('dlv.f.deliverable_id'), editor: 'upper', minWidth: 130, maxWidth: 160 },
      { field: 'name', headerName: t('dlv.f.name'), editor: 'text', minWidth: 220 },
      { field: 'description', headerName: t('dlv.f.description'), editor: 'longtext', minWidth: 280 },
      listColumn('document_type', 'dlv.f.document_type', 140),
      listColumn('store_location', 'dlv.f.store_location', 140),
      {
        field: 'parent_ref_id',
        headerName: t('dlv.f.parent'),
        minWidth: 110,
        maxWidth: 140,
        valueGetter: (r) => r.parent_key ?? '',
        valueSetter: (r, v) => ({ ...r, parent_key: String(v ?? '') || null }),
        editor: { options: ['', ...allRows.map((r) => r.deliverable_id)] },
      },
      { field: 'template', headerName: t('dlv.f.template'), editor: 'text', minWidth: 160, maxWidth: 260 },
      listColumn('formality', 'dlv.f.formality', 120),
      { field: 'note', headerName: t('common.note'), editor: 'longtext', minWidth: 220 },
    ];
  }, [t, keys, label, allRows]);

  const submit = async (e: FormEvent) => {
    e.preventDefault();
    const extra = Object.fromEntries(Object.entries(choice).filter(([, v]) => v));
    const ok = await onCreate({ deliverable_id: id, name, ...extra });
    if (ok) {
      setId('');
      setName('');
    }
  };

  const listSelect = (field: keyof typeof DELIVERABLE_LISTS, header: TextKey) => (
    <Select style={{ width: '10rem' }} accessibleName={t(header)} onChange={(e) => setChoice((c) => ({ ...c, [field]: optionValue(e) }))}>
      <Option value="" selected={!choice[field]}>
        {t(header)}
      </Option>
      {keys(DELIVERABLE_LISTS[field]).map((k) => (
        <Option key={k} value={k} selected={choice[field] === k}>
          {label(DELIVERABLE_LISTS[field], k)}
        </Option>
      ))}
    </Select>
  );

  return (
    <>
      {canWrite && !actions.trash && (
        <form onSubmit={submit} className="toolbar panel">
          {listSelect('area', 'dlv.f.area')}
          <IdInput kind="deliverable_id" placeholder={t('dlv.f.deliverable_id')} value={id} onChange={setId} width={130} />
          <Input required placeholder={t('dlv.f.name')} value={name} onInput={(e) => setName(inputValue(e))} style={{ minWidth: 220 }} />
          {listSelect('document_type', 'dlv.f.document_type')}
          {listSelect('store_location', 'dlv.f.store_location')}
          {listSelect('formality', 'dlv.f.formality')}
          <Button design="Emphasized" type="Submit" disabled={Boolean(idError)}>
            {t('dlv.add')}
          </Button>
          {importer}
        </form>
      )}
      {rows.length === 0 && <p>{t('dlv.none')}</p>}
      <FioriGrid
        rows={rows}
        columns={columns}
        {...gridActions(canWrite, actions)}
        onCellEdit={(row, field, value) => {
          if (field === 'parent_ref_id') {
            const ref = parentRefFor(allRows, value);
            if (ref !== undefined) void onEdit(row.id, { parent_ref_id: ref });
            return;
          }
          fieldEdit(row, field, value, onEdit);
        }}
        getRowId={(r) => r.id}
        exportName="deliverables"
        gridKey="deliverables"
        comments={commentsCfg}
      />
    </>
  );
}
