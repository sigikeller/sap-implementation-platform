import { DatePicker } from '@ui5/webcomponents-react/DatePicker';

/**
 * Datumsfeld mit Kalender-Auswahl. Wert immer als JJJJ-MM-TT (ISO), leer = kein Datum.
 */
export function DateField({ value, onChange, placeholder, width = 200 }: { value: string; onChange: (v: string) => void; placeholder?: string; width?: number }) {
  return (
    <DatePicker
      value={value}
      valueFormat="yyyy-MM-dd"
      formatPattern="yyyy-MM-dd"
      placeholder={placeholder}
      style={{ width }}
      onChange={(e) => onChange((e.detail as { value?: string }).value ?? '')}
    />
  );
}
