import { useState } from 'react';
import type { GridApi } from 'ag-grid-community';
import { Bar } from '@ui5/webcomponents-react/Bar';
import { Button } from '@ui5/webcomponents-react/Button';
import { CheckBox } from '@ui5/webcomponents-react/CheckBox';
import { Dialog } from '@ui5/webcomponents-react/Dialog';
import { useI18n } from '../../lib/i18n';
import { checkedValue } from '../../lib/ui5';

/** Fenster zum Ein- und Ausblenden der Spalten einer Liste. Aktionsspalten (Archivieren usw.) sind nicht auswaehlbar. */
export function ColumnChooser<T>({ api, open, onClose }: { api: GridApi<T> | null; open: boolean; onClose: () => void }) {
  const { t } = useI18n();
  const [, setTick] = useState(0);
  const columns = (api?.getColumns() ?? []).filter((c) => c.getColId() !== 'actions');

  const toggle = (colId: string, visible: boolean) => {
    api?.setColumnsVisible([colId], visible);
    setTick((n) => n + 1);
  };
  const showAll = () => {
    api?.setColumnsVisible(columns.map((c) => c.getColId()), true);
    setTick((n) => n + 1);
  };

  return (
    <Dialog
      open={open}
      headerText={t('grid.chooseColumns')}
      onClose={onClose}
      footer={
        <Bar
          design="Footer"
          startContent={
            <Button design="Transparent" onClick={showAll}>
              {t('grid.showAll')}
            </Button>
          }
          endContent={
            <Button design="Emphasized" onClick={onClose}>
              {t('common.close')}
            </Button>
          }
        />
      }
    >
      <div style={{ display: 'flex', flexDirection: 'column', minWidth: 280 }}>
        {columns.map((c) => (
          <CheckBox
            key={c.getColId()}
            text={c.getColDef().headerName || c.getColDef().field || c.getColId()}
            checked={c.isVisible()}
            onChange={(e) => toggle(c.getColId(), checkedValue(e))}
          />
        ))}
      </div>
    </Dialog>
  );
}
