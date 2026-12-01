import { describe, expect, it } from 'vitest';
import { safeHref } from './url';

describe('safeHref', () => {
  it('laesst nur http(s)-Adressen als Link zu', () => {
    expect(safeHref('https://example.sharepoint.com/sites/p/a.docx')).toBe('https://example.sharepoint.com/sites/p/a.docx');
    expect(safeHref(' HTTP://intranet/doc ')).toBe('HTTP://intranet/doc');
    for (const u of ['javascript:alert(1)', 'data:text/html,x', 'file:///c:/x', '//evil.example', '', null, undefined]) expect(safeHref(u)).toBeUndefined();
  });
});
