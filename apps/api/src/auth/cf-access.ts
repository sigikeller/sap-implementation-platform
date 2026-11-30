import { ForbiddenException, UnauthorizedException } from '@nestjs/common';
import { createRemoteJWKSet, jwtVerify, type JWTVerifyGetKey } from 'jose';
import type { DbService, RequestContext } from '../db/db.service';

/**
 * Anmeldung hinter Cloudflare Access (AUTH_MODE=cf-access).
 * Cloudflare schickt bei jeder Anfrage das signierte Token im Header Cf-Access-Jwt-Assertion mit.
 * Wir pruefen Signatur (Schluessel von <team>/cdn-cgi/access/certs), Aussteller, Audience und Ablauf selbst,
 * statt uns darauf zu verlassen, dass die API nur hinter dem Tunnel erreichbar ist.
 */
export const CF_ACCESS_HEADER = 'cf-access-jwt-assertion';

export interface AccessIdentity {
  email: string;
  subject: string;
}

export interface CfAccessOptions {
  teamDomain: string;
  audience: string;
  /** Nur fuer Tests: eigene Schluessel statt der von Cloudflare */
  keys?: JWTVerifyGetKey;
}

export class CfAccessVerifier {
  private readonly issuer: string;
  private readonly keys: JWTVerifyGetKey;

  constructor(private readonly options: CfAccessOptions) {
    this.issuer = options.teamDomain.replace(/\/+$/, '');
    // jose haelt die Schluessel im Speicher und laedt sie bei unbekannter Schluessel-ID neu
    this.keys = options.keys ?? createRemoteJWKSet(new URL(`${this.issuer}/cdn-cgi/access/certs`));
  }

  async verify(token: string | undefined): Promise<AccessIdentity> {
    if (!token) throw new UnauthorizedException('Nicht angemeldet.');
    let payload;
    try {
      ({ payload } = await jwtVerify(token, this.keys, {
        issuer: this.issuer,
        audience: this.options.audience,
        algorithms: ['RS256'],
        clockTolerance: 30,
      }));
    } catch {
      throw new UnauthorizedException('Anmeldung ungueltig oder abgelaufen.');
    }
    const email = typeof payload['email'] === 'string' ? payload['email'].trim() : '';
    if (!email || typeof payload.sub !== 'string' || !payload.sub) {
      throw new UnauthorizedException('Anmeldung ungueltig oder abgelaufen.');
    }
    return { email, subject: payload.sub };
  }
}

/**
 * Ordnet die angemeldete E-Mail-Adresse einem aktiven Benutzer im Mandanten der Instanz zu (ohne Gross-/Kleinschreibung).
 * Laeuft ueber withTenant, die Row-Level-Security bleibt also wirksam. Unbekannte oder inaktive Adressen: 403.
 * Bei der ersten Anmeldung wird die Kennung aus dem Token (sub) in idp_subject gespeichert.
 */
export async function resolveAccessUser(db: Pick<DbService, 'withTenant'>, tenantId: string, identity: AccessIdentity): Promise<RequestContext> {
  return db.withTenant({ tenantId, userId: '' }, async (c) => {
    const res = await c.query<{ id: string; idp_subject: string | null }>(
      `SELECT id, idp_subject FROM app_user WHERE lower(email) = lower($1) AND status = 'active'`,
      [identity.email],
    );
    const user = res.rows.length === 1 ? res.rows[0] : undefined;
    if (!user) throw new ForbiddenException('Kein Zugang. Bitte an die Administration wenden.');
    if (!user.idp_subject) {
      await c.query('UPDATE app_user SET idp_subject = $2 WHERE id = $1 AND idp_subject IS NULL', [user.id, identity.subject]);
    }
    return { tenantId, userId: user.id };
  });
}
