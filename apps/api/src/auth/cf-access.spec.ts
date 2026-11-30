import { ForbiddenException, UnauthorizedException } from '@nestjs/common';
import { createLocalJWKSet, exportJWK, generateKeyPair, SignJWT, type CryptoKey, type JWK } from 'jose';
import { beforeAll, describe, expect, it, vi } from 'vitest';
import { CfAccessVerifier, resolveAccessUser } from './cf-access';

const TEAM = 'https://team.cloudflareaccess.com';
const AUD = 'aud-tag-123';
const TENANT = '01900000-0000-7000-8000-000000000001';

let privateKey: CryptoKey;
let otherKey: CryptoKey;
let jwk: JWK;

beforeAll(async () => {
  const pair = await generateKeyPair('RS256');
  privateKey = pair.privateKey;
  jwk = { ...(await exportJWK(pair.publicKey)), kid: 'k1', alg: 'RS256' };
  otherKey = (await generateKeyPair('RS256')).privateKey;
});

function verifier() {
  return new CfAccessVerifier({ teamDomain: `${TEAM}/`, audience: AUD, keys: createLocalJWKSet({ keys: [jwk] }) });
}

function token(claims: Record<string, unknown> = {}, opts: { key?: CryptoKey; iss?: string; aud?: string; exp?: string | number } = {}) {
  return new SignJWT({ email: 'Sigi@Example.ch', ...claims })
    .setProtectedHeader({ alg: 'RS256', kid: 'k1' })
    .setSubject('sub-1')
    .setIssuer(opts.iss ?? TEAM)
    .setAudience(opts.aud ?? AUD)
    .setIssuedAt()
    .setExpirationTime(opts.exp ?? '5m')
    .sign(opts.key ?? privateKey);
}

describe('CfAccessVerifier', () => {
  it('nimmt ein gueltiges Token an und liefert E-Mail und sub', async () => {
    await expect(verifier().verify(await token())).resolves.toEqual({ email: 'Sigi@Example.ch', subject: 'sub-1' });
  });

  it('weist fehlendes Token ab', async () => {
    await expect(verifier().verify(undefined)).rejects.toBeInstanceOf(UnauthorizedException);
  });

  it.each([
    ['falsche Audience', { aud: 'andere-app' }],
    ['falscher Aussteller', { iss: 'https://boese.cloudflareaccess.com' }],
    ['abgelaufen', { exp: Math.floor(Date.now() / 1000) - 120 }],
  ])('weist ab: %s', async (_name, opts) => {
    await expect(verifier().verify(await token({}, opts))).rejects.toBeInstanceOf(UnauthorizedException);
  });

  it('weist eine fremde Signatur ab', async () => {
    await expect(verifier().verify(await token({}, { key: otherKey }))).rejects.toBeInstanceOf(UnauthorizedException);
  });

  it('weist ein unsigniertes Token (alg none) ab', async () => {
    const enc = (o: object) => Buffer.from(JSON.stringify(o)).toString('base64url');
    const now = Math.floor(Date.now() / 1000);
    const unsigned = `${enc({ alg: 'none' })}.${enc({ email: 'x@y.ch', sub: 's', iss: TEAM, aud: AUD, exp: now + 300 })}.`;
    await expect(verifier().verify(unsigned)).rejects.toBeInstanceOf(UnauthorizedException);
  });

  it('weist Tokens ohne E-Mail ab', async () => {
    await expect(verifier().verify(await token({ email: undefined }))).rejects.toBeInstanceOf(UnauthorizedException);
  });

  it('weist Muell ab', async () => {
    await expect(verifier().verify('kein.jwt')).rejects.toBeInstanceOf(UnauthorizedException);
  });
});

describe('resolveAccessUser', () => {
  function fakeDb(rows: { id: string; idp_subject: string | null }[]) {
    const query = vi.fn(async (sql: string) => (sql.startsWith('SELECT') ? { rows } : { rows: [] }));
    const withTenant = vi.fn(async (_ctx: unknown, fn: (c: unknown) => unknown) => fn({ query }));
    return { db: { withTenant } as never, withTenant, query };
  }
  const identity = { email: 'Sigi@Example.ch', subject: 'sub-1' };

  it('liefert Mandant und Benutzer, arbeitet im Mandanten der Instanz und speichert sub beim ersten Mal', async () => {
    const { db, withTenant, query } = fakeDb([{ id: 'u1', idp_subject: null }]);
    await expect(resolveAccessUser(db, TENANT, identity)).resolves.toEqual({ tenantId: TENANT, userId: 'u1' });
    expect(withTenant.mock.calls[0]?.[0]).toEqual({ tenantId: TENANT, userId: '' });
    expect(query.mock.calls[0]?.[0]).toMatch(/lower\(email\) = lower\(\$1\) AND status = 'active'/);
    expect(query).toHaveBeenCalledWith(expect.stringMatching(/^UPDATE app_user SET idp_subject/), ['u1', 'sub-1']);
  });

  it('aendert idp_subject nicht, wenn es schon gesetzt ist', async () => {
    const { db, query } = fakeDb([{ id: 'u1', idp_subject: 'sub-1' }]);
    await resolveAccessUser(db, TENANT, identity);
    expect(query).toHaveBeenCalledTimes(1);
  });

  it('weist unbekannte oder inaktive Benutzer mit 403 ab', async () => {
    await expect(resolveAccessUser(fakeDb([]).db, TENANT, identity)).rejects.toBeInstanceOf(ForbiddenException);
  });

  it('weist mehrdeutige Treffer (gleiche Adresse, andere Schreibweise) mit 403 ab', async () => {
    const { db } = fakeDb([{ id: 'u1', idp_subject: null }, { id: 'u2', idp_subject: null }]);
    await expect(resolveAccessUser(db, TENANT, identity)).rejects.toBeInstanceOf(ForbiddenException);
  });
});
