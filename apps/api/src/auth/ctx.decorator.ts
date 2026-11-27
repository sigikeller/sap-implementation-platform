import { createParamDecorator, ExecutionContext, UnauthorizedException } from '@nestjs/common';
import type { AuthedRequest } from './auth.guard';
import type { RequestContext } from '../db/db.service';

/** Liefert Mandant und Benutzer der aktuellen Anfrage (vom AuthGuard gesetzt). */
export const Ctx = createParamDecorator((_data: unknown, context: ExecutionContext): RequestContext => {
  const ctx = context.switchToHttp().getRequest<AuthedRequest>().ctx;
  if (!ctx) throw new UnauthorizedException();
  return ctx;
});
