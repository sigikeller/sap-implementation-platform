import { z } from 'zod';

const schema = z.object({
  NODE_ENV: z.enum(['development', 'test', 'production']).default('development'),
  PORT: z.coerce.number().int().positive().default(3000),
  /** Verbindung als Anwendungsrolle sap_app (unterliegt Row-Level-Security). Nie als Besitzerrolle! */
  DATABASE_URL: z.string().min(1),
  /** dev: Mandant/Benutzer aus Headern (nur lokal). oidc: Token-Pruefung (noch zu implementieren). */
  AUTH_MODE: z.enum(['dev', 'oidc']).default('dev'),
});

export type Env = z.infer<typeof schema>;

let cached: Env | undefined;

export function loadEnv(source: NodeJS.ProcessEnv = process.env): Env {
  if (cached && source === process.env) return cached;
  const parsed = schema.safeParse(source);
  if (!parsed.success) {
    const problems = parsed.error.issues.map((i) => `${i.path.join('.')}: ${i.message}`).join('; ');
    throw new Error(`Ungueltige Umgebungsvariablen: ${problems}`);
  }
  if (parsed.data.NODE_ENV === 'production' && parsed.data.AUTH_MODE === 'dev') {
    throw new Error('AUTH_MODE=dev ist in Produktion nicht erlaubt.');
  }
  if (source === process.env) cached = parsed.data;
  return parsed.data;
}
