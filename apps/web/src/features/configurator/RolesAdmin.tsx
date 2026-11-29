import { FormEvent, useCallback, useEffect, useMemo, useState } from 'react';
import type { CellValueChangedEvent } from 'ag-grid-community';
import { Button } from '@ui5/webcomponents-react/Button';
import { CheckBox } from '@ui5/webcomponents-react/CheckBox';
import { Input } from '@ui5/webcomponents-react/Input';
import { MessageStrip } from '@ui5/webcomponents-react/MessageStrip';
import { Title } from '@ui5/webcomponents-react/Title';
import { api, RoleRow, RolesResponse } from '../../lib/api';
import { ColDef, DataGrid } from '../../components/grid/DataGrid';
import { useI18n } from '../../lib/i18n';
import { checkedValue, inputValue } from '../../lib/ui5';

/** Eine Zeile der Rechte-Matrix: ein Recht, je Rolle ein Haken (Spaltenname = Rollenschluessel). */
type MatrixRow = { permission: string; description: string | null } & Record<string, boolean | string | null>;

/** Rollen definieren und Rechte zuordnen (nur Administratoren; die API prueft selbst). */
export function RolesAdmin() {
  const { t } = useI18n();
  const [data, setData] = useState<RolesResponse>({ roles: [], permissions: [] });
  const [error, setError] = useState<string | null>(null);

  const load = useCallback(async () => {
    try {
      setData(await api.listRoles());
    } catch (e) {
      setError((e as Error).message);
    }
  }, []);
  useEffect(() => {
    void load();
  }, [load]);

  const run = async (fn: () => Promise<RolesResponse>) => {
    try {
      setData(await fn());
      setError(null);
      return true;
    } catch (e) {
      setError((e as Error).message);
      await load();
      return false;
    }
  };

  const roleColumns = useMemo<ColDef<RoleRow>[]>(
    () => [
      { field: 'key', headerName: t('roles.key'), maxWidth: 200 },
      { field: 'name', headerName: t('roles.name'), editable: true, minWidth: 180 },
      { field: 'description', headerName: t('roles.description'), editable: true, minWidth: 260 },
      { field: 'external_allowed', headerName: t('roles.external'), editable: true, cellDataType: 'boolean', maxWidth: 170 },
    ],
    [t],
  );

  const onRoleChanged = (e: CellValueChangedEvent<RoleRow>) => {
    const field = e.colDef.field;
    if (!e.data || !field) return;
    void run(() => api.updateRole(e.data!.id, { [field]: e.newValue === '' ? null : e.newValue }));
  };

  const matrixRows = useMemo<MatrixRow[]>(
    () =>
      data.permissions.map((p) => ({
        permission: p.key,
        description: p.description,
        ...Object.fromEntries(data.roles.map((r) => [r.key, r.permissions.includes(p.key)])),
      })),
    [data],
  );

  const matrixColumns = useMemo<ColDef<MatrixRow>[]>(
    () => [
      { field: 'permission', headerName: t('roles.permission'), minWidth: 180, pinned: 'left' },
      ...data.roles.map(
        (r) => ({ field: r.key, headerName: r.name, editable: true, cellDataType: 'boolean', filter: false, maxWidth: 170 }) as ColDef<MatrixRow>,
      ),
    ],
    [t, data.roles],
  );

  const onMatrixChanged = (e: CellValueChangedEvent<MatrixRow>) => {
    const key = e.colDef.field;
    const role = data.roles.find((r) => r.key === key);
    if (!role || !e.data) return;
    const permission = e.data.permission;
    const next = e.newValue ? [...new Set([...role.permissions, permission])] : role.permissions.filter((p) => p !== permission);
    void run(() => api.updateRole(role.id, { permissions: next }));
  };

  const [key, setKey] = useState('');
  const [name, setName] = useState('');
  const [description, setDescription] = useState('');
  const [external, setExternal] = useState(false);
  const add = async (e: FormEvent) => {
    e.preventDefault();
    const ok = await run(() => api.createRole({ key, name, ...(description ? { description } : {}), external_allowed: external, permissions: ['project.read'] }));
    if (ok) {
      setKey('');
      setName('');
      setDescription('');
      setExternal(false);
    }
  };

  return (
    <>
      {error && (
        <MessageStrip design="Negative" onClose={() => setError(null)}>
          {error}
        </MessageStrip>
      )}
      <section className="panel" style={{ display: 'flex', flexDirection: 'column', gap: '0.5rem' }}>
        <Title level="H4">{t('roles.title')}</Title>
        <p style={{ color: 'var(--sapContent_LabelColor, #556b82)' }}>{t('roles.hint')}</p>
        <form className="toolbar" onSubmit={(e) => void add(e)}>
          <Input placeholder={t('roles.key')} value={key} onInput={(e) => setKey(inputValue(e).toLowerCase())} style={{ width: 160 }} />
          <Input placeholder={t('roles.name')} value={name} onInput={(e) => setName(inputValue(e))} style={{ width: 200 }} />
          <Input placeholder={t('roles.description')} value={description} onInput={(e) => setDescription(inputValue(e))} style={{ minWidth: 260 }} />
          <CheckBox text={t('roles.external')} checked={external} onChange={(e) => setExternal(checkedValue(e))} />
          <Button design="Emphasized" type="Submit" disabled={!key.trim() || !name.trim()}>
            {t('roles.add')}
          </Button>
        </form>
        <div style={{ height: 280, display: 'flex', flexDirection: 'column' }}>
          <DataGrid rows={data.roles} columns={roleColumns} getRowId={(r) => r.id} onCellValueChanged={onRoleChanged} onDelete={(row) => void run(() => api.deleteRole(row.id))} exportName="roles" />
        </div>
        <Title level="H5">{t('roles.matrix')}</Title>
        <div style={{ height: 520, display: 'flex', flexDirection: 'column' }}>
          <DataGrid rows={matrixRows} columns={matrixColumns} getRowId={(r) => r.permission} onCellValueChanged={onMatrixChanged} exportName="role-permissions" />
        </div>
      </section>
    </>
  );
}
