import { z } from 'zod';

const schema = z
  .object({
    NODE_ENV: z.enum(['development', 'test', 'production']).default('development'),
    PORT: z.coerce.number().int().positive().default(3000),
    /** Verbindung als Anwendungsrolle sap_app (unterliegt Row-Level-Security). Nie als Besitzerrolle! */
    DATABASE_URL: z.string().min(1),
    /**
     * dev: Mandant/Benutzer aus Headern (nur lokal).
     * cf-access: Token von Cloudflare Access pruefen, Benutzer ueber die E-Mail-Adresse im festen Mandanten AUTH_TENANT_ID.
     * oidc: Token-Pruefung (noch zu implementieren).
     */
    AUTH_MODE: z.enum(['dev', 'cf-access', 'oidc']).default('dev'),
    /** cf-access: Team-Domain, z. B. https://meinteam.cloudflareaccess.com (Aussteller der Tokens) */
    CF_ACCESS_TEAM_DOMAIN: z.string().url().optional(),
    /** cf-access: "Application Audience (AUD) Tag" der Access-Anwendung */
    CF_ACCESS_AUD: z.string().min(1).optional(),
    /** cf-access: Mandant dieser Instanz (vorerst ein Mandant je Instanz) */
    AUTH_TENANT_ID: z.string().uuid().optional(),
  })
  .superRefine((env, issue) => {
    if (env.AUTH_MODE !== 'cf-access') return;
    for (const key of ['CF_ACCESS_TEAM_DOMAIN', 'CF_ACCESS_AUD', 'AUTH_TENANT_ID'] as const) {
      if (!env[key]) issue.addIssue({ code: z.ZodIssueCode.custom, path: [key], message: 'fuer AUTH_MODE=cf-access erforderlich' });
    }
    if (env.NODE_ENV === 'production' && env.CF_ACCESS_TEAM_DOMAIN && !env.CF_ACCESS_TEAM_DOMAIN.startsWith('https://')) {
      issue.addIssue({ code: z.ZodIssueCode.custom, path: ['CF_ACCESS_TEAM_DOMAIN'], message: 'muss in Produktion mit https:// beginnen' });
    }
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
