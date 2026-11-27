import { CanActivate, ExecutionContext, Injectable, SetMetadata, UnauthorizedException } from '@nestjs/common';
import { Reflector } from '@nestjs/core';
import type { Request } from 'express';
import { isUuid } from '../common/uuid';
import { loadEnv } from '../config/env';
import type { RequestContext } from '../db/db.service';

export const IS_PUBLIC = 'isPublic';
/** Markiert einen Endpunkt als ohne Anmeldung erreichbar (z. B. Health-Check). */
export const Public = () => SetMetadata(IS_PUBLIC, true);

export type AuthedRequest = Request & { ctx?: RequestContext };

/**
 * ACHTUNG: Der Dev-Modus vertraut Headern und ist nur fuer lokale Entwicklung gedacht
 * (in Produktion per loadEnv() verboten). Vor dem ersten echten Einsatz ersetzen durch
 * OIDC-Tokenpruefung (Issuer, Signatur, Audience) und Zuordnung zu Mandant/Benutzer.
 */
@Injectable()
export class AuthGuard implements CanActivate {
  constructor(private readonly reflector: Reflector) {}

  canActivate(context: ExecutionContext): boolean {
    if (this.reflector.getAllAndOverride<boolean>(IS_PUBLIC, [context.getHandler(), context.getClass()])) {
      return true;
    }
    if (loadEnv().AUTH_MODE !== 'dev') {
      throw new UnauthorizedException('OIDC-Anmeldung ist noch nicht implementiert.');
    }
    const req = context.switchToHttp().getRequest<AuthedRequest>();
    const tenantId = String(req.headers['x-tenant-id'] ?? '');
    const userId = String(req.headers['x-user-id'] ?? '');
    if (!isUuid(tenantId) || !isUuid(userId)) {
      throw new UnauthorizedException('x-tenant-id und x-user-id (UUID) sind im Dev-Modus erforderlich.');
    }
    req.ctx = { tenantId, userId };
    return true;
  }
}
