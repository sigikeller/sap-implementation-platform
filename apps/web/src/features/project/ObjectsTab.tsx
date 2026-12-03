import { FormEvent, ReactNode, useMemo, useState } from 'react';
import { Bar } from '@ui5/webcomponents-react/Bar';
import { Button } from '@ui5/webcomponents-react/Button';
import { CheckBox } from '@ui5/webcomponents-react/CheckBox';
import { Dialog } from '@ui5/webcomponents-react/Dialog';
import { Input } from '@ui5/webcomponents-react/Input';
import { MessageStrip } from '@ui5/webcomponents-react/MessageStrip';
import { Member, MigrationObject, ObjectRole, ProcessRow, SystemRow, Workstream } from '../../lib/api';
import { IdInput, useIdCheck } from '../../components/id/IdInput';
import { FioriGrid, GridColumn, GridComments } from '../../components/grid/FioriGrid';
import { useI18n } from '../../lib/i18n';
import { useLookups } from '../../lib/lookups';
import { checkedValue, inputValue } from '../../lib/ui5';
import { systemsWithRole } from '../../lib/systemRoles';
import { EditFn, fieldEdit, gridActions, RowActions } from './gridSupport';
import { eligibleForRole } from './objectRoles';

/** Spalten-ID einer Rollen-Spalte */
const roleCol = (roleId: string) => `role:${roleId}`;

/** Verweise, die in der Zelle ueber ihren fachlichen Schluessel gewaehlt werden (gespeichert wird die UUID) */
type RefField = 'workstream_id' | 'process_id' | 'source_system_id' | 'target_system_id';

/**
 * Migrationsobjekte mit allen Feldern: Vorgehen und Komplexitaet (Auswahllisten), Workstream, Prozess, Quell- und Zielsystem,
 * Status und je konfigurierter Rolle (z. B. FDO, BDO) eine Spalte mit den zugeordneten Projektmitgliedern.
 */
export function ObjectsTab({
  objects,
  canWrite,
  onEdit,
  actions,
  onCreate,
  importer,
  commentsCfg,
  workstreams,
  processes,
  systems,
  members,
  objectRoles,
  onSetRole,
}: {
  importer?: ReactNode;
  commentsCfg?: GridComments;
  objects: MigrationObject[];
  canWrite: boolean;
  onEdit: EditFn;
  actions: RowActions;
  onCreate: (b: { object_id: string; object_name: string; object_description?: string }) => Promise<boolean>;
  workstreams: Workstream[];
  processes: ProcessRow[];
  systems: SystemRow[];
  members: Member[];
  objectRoles: ObjectRole[];
  onSetRole: (objectId: string, roleId: string, userIds: string[]) => Promise<boolean>;
}) {
  const { t } = useI18n();
  const { keys, label } = useLookups();
  const [id, setId] = useState('');
  const idError = useIdCheck('object_id')(id);
  const [name, setName] = useState('');
  const [desc, setDesc] = useState('');
  const [roleEdit, setRoleEdit] = useState<{ object: MigrationObject; role: ObjectRole } | null>(null);

  // Schluessel -> UUID je Verweis
  const refs = useMemo(
    () => ({
      workstream_id: new Map(workstreams.map((w) => [w.workstream_id, w.id])),
      process_id: new Map(processes.map((p) => [p.process_id, p.id])),
      source_system_id: new Map(systems.map((s) => [s.system_id, s.id])),
      target_system_id: new Map(systems.map((s) => [s.system_id, s.id])),
    }),
    [workstreams, processes, systems],
  );

  const columns = useMemo<GridColumn<MigrationObject>[]>(() => {
    const ref = (field: RefField, shown: keyof MigrationObject, headerName: string, options: string[]): GridColumn<MigrationObject> => ({
      field,
      headerName,
      minWidth: 140,
      valueGetter: (r) => r[shown],
      valueSetter: (r, v) => ({ ...r, [shown]: v === '' ? null : v }),
      editor: { options: ['', ...options] },
    });
    return [
      { field: 'object_id', headerName: t('objects.id'), editor: 'upper', maxWidth: 140 },
      { field: 'object_name', headerName: t('objects.name'), editor: 'text', minWidth: 200 },
      { field: 'object_description', headerName: t('objects.description'), editor: 'text', minWidth: 240 },
      ref('workstream_id', 'workstream_key', t('objects.workstream'), workstreams.map((w) => w.workstream_id)),
      ref('process_id', 'process_key', t('objects.process'), processes.map((p) => p.process_id)),
      // Auswahl nur passender Systeme: Typ wie '%source%' bzw. '%target%' (z. B. auch Source and Target)
      ref('source_system_id', 'source_system_key', t('objects.sourceSystem'), systemsWithRole(systems, 'source', (k) => label('system_type', k)).map((s) => s.system_id)),
      ref('target_system_id', 'target_system_key', t('objects.targetSystem'), systemsWithRole(systems, 'target', (k) => label('system_type', k)).map((s) => s.system_id)),
      { field: 'approach', headerName: t('objects.approach'), editor: { options: ['', ...keys('migration_approach')] }, format: (v) => label('migration_approach', v as string), minWidth: 190 },
      { field: 'complexity', headerName: t('objects.complexity'), editor: { options: ['', ...keys('complexity')] }, format: (v) => label('complexity', v as string), maxWidth: 170 },
      { field: 'status_key', headerName: t('objects.status'), editor: { options: keys('object_status') }, format: (v) => label('object_status', v as string) },
      { field: 'note', headerName: t('common.note'), editor: 'longtext', minWidth: 220 },
      // Rollen-Spalten: Namen der zugeordneten Personen; Klick oeffnet die Auswahl
      ...objectRoles.map(
        (role): GridColumn<MigrationObject> => ({
          field: roleCol(role.id),
          headerName: role.key,
          minWidth: 180,
          link: canWrite && !actions.trash,
          valueGetter: (r) =>
            (r.roles[role.id] ?? [])
              .map((p) => p.name)
              .sort()
              .join(', '),
        }),
      ),
    ];
  }, [t, keys, label, workstreams, processes, systems, objectRoles, canWrite, actions.trash]);

  const submit = async (e: FormEvent) => {
    e.preventDefault();
    const ok = await onCreate({ object_id: id, object_name: name, ...(desc ? { object_description: desc } : {}) });
    if (ok) {
      setId('');
      setName('');
      setDesc('');
    }
  };

  return (
    <>
      {canWrite && !actions.trash && (
        <form onSubmit={submit} className="toolbar panel">
          <IdInput kind="object_id" placeholder={t('objects.id')} value={id} onChange={setId} width={140} />
          <Input required placeholder={t('objects.name')} value={name} onInput={(e) => setName(inputValue(e))} style={{ minWidth: 240 }} />
          <Input placeholder={t('objects.description')} value={desc} onInput={(e) => setDesc(inputValue(e))} style={{ minWidth: 260 }} />
          <Button design="Emphasized" type="Submit" disabled={Boolean(idError)}>
            {t('objects.add')}
          </Button>
          {importer}
        </form>
      )}
      {objects.length === 0 && <p>{t('objects.none')}</p>}
      <FioriGrid
        rows={objects}
        columns={columns}
        {...gridActions(canWrite, actions)}
        onCellEdit={(row, field, value) => {
          if (field in refs) {
            const key = typeof value === 'string' ? value : '';
            void onEdit(row.id, { [field]: key ? (refs[field as RefField].get(key) ?? null) : null });
            return;
          }
          fieldEdit(row, field, value, onEdit);
        }}
        onRowClicked={(r, col) => {
          if (!col?.startsWith('role:') || !canWrite || actions.trash) return;
          const role = objectRoles.find((x) => roleCol(x.id) === col);
          if (role) setRoleEdit({ object: r, role });
        }}
        getRowId={(r) => r.id}
        exportName="migration-objects"
        gridKey="migration-objects"
        comments={commentsCfg}
      />
      {roleEdit && (
        <RolePeopleDialog
          object={roleEdit.object}
          role={roleEdit.role}
          members={members}
          onClose={() => setRoleEdit(null)}
          onSave={async (userIds) => {
            if (await onSetRole(roleEdit.object.id, roleEdit.role.id, userIds)) setRoleEdit(null);
          }}
        />
      )}
    </>
  );
}

