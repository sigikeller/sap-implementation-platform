import { CSSProperties, useCallback, useEffect, useState } from 'react';
import { Button } from '@ui5/webcomponents-react/Button';
import { CheckBox } from '@ui5/webcomponents-react/CheckBox';
import { Input } from '@ui5/webcomponents-react/Input';
import { TextArea } from '@ui5/webcomponents-react/TextArea';
import { Label } from '@ui5/webcomponents-react/Label';
import { MessageStrip } from '@ui5/webcomponents-react/MessageStrip';
import { Option } from '@ui5/webcomponents-react/Option';
import { Select } from '@ui5/webcomponents-react/Select';
import { api, DocumentLink } from '../../lib/api';
import { useI18n } from '../../lib/i18n';
import { useSettings } from '../../lib/settings';
import { checkedValue, inputValue, optionValue } from '../../lib/ui5';
import { safeHref } from '../../lib/url';

type Draft = { id: string | null; title: string; url: string; document_type_id: string; version: string; note: string; external: boolean };
const EMPTY: Draft = { id: null, title: '', url: '', document_type_id: '', version: '', note: '', external: false };

const CELL: CSSProperties = { padding: '0.35rem 0.5rem', borderBottom: '1px solid var(--sapList_BorderColor, #e5e5e5)', textAlign: 'left', verticalAlign: 'top' };
const MUTED: CSSProperties = { color: 'var(--sapContent_LabelColor, #556b82)' };

/**
 * Dokument-Links eines Datensatzes (Verweise auf SharePoint o. ae.): Dokumentart, Titel, Version, Verknuepft am.
 * Neue Adresse oder Version legt eine neue Dokumentversion an; Entfernen archiviert den Link (wiederherstellbar).
 */
