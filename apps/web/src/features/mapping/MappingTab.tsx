import { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import { Button } from '@ui5/webcomponents-react/Button';
import { Label } from '@ui5/webcomponents-react/Label';
import { MessageStrip } from '@ui5/webcomponents-react/MessageStrip';
import { Option } from '@ui5/webcomponents-react/Option';
import { Select } from '@ui5/webcomponents-react/Select';
import { Title } from '@ui5/webcomponents-react/Title';
import { api, MappingLine, MappingLookups, MappingSheet, MigrationObject, Project, Site, SystemRow } from '../../lib/api';
import { FioriGrid, GridColumn } from '../../components/grid/FioriGrid';
import { createEditBatcher } from '../project/gridSupport';
import { CommentLog } from '../../components/comments/CommentLog';
import { DocumentLinks } from '../../components/documents/DocumentLinks';
import { FieldsDialog } from './FieldsDialog';
import { ImportDialog } from '../../import/ImportDialog';
import { TextKey, useI18n } from '../../lib/i18n';
import { displayField, FieldDef, LINE_FIELDS, LINE_SECTIONS, refId, refKeys, SECTION_COLORS, sectionOf, SHEET_FIELDS } from './mappingFields';
import { optionValue } from '../../lib/ui5';

interface Props {
  project: Project;
  objects: MigrationObject[];
  sites: Site[];
  systems: SystemRow[];
  canWrite: boolean;
  /** Recht comments.write */
  canComment: boolean;
  /** Recht documents.write */
  canDocuments: boolean;
  /** Recht archive.manage (Papierkorb) */
  canArchive: boolean;
  onError: (m: string | null) => void;
}

/** Stabile Referenz fuer "neuer Datensatz": das Detail-Fenster setzt seine Eingaben nur beim Oeffnen bzw. Datensatzwechsel zurueck. */
const EMPTY_RECORD: Record<string, unknown> = {};
/** Mapping-Zeilen standardmaessig nach Abschnitt (target_section) gruppiert */
const MAPPING_GROUP_BY = ['target_section'];

type DialogState = { kind: 'line'; line: MappingLine | null } | { kind: 'sheet'; create: boolean } | null;

/** Data Mapping: Mapping-Kopf je Migrationsobjekt, darunter die Zeilen. Details und Aenderungen im Fenster oder direkt in der Zelle. */
export function MappingTab({ project, objects, sites, systems, canWrite, canComment, canDocuments, canArchive, onError }: Props) {
  const { t } = useI18n();
  const [sheets, setSheets] = useState<MappingSheet[]>([]);
  const [archivedSheets, setArchivedSheets] = useState<MappingSheet[]>([]);
  const [sheetId, setSheetId] = useState('');
  const [lines, setLines] = useState<MappingLine[]>([]);
  const [lookups, setLookups] = useState<MappingLookups>({});
  const [trash, setTrash] = useState(false);
  const [dialog, setDialog] = useState<DialogState>(null);
  const [newObjectId, setNewObjectId] = useState('');
  const [importOpen, setImportOpen] = useState(false);

  const report = useCallback(
    async (fn: () => Promise<unknown>): Promise<boolean> => {
      try {
        await fn();
        onError(null);
        return true;
      } catch (e) {
        onError((e as Error).message);
        return false;
      }
    },
    [onError],
  );

  const loadSheets = useCallback(async () => {
    await report(async () => {
      const [active, archived] = await Promise.all([api.listMappingSheets(project.id), trash ? api.listMappingSheets(project.id, true) : Promise.resolve([] as MappingSheet[])]);
      setSheets(active);
      setArchivedSheets(archived);
      setSheetId((cur) => (active.some((s) => s.id === cur) ? cur : (active[0]?.id ?? '')));
    });
  }, [project.id, trash, report]);

  const loadLines = useCallback(async () => {
    if (!sheetId) {
      setLines([]);
      return;
    }
    await report(async () => setLines(await api.listMappingLines(project.id, sheetId, trash)));
  }, [project.id, sheetId, trash, report]);

  useEffect(() => {
    void loadSheets();
  }, [loadSheets]);
  useEffect(() => {
    void loadLines();
  }, [loadLines]);
  useEffect(() => {
    void report(async () => setLookups(await api.mappingLookups(project.id)));
  }, [project.id, report]);

  const sheet = sheets.find((s) => s.id === sheetId) ?? null;
  const freeObjects = objects.filter((o) => !sheets.some((s) => s.migration_object_id === o.id));

  const fieldLabel = useCallback((name: string) => t(`map.f.${name}` as TextKey), [t]);
  const refs = useMemo(() => ({ sites, systems, lookups }), [sites, systems, lookups]);

  /** Alle Felder der Tabelle als Spalten; Spalten-ID = Feldname, Ueberschrift = Feldname in Title Case */
  const columns = useMemo<GridColumn<MappingLine>[]>(() => {
    const col = (f: FieldDef): GridColumn<MappingLine> => {
      const shown = displayField(f);
      const section = sectionOf(f.name);
      const colors = section ? SECTION_COLORS[section] : undefined;
      const base: GridColumn<MappingLine> = {
        field: f.name,
        headerName: fieldLabel(f.name),
        // Abschnitt (Source, Transformation, Target, Other) farbig mit Titel im Spaltenkopf
        ...(section && colors ? { headerGroup: { key: section, label: t(`map.grp.${section}` as TextKey), ...colors } } : {}),
      };
      if (f.kind === 'text') return { ...base, editor: 'text', minWidth: f.name === 'target_section' ? 200 : 140 };
      if (f.kind === 'area') return { ...base, editor: 'longtext', minWidth: 220 };
      if (f.kind === 'int') return { ...base, editor: 'number', align: 'end', maxWidth: 190 };
      if (f.kind === 'bool') return { ...base, editor: 'boolean', maxWidth: 170 };
      // Verweis (Standort, System, Auswahlliste): Anzeige und Bearbeitung ueber den fachlichen Schluessel
      return {
        ...base,
        valueGetter: (r) => (r as unknown as Record<string, unknown>)[shown],
        valueSetter: (r, v) => ({ ...r, [shown]: v === '' ? null : v }),
        editor: { options: refKeys(f, refs) },
        ...(f.kind === 'site' ? { format: (v: unknown) => (v === null || v === undefined || v === '' ? t('map.allSites') : String(v)) } : {}),
      };
    };
    return [{ field: 'line_no', headerName: fieldLabel('line_no'), maxWidth: 120, link: true, align: 'end' }, ...LINE_FIELDS.map(col)];
  }, [t, fieldLabel, refs]);

  const lineBatch = useRef(createEditBatcher()).current;
  const onCellEdit = async (row: MappingLine, field: string, value: unknown) => {
    const def = LINE_FIELDS.find((f) => f.name === field);
    let v: unknown = value === '' || value === undefined ? null : value;
    if (def && (def.kind === 'site' || def.kind === 'system' || def.kind === 'lookup')) {
      v = refId(def, typeof value === 'string' ? value : '', refs);
      if (v === undefined) {
        onError(t('map.unknownValue'));
        return;
      }
    }
    // viele Zellen auf einmal (Einfuegen/Ausfuellen): einmal am Ende neu laden
    await lineBatch(
      () => api.updateMappingLine(project.id, row.id, { [field]: v }),
      async (errors) => {
        onError(errors.length ? errors.join(' ') : null);
        await loadLines();
      },
    );
  };

  const lineAction = (action: 'archive' | 'restore' | 'delete') => async (row: MappingLine) => {
    await report(() => (action === 'delete' ? api.deleteMapping(project.id, 'lines', row.id) : api.archiveMapping(project.id, 'lines', row.id, action)));
    await Promise.all([loadLines(), loadSheets()]);
  };
  const sheetAction = (action: 'archive' | 'restore' | 'delete') => async (row: MappingSheet) => {
    await report(() => (action === 'delete' ? api.deleteMapping(project.id, 'sheets', row.id) : api.archiveMapping(project.id, 'sheets', row.id, action)));
    await loadSheets();
  };

  const objectOf = (s: MappingSheet) => `${s.object_id} – ${s.object_name}${s.title ? ` (${s.title})` : ''}`;
  const labelOf = (prefix: 'f' | 's') => (name: string) => t(`map.${prefix}.${name}` as TextKey);

  const sheetColumns = useMemo<GridColumn<MappingSheet>[]>(
    () => [
      { field: 'object_id', headerName: t('map.object'), maxWidth: 160 },
      { field: 'title', headerName: t('map.s.title'), minWidth: 220 },
      { field: 'ricefw_id', headerName: t('map.s.ricefw_id'), maxWidth: 160 },
      { field: 'line_count', headerName: t('map.lines'), maxWidth: 120 },
    ],
    [t],
  );

  return (
    <>
      <div className="toolbar" style={{ alignItems: 'center' }}>
        <Label>{t('map.sheet')}</Label>
        <Select style={{ minWidth: '22rem' }} onChange={(e) => setSheetId(optionValue(e))}>
          {sheets.map((s) => (
            <Option key={s.id} value={s.id} selected={s.id === sheetId}>
              {objectOf(s)}
            </Option>
          ))}
        </Select>
        {sheet && (
          <Button design="Transparent" onClick={() => setDialog({ kind: 'sheet', create: false })}>
            {t('map.sheetDetails')}
          </Button>
        )}
        {canWrite && !trash && (
          <>
            <Button design="Default" disabled={freeObjects.length === 0} onClick={() => { setNewObjectId(freeObjects[0]?.id ?? ''); setDialog({ kind: 'sheet', create: true }); }}>
              {t('map.new')}
            </Button>
            {sheet && canArchive && (
              <Button design="Transparent" onClick={() => void sheetAction('archive')(sheet)}>
                {t('map.archiveSheet')}
              </Button>
            )}
            {sheet && (
              <Button design="Transparent" style={{ marginLeft: 'auto' }} onClick={() => setImportOpen(true)}>
                {t('imp.button')}
              </Button>
            )}
            {sheet && (
              <Button design="Emphasized" onClick={() => setDialog({ kind: 'line', line: null })}>
                {t('map.newLine')}
              </Button>
            )}
          </>
        )}
      </div>

      {sheets.length === 0 && !trash && (
        <MessageStrip design="Information" hideCloseButton>
          {objects.length === 0 ? t('map.noSheets') : freeObjects.length === 0 ? t('map.noObjectsFree') : t('map.noSheets')}
        </MessageStrip>
      )}

      {sheet && <span style={{ color: 'var(--sapContent_LabelColor, #556b82)' }}>{trash ? t('common.trashHint') : t('map.detailsHint')}</span>}

      {sheet && (
        <FioriGrid
          rows={lines}
          columns={columns}
          getRowId={(r) => r.id}
          onRowClicked={(r, col) => col === 'line_no' && setDialog({ kind: 'line', line: r })}
          onCellEdit={(row, field, value) => void onCellEdit(row, field, value)}
          readOnly={!canWrite || trash}
          trash={trash}
          onTrashChange={canArchive ? setTrash : undefined}
          onArchive={canWrite && canArchive && !trash ? (r) => void lineAction('archive')(r) : undefined}
          onRestore={canWrite && canArchive && trash ? (r) => void lineAction('restore')(r) : undefined}
          onDelete={canWrite && canArchive && trash ? (r) => void lineAction('delete')(r) : undefined}
          exportName={`mapping-${sheet.object_id}`}
          gridKey="mapping-lines"
          defaultGroupBy={MAPPING_GROUP_BY}
          comments={{ entityType: 'mapping_line', projectId: project.id, canWrite: canComment, canWriteDocuments: canDocuments, titleOf: (r) => `${t('map.lineTitle')} ${r.line_no}` }}
        />
      )}

      {trash && (
        <div style={{ height: 240, display: 'flex', flexDirection: 'column', gap: '0.25rem' }}>
          <Title level="H5">{t('map.archivedSheets')}</Title>
          <FioriGrid
            rows={archivedSheets}
            columns={sheetColumns}
            getRowId={(r) => r.id}
            readOnly
            onRestore={canWrite && canArchive ? (r) => void sheetAction('restore')(r) : undefined}
            onDelete={canWrite && canArchive ? (r) => void sheetAction('delete')(r) : undefined}
            exportName="mapping-archived"
          />
        </div>
      )}

      {sheet && (
        <ImportDialog
          open={importOpen}
          onClose={() => setImportOpen(false)}
          onSubmit={(rows, dryRun) => api.importMappingLines(project.id, sheet.id, rows, dryRun)}
          onImported={() => void Promise.all([loadLines(), loadSheets()])}
        />
      )}

      {/* Detail-Fenster Zeile */}
      <FieldsDialog
        open={dialog?.kind === 'line'}
        title={dialog?.kind === 'line' && dialog.line ? `${t('map.lineTitle')} ${dialog.line.line_no}` : t('map.newLineTitle')}
        sections={LINE_SECTIONS.map((s) => ({ title: t(`map.sec.${s.key}` as TextKey), fields: s.fields }))}
        labelOf={labelOf('f')}
        record={(dialog?.kind === 'line' && dialog.line ? dialog.line : EMPTY_RECORD) as unknown as Record<string, unknown>}
        isNew={dialog?.kind === 'line' && !dialog.line}
        lookups={lookups}
        sites={sites}
        systems={systems}
        canWrite={canWrite && !trash}
        bottom={
          dialog?.kind === 'line' && dialog.line ? (
            <>
              <DocumentLinks projectId={project.id} entityType="mapping_line" entityId={dialog.line.id} canWrite={canDocuments && !trash} />
              <CommentLog projectId={project.id} entityType="mapping_line" entityId={dialog.line.id} canWrite={canComment} />
            </>
          ) : undefined
        }
        onClose={() => setDialog(null)}
        onSave={async (patch) => {
          const ok = await report(() =>
            dialog?.kind === 'line' && dialog.line ? api.updateMappingLine(project.id, dialog.line.id, patch) : api.createMappingLine(project.id, sheetId, patch),
          );
          await Promise.all([loadLines(), loadSheets()]);
          return ok;
        }}
      />

      {/* Detail-Fenster Mapping-Kopf */}
      <FieldsDialog
        open={dialog?.kind === 'sheet'}
        title={dialog?.kind === 'sheet' && dialog.create ? t('map.new') : t('map.sheetDetails')}
        sections={[{ fields: SHEET_FIELDS }]}
        labelOf={labelOf('s')}
        record={(dialog?.kind === 'sheet' && !dialog.create && sheet ? sheet : EMPTY_RECORD) as unknown as Record<string, unknown>}
        isNew={dialog?.kind === 'sheet' && dialog.create}
        lookups={lookups}
        sites={sites}
        systems={systems}
        canWrite={canWrite}
        bottom={
          dialog?.kind === 'sheet' && !dialog.create && sheet ? (
            <>
              <DocumentLinks projectId={project.id} entityType="mapping_sheet" entityId={sheet.id} canWrite={canDocuments} />
              <CommentLog projectId={project.id} entityType="mapping_sheet" entityId={sheet.id} canWrite={canComment} />
            </>
          ) : undefined
        }
        canSubmit={dialog?.kind !== 'sheet' || !dialog.create || newObjectId !== ''}
        top={
          dialog?.kind === 'sheet' && dialog.create ? (
            <div style={{ display: 'flex', flexDirection: 'column', gap: '0.25rem' }}>
              <Label>{t('map.object')}</Label>
              <Select style={{ width: '100%' }} onChange={(e) => setNewObjectId(optionValue(e))}>
                {freeObjects.map((o) => (
                  <Option key={o.id} value={o.id} selected={o.id === newObjectId}>
                    {o.object_id} – {o.object_name}
                  </Option>
                ))}
              </Select>
            </div>
          ) : sheet ? (
            <Title level="H5">{objectOf(sheet)}</Title>
          ) : undefined
        }
        onClose={() => setDialog(null)}
        onSave={async (patch) => {
          let createdId = '';
          const ok = await report(async () => {
            if (dialog?.kind === 'sheet' && dialog.create) createdId = (await api.createMappingSheet(project.id, { migration_object_id: newObjectId, ...patch })).id;
            else if (sheet) await api.updateMappingSheet(project.id, sheet.id, patch);
          });
          await loadSheets();
          if (createdId) setSheetId(createdId);
          return ok;
        }}
      />
    </>
  );
}
