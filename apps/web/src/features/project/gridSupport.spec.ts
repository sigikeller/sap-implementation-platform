import { describe, expect, it, vi } from 'vitest';
import { createEditBatcher } from './gridSupport';

describe('createEditBatcher', () => {
  it('laedt nach mehreren parallelen Aenderungen nur einmal neu und sammelt Fehler', async () => {
    const batch = createEditBatcher();
    const done = vi.fn();
    const ok = () => Promise.resolve();
    const fail = () => Promise.reject(new Error('Invalid value.'));
    await Promise.all([batch(ok, done), batch(fail, done), batch(fail, done), batch(ok, done)]);
    expect(done).toHaveBeenCalledTimes(1);
    expect(done).toHaveBeenCalledWith(['Invalid value.']);
    await batch(ok, done);
    expect(done).toHaveBeenLastCalledWith([]);
  });
});
