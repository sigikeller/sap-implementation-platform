import { Bar } from '@ui5/webcomponents-react/Bar';
import { Button } from '@ui5/webcomponents-react/Button';
import { Dialog } from '@ui5/webcomponents-react/Dialog';
import { CommentLog } from './CommentLog';
import { useI18n } from '../../lib/i18n';

/** Fenster mit dem Kommentar-Log eines Datensatzes. */
export function CommentsDialog({ open, title, projectId, entityType, entityId, canWrite, onClose, onChanged }: { open: boolean; title: string; projectId: string; entityType: string; entityId: string; canWrite: boolean; onClose: () => void; onChanged?: () => void }) {
  const { t } = useI18n();
  return (
    <Dialog
      open={open}
      headerText={`${t('comments.title')} – ${title}`}
      style={{ width: 'min(720px, 96vw)' }}
      onClose={onClose}
      footer={<Bar design="Footer" endContent={<Button design="Transparent" onClick={onClose}>{t('common.close')}</Button>} />}
    >
      {open && <CommentLog projectId={projectId} entityType={entityType} entityId={entityId} canWrite={canWrite} onChanged={onChanged} />}
    </Dialog>
  );
}
