/**
 * Kleine Helfer, um Werte aus UI5-Web-Components-Ereignissen zu lesen.
 * Die Komponenten liefern ein benutzerdefiniertes Ereignis; der Wert steht am Element.
 */
export function inputValue(e: { target: unknown }): string {
  return (e.target as { value?: string }).value ?? '';
}

export function optionValue(e: { detail: unknown }): string {
  const option = (e.detail as { selectedOption?: { value?: string } }).selectedOption;
  return option?.value ?? '';
}

export function checkedValue(e: { target: unknown }): boolean {
  return Boolean((e.target as { checked?: boolean }).checked);
}
