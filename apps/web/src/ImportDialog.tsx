import { useMemo, useRef, useState } from 'react';
import { Bar } from '@ui5/webcomponents-react/Bar';
import { Button } from '@ui5/webcomponents-react/Button';
import { Dialog } from '@ui5/webcomponents-react/Dialog';
import { MessageStrip } from '@ui5/webcomponents-react/MessageStrip';
import { Option } from '@ui5/webcomponents-react/Option';
import { Select } from '@ui5/webcomponents-react/Select';
import { TextArea } from '@ui5/webcomponents-react/TextArea';
import { Title } from '@ui5/webcomponents-react/Title';
import { DICTIONARIES, TextKey, useI18n } from './i18n';
import { buildImportRows, IMPORT_COLUMNS, matchColumns } from './mappingImport';
import { parseDelimited, readTableFile, Table } from './tableImport';
import { inputValue, optionValue } from './ui5';

interface Props {
  open: boolean;
  onClose: () => void;
  /** Sendet die Zeilen; dryRun = nur pruefen. Wirft bei Fehlern (Meldung mit allen Zeilenfehlern). */
  onSubmit: (rows: Record<string, string>[], dryRun: boolean) => Promise<{ rows: number }>;
  /** Nach erfolgreichem Import (zum Neuladen) */
  onImported: () => void;
}

