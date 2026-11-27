import { randomBytes } from 'node:crypto';

/**
 * UUIDv7 (RFC 9562): 48 Bit Unix-Millisekunden, danach Zufall. Zeitlich sortierbar, daher
 * indexfreundlich (kein Zerfall des B-Baums wie bei v4). Innerhalb derselben Millisekunde
 * steigt ein 12-Bit-Zaehler, damit die Reihenfolge streng monoton bleibt.
 * Die Anwendung vergibt alle IDs; der Datenbank-Default gen_random_uuid() ist nur Rueckfall.
 */
let lastMs = -1;
let counter = 0;

export function uuidv7(now: number = Date.now()): string {
  let ms = now;
  if (ms <= lastMs) {
    // gleiche (oder rueckwaerts laufende) Millisekunde: Zaehler erhoehen, Reihenfolge halten
    ms = lastMs;
    counter += 1;
    if (counter > 0xfff) {
      ms += 1;
      counter = 0;
    }
  } else {
    counter = randomBytes(2).readUInt16BE() & 0x1ff; // Start niedrig, Platz fuer Folge-IDs
  }
  lastMs = ms;

  const bytes = randomBytes(16);
  // 48 Bit Zeitstempel
  bytes[0] = Math.floor(ms / 2 ** 40) & 0xff;
  bytes[1] = Math.floor(ms / 2 ** 32) & 0xff;
  bytes[2] = Math.floor(ms / 2 ** 24) & 0xff;
  bytes[3] = Math.floor(ms / 2 ** 16) & 0xff;
  bytes[4] = Math.floor(ms / 2 ** 8) & 0xff;
  bytes[5] = ms & 0xff;
  // Version 7 + 12 Bit Zaehler
  bytes[6] = 0x70 | ((counter >> 8) & 0x0f);
  bytes[7] = counter & 0xff;
  // Variante 10xx
  bytes[8] = ((bytes[8] ?? 0) & 0x3f) | 0x80;

  const hex = bytes.toString('hex');
  return `${hex.slice(0, 8)}-${hex.slice(8, 12)}-${hex.slice(12, 16)}-${hex.slice(16, 20)}-${hex.slice(20)}`;
}

const UUID_RE = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$/i;
export function isUuid(value: string): boolean {
  return UUID_RE.test(value);
}
