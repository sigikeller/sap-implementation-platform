import { useCallback, useEffect, useRef, useState } from 'react';
import { Bar } from '@ui5/webcomponents-react/Bar';
import { Button } from '@ui5/webcomponents-react/Button';
import { CheckBox } from '@ui5/webcomponents-react/CheckBox';
import { Dialog } from '@ui5/webcomponents-react/Dialog';
import { Input } from '@ui5/webcomponents-react/Input';
import { Option } from '@ui5/webcomponents-react/Option';
import { Select } from '@ui5/webcomponents-react/Select';
import { api, GridLayout } from '../../lib/api';
import { useI18n } from '../../lib/i18n';
import { checkedValue, inputValue, optionValue } from '../../lib/ui5';

export type LayoutState = Record<string, unknown>;

interface Props {
  gridKey: string;
  /** Grid ist initialisiert: erst dann kann eine Standardansicht angewendet werden */
  ready: boolean;
  capture: () => LayoutState;
  apply: (state: LayoutState | null) => void;
}

/** Persoenliche Ansichten einer Liste: laden, speichern, als Standard setzen, loeschen. Gespeichert wird je Benutzer in der Datenbank. */
export function GridLayouts({ gridKey, ready, capture, apply }: Props) {
  const { t } = useI18n();
  const [layouts, setLayouts] = useState<GridLayout[]>([]);
  const [selected, setSelected] = useState('');
  const [saveOpen, setSaveOpen] = useState(false);
  const [name, setName] = useState('');
  const [asDefault, setAsDefault] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const appliedFor = useRef<string | null>(null);

  const guard = useCallback(async (fn: () => Promise<GridLayout[]>) => {
    try {
      const next = await fn();
      setLayouts(next);
      setError(null);
      return next;
    } catch (e) {
      setError((e as Error).message);
      return null;
    }
  }, []);

  // Beim ersten Anzeigen der Liste die Standardansicht anwenden
  useEffect(() => {
    if (!ready || appliedFor.current === gridKey) return;
    appliedFor.current = gridKey;
    void guard(() => api.listLayouts(gridKey)).then((list) => {
      const def = list?.find((l) => l.is_default);
      if (def) {
        setSelected(def.id);
        apply(def.state);
      }
    });
  }, [ready, gridKey, guard, apply]);

  const current = layouts.find((l) => l.id === selected) ?? null;

  const choose = (id: string) => {
    setSelected(id);
    apply(layouts.find((l) => l.id === id)?.state ?? null);
  };

  const save = async () => {
    const trimmed = name.trim();
    if (!trimmed) return;
    const list = await guard(() => api.saveLayout({ grid_key: gridKey, name: trimmed, state: capture(), is_default: asDefault }));
    if (list) {
      setSelected(list.find((l) => l.name === trimmed)?.id ?? '');
      setSaveOpen(false);
    }
  };

  return (
    <>
      <Select style={{ minWidth: '13rem' }} title={t('grid.view')} onChange={(e) => choose(optionValue(e))}>
        <Option value="" selected={selected === ''}>
          {t('grid.viewStandard')}
        </Option>
        {layouts.map((l) => (
          <Option key={l.id} value={l.id} selected={selected === l.id}>
            {l.is_default ? '★ ' : ''}
            {l.name}
          </Option>
        ))}
      </Select>
      <Button
        design="Transparent"
        onClick={() => {
          setName(current?.name ?? '');
          setAsDefault(current?.is_default ?? false);
          setSaveOpen(true);
        }}
      >
        {t('grid.saveView')}
      </Button>
      {current && (
        <>
          <Button design="Transparent" onClick={() => void guard(() => api.setLayoutDefault(current.id, !current.is_default))}>
            {current.is_default ? t('grid.unsetDefault') : t('grid.setDefault')}
          </Button>
          <Button
            design="Transparent"
            onClick={async () => {
              if (await guard(() => api.deleteLayout(current.id))) {
                setSelected('');
                apply(null);
              }
            }}
          >
            {t('grid.deleteView')}
          </Button>
        </>
      )}
      {error && <span style={{ color: 'var(--sapNegativeColor, #b00)' }}>{error}</span>}

      <Dialog
        open={saveOpen}
        headerText={t('grid.saveView')}
        onClose={() => setSaveOpen(false)}
        footer={
          <Bar
            design="Footer"
            endContent={
              <>
                <Button design="Emphasized" disabled={!name.trim()} onClick={() => void save()}>
                  {t('map.save')}
                </Button>
                <Button design="Transparent" onClick={() => setSaveOpen(false)}>
                  {t('map.cancel')}
                </Button>
              </>
            }
          />
        }
      >
        <div style={{ display: 'flex', flexDirection: 'column', gap: '0.75rem', minWidth: 300 }}>
          <Input placeholder={t('grid.viewName')} value={name} maxlength={60} onInput={(e) => setName(inputValue(e))} />
          <CheckBox text={t('grid.makeDefault')} checked={asDefault} onChange={(e) => setAsDefault(checkedValue(e))} />
        </div>
      </Dialog>
    </>
  );
}
