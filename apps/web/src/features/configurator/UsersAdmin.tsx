import { FormEvent, useCallback, useEffect, useMemo, useState } from 'react';
import type { CellValueChangedEvent } from 'ag-grid-community';
import { Button } from '@ui5/webcomponents-react/Button';
import { CheckBox } from '@ui5/webcomponents-react/CheckBox';
import { Input } from '@ui5/webcomponents-react/Input';
import { MessageStrip } from '@ui5/webcomponents-react/MessageStrip';
import { Option } from '@ui5/webcomponents-react/Option';
import { Select } from '@ui5/webcomponents-react/Select';
import { Title } from '@ui5/webcomponents-react/Title';
import { AdminUser, api, Organisation } from '../../lib/api';
import { ColDef, DataGrid } from '../../components/grid/DataGrid';
import { useI18n } from '../../lib/i18n';
import { checkedValue, inputValue, optionValue } from '../../lib/ui5';

const ORG_TYPES: Organisation['org_type'][] = ['owner', 'customer', 'si_partner', 'subcontractor', 'vendor'];

/** Benutzer- und Organisationsverwaltung im Konfigurator (nur fuer Administratoren sichtbar; die API prueft selbst). */
export function UsersAdmin() {
  const { t } = useI18n();
  const [users, setUsers] = useState<AdminUser[]>([]);
  const [orgs, setOrgs] = useState<Organisation[]>([]);
  const [error, setError] = useState<string | null>(null);

  const load = useCallback(async () => {
    try {
      const [u, o] = await Promise.all([api.listAdminUsers(), api.listOrganisations()]);
      setUsers(u);
      setOrgs(o);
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
    }
  };

  const orgByName = useMemo(() => new Map(orgs.map((o) => [o.name, o.id])), [orgs]);

  const userColumns = useMemo<ColDef<AdminUser>[]>(
    () => [
      { field: 'display_name', headerName: t('adm.name'), editable: true, minWidth: 200 },
      { field: 'email', headerName: t('adm.email'), editable: true, minWidth: 220 },
      { field: 'organisation', headerName: t('adm.organisation'), editable: true, cellEditor: 'agSelectCellEditor', cellEditorParams: { values: orgs.map((o) => o.name) } },
      { field: 'org_type', headerName: t('adm.type') },
      { field: 'is_tenant_admin', headerName: t('adm.admin'), editable: true, cellDataType: 'boolean', maxWidth: 140 },
      { field: 'is_guest', headerName: t('adm.guest'), editable: true, cellDataType: 'boolean', maxWidth: 120 },
      { field: 'status', headerName: t('adm.status'), editable: true, cellEditor: 'agSelectCellEditor', cellEditorParams: { values: ['active', 'inactive'] }, maxWidth: 140 },
    ],
    [t, orgs],
  );

  const onUserChanged = (e: CellValueChangedEvent<AdminUser>) => {
    const field = e.colDef.field as keyof AdminUser | undefined;
    if (!e.data || !field) return;
    const patch = field === 'organisation' ? { organisation_id: orgByName.get(String(e.newValue)) } : { [field]: e.newValue };
    void run(() => api.updateAdminUser(e.data!.id, patch));
  };

  const orgColumns = useMemo<ColDef<Organisation>[]>(
    () => [
      { field: 'name', headerName: t('adm.name'), editable: true, minWidth: 220 },
      { field: 'org_type', headerName: t('adm.type'), editable: true, cellEditor: 'agSelectCellEditor', cellEditorParams: { values: ORG_TYPES } },
    ],
    [t],
  );

  const onOrgChanged = (e: CellValueChangedEvent<Organisation>) => {
    const field = e.colDef.field;
    if (!e.data || !field) return;
    void run(() => api.updateOrganisation(e.data!.id, { [field]: e.newValue }));
  };

  // Formular Benutzer
  const [uName, setUName] = useState('');
  const [uMail, setUMail] = useState('');
  const [uOrg, setUOrg] = useState('');
  const [uAdmin, setUAdmin] = useState(false);
  const [uGuest, setUGuest] = useState(false);
  const addUser = async (e: FormEvent) => {
    e.preventDefault();
    const ok = await run(() => api.createAdminUser({ display_name: uName, email: uMail, organisation_id: uOrg, is_guest: uGuest, is_tenant_admin: uAdmin && !uGuest }));
    if (ok) {
      setUName('');
      setUMail('');
      setUAdmin(false);
      setUGuest(false);
    }
  };

  // Formular Organisation
  const [oName, setOName] = useState('');
  const [oType, setOType] = useState<Organisation['org_type']>('customer');
  const addOrg = async (e: FormEvent) => {
    e.preventDefault();
    if (await run(() => api.createOrganisation({ name: oName, org_type: oType }))) setOName('');
  };

  return (
    <>
      {error && (
        <MessageStrip design="Negative" onClose={() => setError(null)}>
          {error}
        </MessageStrip>
      )}

      <section className="panel" style={{ display: 'flex', flexDirection: 'column', gap: '0.5rem' }}>
        <Title level="H4">{t('adm.organisations')}</Title>
        <p style={{ color: 'var(--sapContent_LabelColor, #556b82)' }}>{t('adm.orgHint')}</p>
        <form className="toolbar" onSubmit={(e) => void addOrg(e)}>
          <Input placeholder={t('adm.name')} value={oName} onInput={(e) => setOName(inputValue(e))} style={{ minWidth: 240 }} />
          <Select style={{ minWidth: '12rem' }} onChange={(e) => setOType(optionValue(e) as Organisation['org_type'])}>
            {ORG_TYPES.map((o) => (
              <Option key={o} value={o} selected={oType === o}>
                {o}
              </Option>
            ))}
          </Select>
          <Button design="Emphasized" type="Submit" disabled={!oName.trim()}>
            {t('adm.addOrg')}
          </Button>
        </form>
        <div style={{ height: 260, display: 'flex', flexDirection: 'column' }}>
          <DataGrid rows={orgs} columns={orgColumns} getRowId={(r) => r.id} onCellValueChanged={onOrgChanged} onDelete={(row) => void run(() => api.deleteOrganisation(row.id))} exportName="organisations" />
        </div>
      </section>

      <section className="panel" style={{ display: 'flex', flexDirection: 'column', gap: '0.5rem' }}>
        <Title level="H4">{t('adm.users')}</Title>
        <p style={{ color: 'var(--sapContent_LabelColor, #556b82)' }}>{t('adm.usersHint')}</p>
        <form className="toolbar" onSubmit={(e) => void addUser(e)}>
          <Input placeholder={t('adm.name')} value={uName} onInput={(e) => setUName(inputValue(e))} style={{ minWidth: 200 }} />
          <Input placeholder={t('adm.email')} value={uMail} onInput={(e) => setUMail(inputValue(e))} style={{ minWidth: 240 }} />
          <Select style={{ minWidth: '14rem' }} onChange={(e) => setUOrg(optionValue(e))}>
            <Option value="" selected={uOrg === ''}>
              {t('adm.selectOrg')}
            </Option>
            {orgs.map((o) => (
              <Option key={o.id} value={o.id} selected={uOrg === o.id}>
                {o.name}
              </Option>
            ))}
          </Select>
          <CheckBox text={t('adm.admin')} checked={uAdmin} disabled={uGuest} onChange={(e) => setUAdmin(checkedValue(e))} />
          <CheckBox text={t('adm.guest')} checked={uGuest} onChange={(e) => setUGuest(checkedValue(e))} />
          <Button design="Emphasized" type="Submit" disabled={!uName.trim() || !uMail.trim() || !uOrg}>
            {t('adm.addUser')}
          </Button>
        </form>
        <div style={{ height: 420, display: 'flex', flexDirection: 'column' }}>
          <DataGrid rows={users} columns={userColumns} getRowId={(r) => r.id} onCellValueChanged={onUserChanged} exportName="users" />
        </div>
      </section>
    </>
  );
}
