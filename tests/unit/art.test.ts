import { describe, expect, it } from 'vitest';
import { SHAPES } from '../../src/render/gemArt';
import { GEMS } from '../../src/data/gems';

describe('gem sprites', () => {
  for (const [name, rows] of Object.entries(SHAPES)) {
    it(`${name} is exactly 16×16 and uses only known palette keys`, () => {
      expect(rows).toHaveLength(16);
      for (const r of rows) {
        expect(r, `row "${r}"`).toHaveLength(16);
        expect(/^[.odmlwx]+$/.test(r), `row "${r}" has unknown chars`).toBe(true);
      }
    });
  }

  it('every gem uses a defined shape', () => {
    for (const g of GEMS) expect(SHAPES[g.shape], g.id).toBeDefined();
  });
});
