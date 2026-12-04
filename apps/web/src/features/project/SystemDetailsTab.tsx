import { FormEvent, ReactNode, useMemo, useState } from 'react';
import { Button } from '@ui5/webcomponents-react/Button';
import { Input } from '@ui5/webcomponents-react/Input';
import { Option } from '@ui5/webcomponents-react/Option';
import { Select } from '@ui5/webcomponents-react/Select';
import { SystemDetailRow, SystemRow } from '../../lib/api';
import { useLookups } from '../../lib/lookups';
import { useI18n } from '../../lib/i18n';
import { FioriGrid, GridColumn, GridComments } from '../../components/grid/FioriGrid';
import { IdInput, useIdCheck } from '../../components/id/IdInput';
import { inputValue, optionValue } from '../../lib/ui5';
import { EditFn, fieldEdit, gridActions, RowActions } from './gridSupport';

/** Client (SAP-Mandant): 1-3 Ziffern, wird dreistellig gespeichert (60 -> 060) */
export function normalizeClient(v: string): string | null {
  const s = v.trim();
  return /^[0-9]{1,3}$/.test(s) ? s.padStart(3, '0') : null;
}

export interface SystemDetailCreate {
  system_ref_id: string;
  sid: string;
  client: string;
  tier?: string | null;
  description?: string;
}

/**
 * System Details: Positionen unter einem System (Kopf), eine Zeile je SID und Client, z. B. S4H -> SX4/060 Sandbox,
 * SD4/130 und SD4/150 Development. Gruppiert nach System; Verweise (Objekte, Scope, Mapping) bleiben am Kopf.
 */
export function SystemDetailsTab({
  rows,
  systems,
  canWrite,
  onEdit,
  actions,
  onCreate,
  importer,
  commentsCfg,
}: {
  rows: SystemDetailRow[];
  systems: SystemRow[];
  canWrite: boolean;
  onEdit: EditFn;
  actions: RowActions;
  onCreate: (b: SystemDetailCreate) => Promise<boolean>;
  importer?: ReactNode;
  commentsCfg?: GridComments;
}) {
  const { t } = useI18n();
  const { keys, label } = useLookups();
  const [systemRef, setSystemRef] = useState('');
  const [sid, setSid] = useState('');
  const sidError = useIdCheck('sid')(sid);
  const [client, setClient] = useState('');
  const [tier, setTier] = useState('');
  const [desc, setDesc] = useState('');
  const systemByKey = useMemo(() => new Map(systems.map((s) => [s.system_id, s.id])), [systems]);
  const chosenSystem = systemRef || systems[0]?.id || '';
  const clientOk = normalizeClient(client) !== null;

  const columns = useMemo<GridColumn<SystemDetailRow>[]>(
    () => [
      {
        field: 'system_ref_id',
        headerName: t('sysd.system'),
        minWidth: 150,
        maxWidth: 200,
        valueGetter: (r) => r.system_key,
        valueSetter: (r, v) => ({ ...r, system_key: String(v) }),
        editor: { options: systems.map((s) => s.system_id) },
      },
      { field: 'system_name', headerName: t('systems.name'), minWidth: 180 },
      { field: 'sid', headerName: t('sysd.sid'), editor: 'upper', maxWidth: 120 },
      { field: 'client', headerName: t('sysd.client'), editor: 'text', maxWidth: 110 },
      { field: 'tier', headerName: t('sysd.tier'), editor: { options: ['', ...keys('system_tier')] }, format: (v) => label('system_tier', v as string), maxWidth: 170 },
      { field: 'description', headerName: t('sysd.description'), editor: 'text', minWidth: 220 },
      { field: 'note', headerName: t('common.note'), editor: 'longtext', minWidth: 220 },
    ],
    [t, keys, label, systems],
  );

  const submit = async (e: FormEvent) => {
    e.preventDefault();
    const c = normalizeClient(client);
    if (!chosenSystem || !c) return;
    const ok = await onCreate({ system_ref_id: chosenSystem, sid, client: c, tier: tier || null, ...(desc ? { description: desc } : {}) });
    if (ok) {
      setSid('');
      setClient('');
      setDesc('');
    }
  };

  return (
    <>
      {canWrite && !actions.trash && systems.length > 0 && (
        <form onSubmit={submit} className="toolbar panel">
          <Select style={{ width: '12rem' }} accessibleName={t('sysd.chooseSystem')} onChange={(e) => setSystemRef(optionValue(e))}>
            {systems.map((s) => (
              <Option key={s.id} value={s.id} selected={chosenSystem === s.id}>
                {`${s.system_id} – ${s.system_name}`}
              </Option>
            ))}
          </Select>
          <IdInput kind="sid" placeholder={t('sysd.sid')} value={sid} onChange={setSid} width={110} />
          <Input
            required
            placeholder={t('sysd.client')}
            value={client}
            maxlength={3}
            valueState={client && !clientOk ? 'Negative' : 'None'}
            valueStateMessage={<div>{t('sysd.clientError')}</div>}
            onInput={(e) => setClient(inputValue(e))}
            style={{ width: '6rem' }}
          />
          <Select style={{ width: '10rem' }} accessibleName={t('sysd.tier')} onChange={(e) => setTier(optionValue(e))}>
            <Option value="" selected={tier === ''}>
              {t('sysd.tier')}
            </Option>
            {keys('system_tier').map((k) => (
              <Option key={k} value={k} selected={tier === k}>
                {label('system_tier', k)}
              </Option>
            ))}
          </Select>
          <Input placeholder={t('sysd.description')} value={desc} onInput={(e) => setDesc(inputValue(e))} style={{ minWidth: 200 }} />
          <Button design="Emphasized" type="Submit" disabled={Boolean(sidError) || !clientOk}>
            {t('sysd.add')}
          </Button>
          {importer}
        </form>
      )}
      {rows.length === 0 && <p>{t('sysd.none')}</p>}
      <FioriGrid
        rows={rows}
        columns={columns}
        {...gridActions(canWrite, actions)}
        onCellEdit={(row, field, value) => {
          if (field === 'system_ref_id') {
            const ref = systemByKey.get(String(value ?? ''));
            if (ref) void onEdit(row.id, { system_ref_id: ref });
            return;
          }
          fieldEdit(row, field, value, onEdit);
        }}
        getRowId={(r) => r.id}
        exportName="system_details"
        defaultGroupBy={['system_ref_id']}
        comments={commentsCfg}
      />
    </>
  );
}
