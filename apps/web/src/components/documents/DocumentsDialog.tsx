import { Bar } from '@ui5/webcomponents-react/Bar';
import { Button } from '@ui5/webcomponents-react/Button';
import { Dialog } from '@ui5/webcomponents-react/Dialog';
import { DocumentLinks } from './DocumentLinks';
import { useI18n } from '../../lib/i18n';

/** Fenster mit den Dokument-Links eines Datensatzes. */
export function DocumentsDialog({ open, title, projectId, entityType, entityId, canWrite, onClose, onChanged }: { open: boolean; title: string; projectId: string; entityType: string; entityId: string; canWrite: boolean; onClose: () => void; onChanged?: () => void }) {
  const { t } = useI18n();
  return (
    <Dialog
      open={open}
      headerText={title ? `${t('docs.title')} – ${title}` : t('docs.title')}
      style={{ width: 'min(900px, 96vw)' }}
      onClose={onClose}
      footer={<Bar design="Footer" endContent={<Button design="Transparent" onClick={onClose}>{t('common.close')}</Button>} />}
    >
      {open && <DocumentLinks projectId={projectId} entityType={entityType} entityId={entityId} canWrite={canWrite} onChanged={onChanged} />}
    </Dialog>
  );
}
