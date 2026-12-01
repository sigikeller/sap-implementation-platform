import { useEffect, useRef, useState, type KeyboardEvent } from 'react';
import { DatePicker } from '@ui5/webcomponents-react/DatePicker';
import { Bar } from '@ui5/webcomponents-react/Bar';
import { Button } from '@ui5/webcomponents-react/Button';
import { Dialog } from '@ui5/webcomponents-react/Dialog';
import { Input } from '@ui5/webcomponents-react/Input';
import { Option } from '@ui5/webcomponents-react/Option';
import { Select } from '@ui5/webcomponents-react/Select';
import { TextArea } from '@ui5/webcomponents-react/TextArea';
import type { GridEditor } from './FioriGrid';
import { useI18n } from '../../lib/i18n';
import { inputValue, optionValue } from '../../lib/ui5';

/** Eingabe in Zahl umwandeln: leer = null, ungueltig = undefined (dann wird nichts gespeichert). */
export function parseNumberInput(text: string): number | null | undefined {
  const s = text.trim().replace(',', '.');
  if (s === '') return null;
  const n = Number(s);
  return Number.isFinite(n) ? n : undefined;
}

/**
 * Editor in einer Tabellenzelle. Enter oder Verlassen des Feldes speichert, Escape bricht ab.
 * Pfeiltasten bleiben im Feld (die Tabelle wuerde sonst die Zelle wechseln).
 */
export function CellEditor({ editor, value, onCommit, onCancel }: { editor: GridEditor; value: unknown; onCommit: (v: unknown) => void; onCancel: () => void }) {
  const { t } = useI18n();
  const initial = value === null || value === undefined ? '' : String(value);
  const [text, setText] = useState(initial);
  const ref = useRef<HTMLElement & { focus: () => void }>(null);
  const done = useRef(false);

  useEffect(() => {
    // erst nach dem Rendern der Web Component fokussieren
    const id = window.setTimeout(() => ref.current?.focus(), 0);
    return () => window.clearTimeout(id);
  }, []);

  const finish = (v: string) => {
    if (done.current) return;
    done.current = true;
    if (editor === 'number') {
      const n = parseNumberInput(v);
      if (n === undefined) onCancel();
      else onCommit(n);
      return;
    }
    onCommit(editor === 'upper' ? v.toUpperCase() : v);
  };
  const cancel = () => {
    if (done.current) return;
    done.current = true;
    onCancel();
  };

  const keys = (e: KeyboardEvent<HTMLElement>) => {
    e.stopPropagation(); // keine Tabellennavigation waehrend der Eingabe
    if (e.key === 'Escape') cancel();
    if (e.key === 'Enter' && editor !== 'date' && editor !== 'longtext' && typeof editor !== 'object') finish((e.target as unknown as { value?: string }).value ?? text);
  };

  const style = { width: '100%' };

  // Langtext (Notiz): eigenes Fenster, Enter = neue Zeile, Speichern per Knopf oder Strg+Enter
  if (editor === 'longtext') {
    return (
      <Dialog
        open
        headerText={t('common.note')}
        style={{ width: 'min(640px, 95vw)' }}
        onClose={cancel}
        footer={
          <Bar
            design="Footer"
            endContent={
              <>
                <Button design="Emphasized" onClick={() => finish(text)}>
                  {t('map.save')}
                </Button>
                <Button design="Transparent" onClick={cancel}>
                  {t('map.cancel')}
                </Button>
              </>
            }
          />
        }
      >
        <TextArea
          ref={ref as never}
          rows={10}
          growing
          growingMaxRows={20}
          maxlength={10000}
          value={text}
          onInput={(e) => setText(inputValue(e))}
          onKeyDown={(e) => {
            e.stopPropagation();
            if (e.key === 'Escape') cancel();
            if (e.key === 'Enter' && (e.ctrlKey || e.metaKey)) finish((e.target as unknown as { value?: string }).value ?? text);
          }}
          style={{ width: '100%' }}
        />
      </Dialog>
    );
  }

  if (typeof editor === 'object') {
    const options = editor.options.includes(initial) ? editor.options : [initial, ...editor.options];
    return (
      <Select ref={ref as never} style={style} onKeyDown={keys} onChange={(e) => finish(optionValue(e))} onClose={() => window.setTimeout(cancel, 0)}>
        {options.map((o) => (
          <Option key={o} value={o} selected={o === initial}>
            {o}
          </Option>
        ))}
      </Select>
    );
  }

  if (editor === 'date') {
    return (
      <DatePicker
        ref={ref as never}
        style={style}
        value={initial}
        valueFormat="yyyy-MM-dd"
        formatPattern="yyyy-MM-dd"
        onKeyDown={keys}
        onChange={(e) => finish((e.detail as { value?: string }).value ?? '')}
        onBlur={(e) => {
          // Blur beim Oeffnen des Kalenders nicht als Abbruch werten
          if (!(e.currentTarget as unknown as { open?: boolean }).open) window.setTimeout(cancel, 150);
        }}
      />
    );
  }

  return (
    <Input
      ref={ref as never}
      style={style}
      type={editor === 'number' ? 'Number' : 'Text'}
      value={text}
      onInput={(e) => setText(editor === 'upper' ? inputValue(e).toUpperCase() : inputValue(e))}
      onKeyDown={keys}
      onBlur={() => finish(text)}
    />
  );
}
