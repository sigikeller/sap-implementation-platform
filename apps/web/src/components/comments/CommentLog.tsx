import { useCallback, useEffect, useState } from 'react';
import { Button } from '@ui5/webcomponents-react/Button';
import { CheckBox } from '@ui5/webcomponents-react/CheckBox';
import { Label } from '@ui5/webcomponents-react/Label';
import { MessageStrip } from '@ui5/webcomponents-react/MessageStrip';
import { TextArea } from '@ui5/webcomponents-react/TextArea';
import { api, RecordComment } from '../../lib/api';
import { useI18n } from '../../lib/i18n';
import { useSettings } from '../../lib/settings';
import { checkedValue, inputValue } from '../../lib/ui5';

/** Kommentar-Log als Langtext: Eintraege mit Zeit, Autor und Text, darunter das Feld fuer einen neuen Kommentar. */
export function CommentLog({ projectId, entityType, entityId, canWrite, onChanged }: { projectId: string; entityType: string; entityId: string; canWrite: boolean; onChanged?: () => void }) {
  const { t, lang } = useI18n();
  const { me } = useSettings();
  const internal = Boolean(me?.is_internal);
  const [items, setItems] = useState<RecordComment[]>([]);
  const [text, setText] = useState('');
  const [external, setExternal] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);

  const load = useCallback(async () => {
    try {
      setItems(await api.listComments(projectId, entityType, entityId));
      setError(null);
    } catch (e) {
      setError((e as Error).message);
    }
  }, [projectId, entityType, entityId]);

  useEffect(() => {
    void load();
  }, [load]);

  const when = (iso: string) => new Date(iso).toLocaleString(lang === 'de' ? 'de-CH' : 'en-GB', { dateStyle: 'short', timeStyle: 'short' });
  // Neueste zuerst, damit der aktuelle Stand ohne Scrollen sichtbar ist
  const log = [...items]
    .reverse()
    .map((c) => `${when(c.created_at)} · ${c.author}${internal ? ` (${c.visibility === 'internal' ? t('comments.tagInternal') : t('comments.tagExternal')})` : ''}\n${c.body}`)
    .join('\n\n');

  const add = async () => {
    setBusy(true);
    try {
      await api.addComment(projectId, { entity_type: entityType, entity_id: entityId, body: text, visibility: internal && external ? 'all_members' : 'internal' });
      setText('');
      await load();
      onChanged?.();
    } catch (e) {
      setError((e as Error).message);
    } finally {
      setBusy(false);
    }
  };

  return (
    <div style={{ display: 'flex', flexDirection: 'column', gap: '0.5rem' }}>
      <Label>{t('comments.log')}</Label>
      <TextArea readonly rows={10} value={log} placeholder={t('comments.empty')} style={{ width: '100%' }} />
      <span style={{ color: 'var(--sapContent_LabelColor, #556b82)', fontSize: 12 }}>{t('comments.hint')}</span>
      {error && (
        <MessageStrip design="Negative" onClose={() => setError(null)}>
          {error}
        </MessageStrip>
      )}
      {canWrite ? (
        <>
          <Label>{t('comments.new')}</Label>
          <TextArea rows={3} maxlength={4000} value={text} onInput={(e) => setText(inputValue(e))} style={{ width: '100%' }} />
          <div className="toolbar" style={{ alignItems: 'center' }}>
            {internal && <CheckBox text={t('comments.external')} checked={external} onChange={(e) => setExternal(checkedValue(e))} />}
            <Button design="Emphasized" style={{ marginLeft: 'auto' }} disabled={busy || text.trim() === ''} onClick={() => void add()}>
              {t('comments.add')}
            </Button>
          </div>
        </>
      ) : (
        <span style={{ color: 'var(--sapContent_LabelColor, #556b82)' }}>{t('comments.readOnly')}</span>
      )}
    </div>
  );
}
