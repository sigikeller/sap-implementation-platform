import { FormEvent, useCallback, useEffect, useMemo, useState } from 'react';
import { Button } from '@ui5/webcomponents-react/Button';
import { CheckBox } from '@ui5/webcomponents-react/CheckBox';
import { Input } from '@ui5/webcomponents-react/Input';
import { MessageStrip } from '@ui5/webcomponents-react/MessageStrip';
import { Option } from '@ui5/webcomponents-react/Option';
import { Select } from '@ui5/webcomponents-react/Select';
import { Title } from '@ui5/webcomponents-react/Title';
import { AdminUser, api, Organisation } from '../../lib/api';
import { FioriGrid, GridColumn } from '../../components/grid/FioriGrid';
import { useI18n } from '../../lib/i18n';
import { useLookups } from '../../lib/lookups';
import { checkedValue, inputValue, optionValue } from '../../lib/ui5';
import { IdInput, useIdCheck } from '../../components/id/IdInput';


/** Benutzer- und Organisationsverwaltung im Konfigurator (nur fuer Administratoren sichtbar; die API prueft selbst). */
export function UsersAdmin() {
  const { t } = useI18n();
  const { keys, label } = useLookups();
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

  const userColumns = useMemo<GridColumn<AdminUser>[]>(
    () => [
      { field: 'user_code', headerName: t('adm.userCode'), editor: 'upper', maxWidth: 160 },
      { field: 'display_name', headerName: t('adm.name'), editor: 'text', minWidth: 200 },
      { field: 'nickname', headerName: t('adm.nickname'), editor: 'text', minWidth: 140 },
      { field: 'email', headerName: t('adm.email'), editor: 'text', minWidth: 220 },
      { field: 'email_2', headerName: t('adm.email2'), editor: 'text', minWidth: 220 },
      { field: 'organisation', headerName: t('adm.organisation'), editor: { options: orgs.map((o) => o.name) } },
      { field: 'org_type', headerName: t('adm.type') },
      { field: 'is_tenant_admin', headerName: t('adm.admin'), editor: 'boolean', maxWidth: 140 },
      { field: 'is_guest', headerName: t('adm.guest'), editor: 'boolean', maxWidth: 120 },
      { field: 'status', headerName: t('adm.status'), editor: { options: ['active', 'inactive'] }, maxWidth: 140 },
    ],
    [t, orgs],
  );

  const onUserChanged = (row: AdminUser, field: string, value: unknown) => {
    const patch = field === 'organisation' ? { organisation_id: orgByName.get(String(value)) } : { [field]: value };
    void run(() => api.updateAdminUser(row.id, patch));
  };

  const orgColumns = useMemo<GridColumn<Organisation>[]>(
    () => [
      { field: 'name', headerName: t('adm.name'), editor: 'text', minWidth: 220 },
      { field: 'org_type', headerName: t('adm.type'), editor: { options: keys('org_type') }, format: (v) => label('org_type', v as string) },
    ],
    [t],
  );

  const onOrgChanged = (row: Organisation, field: string, value: unknown) => {
    void run(() => api.updateOrganisation(row.id, { [field]: value }));
  };

  // Formular Benutzer
  const [uName, setUName] = useState('');
  const [uMail, setUMail] = useState('');
  const [uMail2, setUMail2] = useState('');
  const [uNick, setUNick] = useState('');
  const [uCode, setUCode] = useState('');
  const codeError = useIdCheck('user_code')(uCode);
  const [uOrg, setUOrg] = useState('');
  const [uAdmin, setUAdmin] = useState(false);
  const [uGuest, setUGuest] = useState(false);
  const addUser = async (e: FormEvent) => {
    e.preventDefault();
    const ok = await run(() => api.createAdminUser({ display_name: uName, email: uMail, organisation_id: uOrg, nickname: uNick, email_2: uMail2, user_code: uCode, is_guest: uGuest, is_tenant_admin: uAdmin && !uGuest }));
    if (ok) {
      setUName('');
      setUMail('');
      setUMail2('');
      setUNick('');
      setUCode('');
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
          <Select style={{ minWidth: '12rem' }} onChange={(e) => setOType(optionValue(e))}>
            {keys('org_type').map((o) => (
              <Option key={o} value={o} selected={oType === o}>
                {label('org_type', o)}
              </Option>
            ))}
          </Select>
          <Button design="Emphasized" type="Submit" disabled={!oName.trim()}>
            {t('adm.addOrg')}
          </Button>
        </form>
        <div style={{ height: 260, display: 'flex', flexDirection: 'column' }}>
          <FioriGrid rows={orgs} columns={orgColumns} getRowId={(r) => r.id} onCellEdit={onOrgChanged} onDelete={(row) => void run(() => api.deleteOrganisation(row.id))} exportName="organisations" />
        </div>
      </section>

      <section className="panel" style={{ display: 'flex', flexDirection: 'column', gap: '0.5rem' }}>
        <Title level="H4">{t('adm.users')}</Title>
        <p style={{ color: 'var(--sapContent_LabelColor, #556b82)' }}>{t('adm.usersHint')}</p>
        <form className="toolbar" onSubmit={(e) => void addUser(e)}>
          <IdInput kind="user_code" value={uCode} onChange={setUCode} placeholder={t('adm.userCode')} required={false} />
          <Input placeholder={t('adm.name')} value={uName} onInput={(e) => setUName(inputValue(e))} style={{ minWidth: 200 }} />
          <Input placeholder={t('adm.nickname')} value={uNick} onInput={(e) => setUNick(inputValue(e))} style={{ minWidth: 140 }} />
          <Input placeholder={t('adm.email')} value={uMail} onInput={(e) => setUMail(inputValue(e))} style={{ minWidth: 240 }} />
          <Input placeholder={t('adm.email2')} value={uMail2} onInput={(e) => setUMail2(inputValue(e))} style={{ minWidth: 240 }} />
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
          <Button design="Emphasized" type="Submit" disabled={!uName.trim() || !uMail.trim() || !uOrg || Boolean(codeError)}>
            {t('adm.addUser')}
          </Button>
        </form>
        <div style={{ height: 420, display: 'flex', flexDirection: 'column' }}>
          <FioriGrid rows={users} columns={userColumns} getRowId={(r) => r.id} onCellEdit={onUserChanged} exportName="users" />
        </div>
      </section>
    </>
  );
}
