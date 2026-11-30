import { Bar } from '@ui5/webcomponents-react/Bar';
import { Button } from '@ui5/webcomponents-react/Button';
import { CheckBox } from '@ui5/webcomponents-react/CheckBox';
import { Dialog } from '@ui5/webcomponents-react/Dialog';
import { useI18n } from '../../lib/i18n';
import { checkedValue } from '../../lib/ui5';

export interface ChooserColumn {
  id: string;
  label: string;
  visible: boolean;
}

/** Fenster zum Ein- und Ausblenden der Spalten einer Liste. Aktionsspalten (Archivieren usw.) gibt der Aufrufer nicht mit. */
export function ColumnChooser({
  columns,
  open,
  onToggle,
  onShowAll,
  onClose,
}: {
  columns: ChooserColumn[];
  open: boolean;
  onToggle: (id: string, visible: boolean) => void;
  onShowAll: () => void;
  onClose: () => void;
}) {
  const { t } = useI18n();
  return (
    <Dialog
      open={open}
      headerText={t('grid.chooseColumns')}
      onClose={onClose}
      footer={
        <Bar
          design="Footer"
          startContent={
            <Button design="Transparent" onClick={onShowAll}>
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
          <CheckBox key={c.id} text={c.label} checked={c.visible} onChange={(e) => onToggle(c.id, checkedValue(e))} />
        ))}
      </div>
    </Dialog>
  );
}
