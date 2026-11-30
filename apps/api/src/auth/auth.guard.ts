import { CanActivate, ExecutionContext, Injectable, SetMetadata, UnauthorizedException } from '@nestjs/common';
import { Reflector } from '@nestjs/core';
import type { Request } from 'express';
import { isUuid } from '../common/uuid';
import { loadEnv } from '../config/env';
import { DbService, type RequestContext } from '../db/db.service';
import { CF_ACCESS_HEADER, CfAccessVerifier, resolveAccessUser } from './cf-access';

export const IS_PUBLIC = 'isPublic';
/** Markiert einen Endpunkt als ohne Anmeldung erreichbar (z. B. Health-Check). */
export const Public = () => SetMetadata(IS_PUBLIC, true);

export type AuthedRequest = Request & { ctx?: RequestContext };

/**
 * Setzt Mandant und Benutzer der Anfrage (req.ctx) je nach AUTH_MODE:
 * - dev: vertraut den Headern x-tenant-id/x-user-id. Nur lokale Entwicklung, in Produktion per loadEnv() verboten.
 * - cf-access: prueft das Token von Cloudflare Access und ordnet die E-Mail-Adresse einem Benutzer zu (cf-access.ts).
 *   Die Dev-Header werden dabei ignoriert.
 * - oidc: noch nicht implementiert.
 */
@Injectable()
export class AuthGuard implements CanActivate {
  private verifier?: CfAccessVerifier;

  constructor(
    private readonly reflector: Reflector,
    private readonly db: DbService,
  ) {}

  async canActivate(context: ExecutionContext): Promise<boolean> {
    if (this.reflector.getAllAndOverride<boolean>(IS_PUBLIC, [context.getHandler(), context.getClass()])) {
      return true;
    }
    const req = context.switchToHttp().getRequest<AuthedRequest>();
    const env = loadEnv();

    if (env.AUTH_MODE === 'cf-access') {
      // loadEnv() stellt sicher, dass die drei Werte im Modus cf-access gesetzt sind
      this.verifier ??= new CfAccessVerifier({ teamDomain: env.CF_ACCESS_TEAM_DOMAIN!, audience: env.CF_ACCESS_AUD! });
      const raw = req.headers[CF_ACCESS_HEADER];
      const identity = await this.verifier.verify(Array.isArray(raw) ? undefined : raw);
      req.ctx = await resolveAccessUser(this.db, env.AUTH_TENANT_ID!, identity);
      return true;
    }

    if (env.AUTH_MODE !== 'dev') {
      throw new UnauthorizedException('OIDC-Anmeldung ist noch nicht implementiert.');
    }
    const tenantId = String(req.headers['x-tenant-id'] ?? '');
    const userId = String(req.headers['x-user-id'] ?? '');
    if (!isUuid(tenantId) || !isUuid(userId)) {
      throw new UnauthorizedException('x-tenant-id und x-user-id (UUID) sind im Dev-Modus erforderlich.');
    }
    req.ctx = { tenantId, userId };
    return true;
  }
}
