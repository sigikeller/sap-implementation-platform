import { useState } from 'react';
import { Button } from '@ui5/webcomponents-react/Button';
import { api } from '../lib/api';
import { useI18n } from '../lib/i18n';
import { ImportDialog } from './ImportDialog';
import { IMPORT_TEXTS, ImportKind, STRUCTURE_IMPORT } from './importSpecs';

/** Import-Knopf mit Dialog fuer Wellen, Objekte, Standorte, Systeme und Scope. Nur mit Schreibrecht anzeigen. */
export function StructureImport({ projectId, kind, onImported }: { projectId: string; kind: ImportKind; onImported: () => void }) {
  const { t } = useI18n();
  const [open, setOpen] = useState(false);
  return (
    <>
      <Button design="Transparent" onClick={() => setOpen(true)}>
        {t('imp.button')}
      </Button>
      <ImportDialog
        open={open}
        onClose={() => setOpen(false)}
        spec={STRUCTURE_IMPORT[kind]}
        title={t(IMPORT_TEXTS[kind].title)}
        hint={t(IMPORT_TEXTS[kind].hint)}
        onSubmit={(rows, dryRun) => api.importStructure(projectId, kind, rows, dryRun)}
        onImported={onImported}
      />
    </>
  );
}