/** Import aus CSV, XLSX oder Zwischenablage: Spalten zuordnen, pruefen, importieren. */
export function ImportDialog({ open, onClose, onSubmit, onImported }: Props) {
  const { t } = useI18n();
  const [table, setTable] = useState<Table | null>(null);
  const [mapping, setMapping] = useState<(string | null)[]>([]);
  const [pasted, setPasted] = useState('');
  const [message, setMessage] = useState<{ type: 'Positive' | 'Negative' | 'Information'; lines: string[] } | null>(null);
  const [busy, setBusy] = useState(false);
  const fileInput = useRef<HTMLInputElement>(null);

  const dictionaries = useMemo(() => DICTIONARIES as unknown as Record<string, Record<string, string>>, []);

  const load = (next: Table) => {
    setTable(next);
    setMapping(next.length > 0 ? matchColumns(next[0]!, dictionaries) : []);
    setMessage(next.length < 2 ? { type: 'Negative', lines: [t('imp.noKey')] } : null);
  };

  const fail = (e: unknown) => setMessage({ type: 'Negative', lines: [(e as Error).message] });

  const onFile = async (file: File | undefined) => {
    if (!file) return;
    try {
      load(await readTableFile(file));
    } catch (e) {
      fail(e);
    }
  };

  const pasteFromClipboard = async () => {
    try {
      const text = await navigator.clipboard.readText();
      setPasted(text);
      load(parseDelimited(text));
    } catch (e) {
      fail(e);
    }
  };

  const rows = table ? buildImportRows(table, mapping) : [];
  const assigned = mapping.filter(Boolean).length;

  const run = async (dryRun: boolean) => {
    setBusy(true);
    try {
      const res = await onSubmit(rows, dryRun);
      if (dryRun) setMessage({ type: 'Positive', lines: [t('imp.ok', { n: res.rows })] });
      else {
        onImported();
        setMessage({ type: 'Positive', lines: [t('imp.done', { n: res.rows })] });
        setTable(null);
        setPasted('');
      }
    } catch (e) {
      // Fehlerliste: Meldungen sind mit ", " verbunden; je Fehler eine Zeile anzeigen
      setMessage({ type: 'Negative', lines: [t('imp.errors'), ...(e as Error).message.split(/, (?=Zeile \d+:|Unbekannte|… und)/)] });
    } finally {
      setBusy(false);
    }
  };

  const close = () => {
    setTable(null);
    setPasted('');
    setMessage(null);
    onClose();
  };

  const header = table?.[0] ?? [];

  return (
    <Dialog
      open={open}
      headerText={t('imp.title')}
      style={{ width: 'min(1000px, 96vw)' }}
      onClose={close}
      footer={
        <Bar
          design="Footer"
          endContent={
            <>
              <Button design="Transparent" disabled={busy || !table || assigned === 0 || rows.length === 0} onClick={() => void run(true)}>
                {t('imp.check')}
              </Button>
              <Button design="Emphasized" disabled={busy || !table || assigned === 0 || rows.length === 0} onClick={() => void run(false)}>
                {t('imp.run')}
              </Button>
              <Button design="Transparent" onClick={close}>
                {t('common.close')}
              </Button>
            </>
          }
        />
      }
    >
      <div style={{ display: 'flex', flexDirection: 'column', gap: '0.75rem' }}>
        <span style={{ color: 'var(--sapContent_LabelColor, #556b82)' }}>{t('imp.hint')}</span>
        <span style={{ color: 'var(--sapContent_LabelColor, #556b82)' }}>{t('imp.needTarget')}</span>

        <div className="toolbar" style={{ alignItems: 'center' }}>
          <label>
            {t('imp.file')}: <input ref={fileInput} type="file" accept=".csv,.tsv,.txt,.xlsx" onChange={(e) => void onFile(e.target.files?.[0])} />
          </label>
          <Button design="Default" onClick={() => void pasteFromClipboard()}>
            {t('imp.paste')}
          </Button>
        </div>
        <TextArea
          rows={3}
          placeholder={t('imp.pasteArea')}
          value={pasted}
          onInput={(e) => {
            const text = inputValue(e);
            setPasted(text);
            if (text.trim() !== '') load(parseDelimited(text));
          }}
          style={{ width: '100%' }}
        />

        {message && (
          <MessageStrip design={message.type} hideCloseButton>
            {message.lines.map((l, i) => (
              <div key={i}>{l}</div>
            ))}
          </MessageStrip>
        )}

        {table && table.length > 0 && (
          <>
            <span>{t('imp.rows', { n: Math.max(0, table.length - 1) })}</span>
            <Title level="H5">{t('imp.columns')}</Title>
            <div style={{ display: 'grid', gridTemplateColumns: 'repeat(auto-fill, minmax(260px, 1fr))', gap: '0.5rem 1rem' }}>
              {header.map((h, i) => (
                <div key={i} style={{ display: 'flex', flexDirection: 'column', gap: '0.15rem' }}>
                  <span style={{ fontWeight: 600, overflow: 'hidden', textOverflow: 'ellipsis' }}>{h || '—'}</span>
                  <Select onChange={(e) => setMapping((m) => m.map((x, j) => (j === i ? optionValue(e) || null : x)))}>
                    <Option value="" selected={mapping[i] === null}>
                      {t('imp.ignore')}
                    </Option>
                    {IMPORT_COLUMNS.map((c) => (
                      <Option key={c.key} value={c.key} selected={mapping[i] === c.key}>
                        {c.key}
                      </Option>
                    ))}
                  </Select>
                </div>
              ))}
            </div>
            <Title level="H5">{t('imp.preview')}</Title>
            <div style={{ overflow: 'auto', maxHeight: 200, border: '1px solid #d9d9d9', borderRadius: 6 }}>
              <table style={{ borderCollapse: 'collapse', width: '100%', fontSize: 13 }}>
                <thead>
                  <tr>
                    {header.map((h, i) => (
                      <th key={i} style={{ textAlign: 'left', padding: '4px 8px', background: '#f5f6f7', opacity: mapping[i] ? 1 : 0.5 }}>
                        {h}
                      </th>
                    ))}
                  </tr>
                </thead>
                <tbody>
                  {table.slice(1, 6).map((r, ri) => (
                    <tr key={ri}>
                      {header.map((_, i) => (
                        <td key={i} style={{ padding: '4px 8px', borderTop: '1px solid #eee', opacity: mapping[i] ? 1 : 0.5 }}>
                          {r[i] ?? ''}
                        </td>
                      ))}
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          </>
        )}
      </div>
    </Dialog>
  );
}