/** Personen einer Rolle am Objekt waehlen (Projektmitglieder; mehrere moeglich) */
function RolePeopleDialog({ object, role, members, onClose, onSave }: { object: MigrationObject; role: ObjectRole; members: Member[]; onClose: () => void; onSave: (userIds: string[]) => Promise<void> }) {
  const { t } = useI18n();
  // Waehlbar: Projektmitglieder mit genau dieser Rolle und heute gueltigem Zeitraum (prueft auch die API)
  const people = useMemo(() => eligibleForRole(members, role.id, new Date().toISOString().slice(0, 10)), [members, role.id]);
  const eligibleIds = new Set(people.map((p) => p.id));
  // Bisher zugeordnete, die nicht mehr gueltig sind: werden angezeigt und beim Speichern entfernt
  const stale = (object.roles[role.id] ?? []).filter((p) => !eligibleIds.has(p.user_id));
  const [selected, setSelected] = useState<string[]>(() => (object.roles[role.id] ?? []).map((p) => p.user_id).filter((id) => eligibleIds.has(id)));
  const [busy, setBusy] = useState(false);

  return (
    <Dialog
      open
      headerText={`${role.key} – ${object.object_id} ${object.object_name}`}
      style={{ width: 'min(560px, 96vw)' }}
      onClose={onClose}
      footer={
        <Bar
          design="Footer"
          endContent={
            <>
              <Button design="Transparent" onClick={onClose}>
                {t('map.cancel')}
              </Button>
              <Button
                design="Emphasized"
                disabled={busy}
                onClick={async () => {
                  setBusy(true);
                  await onSave(selected);
                  setBusy(false);
                }}
              >
                {t('map.save')}
              </Button>
            </>
          }
        />
      }
    >
      <div style={{ display: 'flex', flexDirection: 'column', gap: '0.25rem', maxHeight: 420, overflow: 'auto' }}>
        <span style={{ color: 'var(--sapContent_LabelColor, #556b82)' }}>{t('objects.rolePeopleHint', { role: role.name })}</span>
        {people.length === 0 && (
          <MessageStrip design="Information" hideCloseButton>
            {t('objects.noMembersInRole', { role: role.name })}
          </MessageStrip>
        )}
        {stale.map((p) => (
          <CheckBox key={p.user_id} text={`${p.name} – ${t('objects.roleNotValid')}`} checked={false} disabled />
        ))}
        {people.map((p) => (
          <CheckBox
            key={p.id}
            text={p.period ? `${p.name} (${p.period})` : p.name}
            checked={selected.includes(p.id)}
            onChange={(e) => setSelected((s) => (checkedValue(e) ? [...s.filter((x) => x !== p.id), p.id] : s.filter((x) => x !== p.id)))}
          />
        ))}
      </div>
    </Dialog>
  );
}
