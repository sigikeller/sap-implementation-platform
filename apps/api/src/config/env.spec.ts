import { describe, expect, it } from 'vitest';
import { loadEnv } from './env';

describe('loadEnv', () => {
  it('verlangt DATABASE_URL', () => {
    expect(() => loadEnv({ NODE_ENV: 'test' } as NodeJS.ProcessEnv)).toThrow(/DATABASE_URL/);
  });

  it('setzt Standardwerte', () => {
    const env = loadEnv({ NODE_ENV: 'test', DATABASE_URL: 'postgres://x' } as NodeJS.ProcessEnv);
    expect(env.PORT).toBe(3000);
    expect(env.AUTH_MODE).toBe('dev');
  });

  it('verbietet den Dev-Login in Produktion', () => {
    expect(() =>
      loadEnv({ NODE_ENV: 'production', DATABASE_URL: 'postgres://x', AUTH_MODE: 'dev' } as NodeJS.ProcessEnv),
    ).toThrow(/Produktion/);
  });

  const cf = {
    DATABASE_URL: 'postgres://x',
    AUTH_MODE: 'cf-access',
    CF_ACCESS_TEAM_DOMAIN: 'https://team.cloudflareaccess.com',
    CF_ACCESS_AUD: 'aud-tag',
    AUTH_TENANT_ID: '01900000-0000-7000-8000-000000000001',
  };

  it('erlaubt cf-access in Produktion', () => {
    expect(loadEnv({ ...cf, NODE_ENV: 'production' } as NodeJS.ProcessEnv).AUTH_MODE).toBe('cf-access');
  });

  it.each(['CF_ACCESS_TEAM_DOMAIN', 'CF_ACCESS_AUD', 'AUTH_TENANT_ID'])('verlangt %s bei cf-access', (key) => {
    const env = { ...cf, NODE_ENV: 'test' } as Record<string, string>;
    delete env[key];
    expect(() => loadEnv(env as NodeJS.ProcessEnv)).toThrow(new RegExp(key));
  });

  it('verlangt https fuer die Team-Domain in Produktion', () => {
    expect(() =>
      loadEnv({ ...cf, NODE_ENV: 'production', CF_ACCESS_TEAM_DOMAIN: 'http://team.cloudflareaccess.com' } as NodeJS.ProcessEnv),
    ).toThrow(/https/);
  });

  it('verlangt eine UUID als AUTH_TENANT_ID', () => {
    expect(() => loadEnv({ ...cf, NODE_ENV: 'test', AUTH_TENANT_ID: 'demo' } as NodeJS.ProcessEnv)).toThrow(/AUTH_TENANT_ID/);
  });
});