export function DocumentLinks({ projectId, entityType, entityId, canWrite, onChanged }: { projectId: string; entityType: string; entityId: string; canWrite: boolean; onChanged?: () => void }) {
  const { t, lang } = useI18n();
  const { me } = useSettings();
  const internal = Boolean(me?.is_internal);
  const [items, setItems] = useState<DocumentLink[]>([]);
  const [types, setTypes] = useState<{ id: string; key: string; label: string }[]>([]);
  const [draft, setDraft] = useState<Draft | null>(null);
  const [showRemoved, setShowRemoved] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);
  // Entfernen und Wiederherstellen sind Papierkorb-Aktionen (Recht archive.manage)
  const [canArchive, setCanArchive] = useState(false);
  useEffect(() => {
    api
      .getPermissions(projectId)
      .then((p) => setCanArchive(p.includes('archive.manage')))
      .catch(() => setCanArchive(false));
  }, [projectId]);

  const load = useCallback(async () => {
    try {
      setItems(await api.listDocuments(projectId, entityType, entityId));
      setError(null);
    } catch (e) {
      setError((e as Error).message);
    }
  }, [projectId, entityType, entityId]);

  useEffect(() => {
    void load();
  }, [load]);
  useEffect(() => {
    api
      .lookups()
      .then((l) => setTypes(l.document_type ?? []))
      .catch(() => setTypes([]));
  }, []);

  const when = (iso: string) => new Date(iso).toLocaleString(lang === 'de' ? 'de-CH' : 'en-GB', { dateStyle: 'short', timeStyle: 'short' });
  const visible = items.filter((d) => showRemoved || !d.archived_at);
  const removedCount = items.filter((d) => d.archived_at).length;

  const run = async (fn: () => Promise<unknown>) => {
    setBusy(true);
    try {
      await fn();
      await load();
      onChanged?.();
      return true;
    } catch (e) {
      setError((e as Error).message);
      return false;
    } finally {
      setBusy(false);
    }
  };

  const save = async () => {
    if (!draft) return;
    const body = {
      title: draft.title,
      url: draft.url,
      document_type_id: draft.document_type_id || null,
      version: draft.version,
      note: draft.note,
      visibility: internal && !draft.external ? ('internal' as const) : ('all_members' as const),
    };
    const ok = await run(() => (draft.id ? api.updateDocument(projectId, draft.id, body) : api.addDocument(projectId, { ...body, entity_type: entityType, entity_id: entityId })));
    if (ok) setDraft(null);
  };

  const edit = (d: DocumentLink) =>
    setDraft({ id: d.id, title: d.title, url: d.url ?? '', document_type_id: d.document_type_id ?? '', version: d.version ?? '', note: d.note ?? '', external: d.visibility === 'all_members' });

  // Inaktive Dokumentart eines bestehenden Links trotzdem anzeigen, damit sie beim Bearbeiten nicht verloren geht
  const current = draft?.id ? items.find((d) => d.id === draft.id) : undefined;
  const typeOptions = current?.document_type_id && !types.some((x) => x.id === current.document_type_id) ? [...types, { id: current.document_type_id, key: current.document_type_key ?? '', label: current.document_type_label ?? '' }] : types;

  return (
    <div style={{ display: 'flex', flexDirection: 'column', gap: '0.5rem' }}>
      <div className="toolbar" style={{ alignItems: 'center' }}>
        <Label>{t('docs.title')}</Label>
        {removedCount > 0 && <CheckBox text={t('docs.showRemoved', { n: removedCount })} checked={showRemoved} onChange={(e) => setShowRemoved(checkedValue(e))} />}
        {canWrite && !draft && (
          <Button design="Emphasized" style={{ marginLeft: 'auto' }} onClick={() => setDraft(EMPTY)}>
            {t('docs.add')}
          </Button>
        )}
      </div>
      {error && (
        <MessageStrip design="Negative" onClose={() => setError(null)}>
          {error}
        </MessageStrip>
      )}

      {visible.length === 0 ? (
        <span style={MUTED}>{t('docs.empty')}</span>
      ) : (
        <div style={{ overflowX: 'auto' }}>
          <table style={{ borderCollapse: 'collapse', width: '100%', fontSize: 14 }}>
            <thead>
              <tr style={MUTED}>
                <th style={CELL}>{t('docs.f.document_type')}</th>
                <th style={CELL}>{t('docs.f.title')}</th>
                <th style={CELL}>{t('docs.f.version')}</th>
                <th style={CELL}>{t('common.note')}</th>
                <th style={CELL}>{t('docs.f.link_date')}</th>
                <th style={CELL}>{t('docs.f.created_by')}</th>
                <th style={CELL} />
              </tr>
            </thead>
            <tbody>
              {visible.map((d) => {
                const href = safeHref(d.url);
                return (
                  <tr key={d.id} style={d.archived_at ? { opacity: 0.55 } : undefined}>
                    <td style={CELL} title={d.document_type_label ?? ''}>{d.document_type_key ?? '–'}</td>
                    <td style={CELL}>
                      {href ? (
                        <a href={href} target="_blank" rel="noopener noreferrer" style={{ color: 'var(--sapLinkColor, #0070f2)', fontWeight: 600 }} title={href}>
                          {d.title}
                        </a>
                      ) : (
                        d.title
                      )}
                      {internal && d.visibility === 'all_members' && <span style={{ ...MUTED, marginLeft: 6, fontSize: 12 }}>({t('comments.tagExternal')})</span>}
                    </td>
                    <td style={CELL}>{d.version ?? ''}</td>
                    <td style={{ ...CELL, whiteSpace: 'pre-wrap', maxWidth: 320 }}>{d.note ?? ''}</td>
                    <td style={{ ...CELL, whiteSpace: 'nowrap' }}>{when(d.link_date)}</td>
                    <td style={CELL}>{d.created_by ?? ''}</td>
                    <td style={{ ...CELL, whiteSpace: 'nowrap', textAlign: 'right' }}>
                      {canWrite && !d.archived_at && (
                        <>
                          <Button design="Transparent" disabled={busy} onClick={() => edit(d)}>
                            {t('docs.edit')}
                          </Button>
                          {canArchive && (
                            <Button design="Transparent" disabled={busy} onClick={() => void run(() => api.archiveDocument(projectId, d.id, 'archive'))}>
                              {t('docs.remove')}
                            </Button>
                          )}
                        </>
                      )}
                      {canWrite && canArchive && d.archived_at && (
                        <Button design="Transparent" disabled={busy} onClick={() => void run(() => api.archiveDocument(projectId, d.id, 'restore'))}>
                          {t('common.restore')}
                        </Button>
                      )}
                    </td>
                  </tr>
                );
              })}
            </tbody>
          </table>
        </div>
      )}

      {draft && (
        <div className="panel" style={{ display: 'grid', gridTemplateColumns: 'repeat(auto-fit, minmax(220px, 1fr))', gap: '0.5rem', alignItems: 'end' }}>
          <div style={{ display: 'flex', flexDirection: 'column', gap: '0.25rem', gridColumn: '1 / -1' }}>
            <Label required>{t('docs.f.url')}</Label>
            <Input value={draft.url} maxlength={2000} placeholder="https://…sharepoint.com/…" onInput={(e) => setDraft({ ...draft, url: inputValue(e) })} style={{ width: '100%' }} />
          </div>
          <div style={{ display: 'flex', flexDirection: 'column', gap: '0.25rem' }}>
            <Label required>{t('docs.f.title')}</Label>
            <Input value={draft.title} maxlength={300} onInput={(e) => setDraft({ ...draft, title: inputValue(e) })} style={{ width: '100%' }} />
          </div>
          <div style={{ display: 'flex', flexDirection: 'column', gap: '0.25rem' }}>
            <Label>{t('docs.f.document_type')}</Label>
            <Select style={{ width: '100%' }} onChange={(e) => setDraft({ ...draft, document_type_id: optionValue(e) })}>
              <Option value="" selected={draft.document_type_id === ''}>
                {t('map.empty')}
              </Option>
              {typeOptions.map((x) => (
                <Option key={x.id} value={x.id} selected={draft.document_type_id === x.id}>
                  {x.key === x.label ? x.label : `${x.key} – ${x.label}`}
                </Option>
              ))}
            </Select>
          </div>
          <div style={{ display: 'flex', flexDirection: 'column', gap: '0.25rem' }}>
            <Label>{t('docs.f.version')}</Label>
            <Input value={draft.version} maxlength={50} placeholder="1.0" onInput={(e) => setDraft({ ...draft, version: inputValue(e) })} style={{ width: '100%' }} />
          </div>
          <div style={{ display: 'flex', flexDirection: 'column', gap: '0.25rem', gridColumn: '1 / -1' }}>
            <Label>{t('common.note')}</Label>
            <TextArea rows={3} growing growingMaxRows={10} maxlength={10000} value={draft.note} onInput={(e) => setDraft({ ...draft, note: inputValue(e) })} style={{ width: '100%' }} />
          </div>
          <div className="toolbar" style={{ gridColumn: '1 / -1', alignItems: 'center' }}>
            {internal && <CheckBox text={t('comments.external')} checked={draft.external} onChange={(e) => setDraft({ ...draft, external: checkedValue(e) })} />}
            <span style={{ ...MUTED, fontSize: 12 }}>{draft.id ? t('docs.versionHint') : t('docs.dateHint')}</span>
            <Button design="Transparent" style={{ marginLeft: 'auto' }} onClick={() => setDraft(null)}>
              {t('map.cancel')}
            </Button>
            <Button design="Emphasized" disabled={busy || !draft.title.trim() || !draft.url.trim()} onClick={() => void save()}>
              {t('map.save')}
            </Button>
          </div>
        </div>
      )}
      {!canWrite && <span style={MUTED}>{t('docs.readOnly')}</span>}
    </div>
  );
}
