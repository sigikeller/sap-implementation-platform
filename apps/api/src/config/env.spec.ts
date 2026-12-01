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
    ).toThrow(/production/);
  });
});
