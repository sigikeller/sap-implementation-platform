/**
 * Zeitpunkt mit Zeitzone anzeigen: Ortszeit des Browsers und Abstand zu UTC, z. B. "2026-12-04 17:29 +01:00".
 * Die API liefert timestamptz als ISO-Text in UTC (…Z); Sortieren, Filtern und Export nutzen diesen Rohwert.
 */
export function formatTimestamp(value: unknown): string {
  if (value === null || value === undefined || value === '') return '';
  const d = value instanceof Date ? value : new Date(String(value));
  if (Number.isNaN(d.getTime())) return String(value);
  const p = (n: number) => String(n).padStart(2, '0');
  const off = -d.getTimezoneOffset();
  const sign = off >= 0 ? '+' : '-';
  const abs = Math.abs(off);
  return `${d.getFullYear()}-${p(d.getMonth() + 1)}-${p(d.getDate())} ${p(d.getHours())}:${p(d.getMinutes())} ${sign}${p(Math.floor(abs / 60))}:${p(abs % 60)}`;
}
