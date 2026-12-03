import { describe, expect, it } from 'vitest';
import { DEFAULT_DENSITY, parseDensity, ROW_HEIGHTS } from './gridDensity';

describe('parseDensity', () => {
  it('liest gueltige Stufen und faellt sonst auf die kompakte Standardhoehe zurueck', () => {
    expect(parseDensity('large')).toBe('large');
    expect(parseDensity('medium')).toBe('medium');
    expect(parseDensity(null)).toBe(DEFAULT_DENSITY);
    expect(parseDensity('huge')).toBe(DEFAULT_DENSITY);
    expect(DEFAULT_DENSITY).toBe('compact');
  });
  it('Stufen steigen an', () => {
    expect(ROW_HEIGHTS.compact).toBeLessThan(ROW_HEIGHTS.medium);
    expect(ROW_HEIGHTS.medium).toBeLessThan(ROW_HEIGHTS.large);
  });
});
