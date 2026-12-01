import { Input } from '@ui5/webcomponents-react/Input';
import { IdKind, MAX_ID_LENGTH } from '../../lib/api';
import { useI18n } from '../../lib/i18n';
import { matchesPattern, useSettings } from '../../lib/settings';
import { inputValue } from '../../lib/ui5';

/**
 * Pruefung eines fachlichen Schluessels gegen das Muster des Mandanten (Konfigurator).
 * Liefert die Fehlermeldung (Hinweis aus dem Konfigurator, sonst das Muster) oder null. Leer = noch keine Meldung.
 */
export function useIdCheck(kind: IdKind): (value: string) => string | null {
  const { settings } = useSettings();
  const { t } = useI18n();
  const pattern = settings.id_patterns[kind];
  const hint = settings.id_pattern_hints?.[kind];
  return (value: string) => {
    if (value === '' || matchesPattern(pattern, value)) return null;
    return hint || t('ids.invalid', { pattern: pattern ?? '' });
  };
}

/** Eingabefeld fuer einen fachlichen Schluessel: wandelt in Grossbuchstaben um und zeigt den Hinweis bei ungueltiger Eingabe. */
export function IdInput({ kind, value, onChange, placeholder, width = 150, required = true }: { kind: IdKind; value: string; onChange: (v: string) => void; placeholder: string; width?: number; required?: boolean }) {
  const check = useIdCheck(kind);
  const error = check(value);
  return (
    <Input
      required={required}
      maxlength={MAX_ID_LENGTH}
      placeholder={placeholder}
      value={value}
      onInput={(e) => onChange(inputValue(e).toUpperCase())}
      valueState={error ? 'Negative' : 'None'}
      valueStateMessage={<div>{error}</div>}
      style={{ width }}
    />
  );
}
