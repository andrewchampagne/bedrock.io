import { describe, expect, it } from 'vitest';
import { CARGOS, HATS, SLOTS } from '../../src/data/cosmetics';
import { GEMS } from '../../src/data/gems';
import { cartLookFor, hintFor, isUnlocked, minerLookFor, newUnlocks, progressFrom, sanitizeOutfit, unlockKey, type Progress } from '../../src/logic/cosmetics';
import { DEFAULT_OUTFIT } from '../../src/logic/storage';
import { drawMiner, drawMinecart, type Pose } from '../../src/render/miner';

const NONE: Progress = { deepest: 0, maxTier: 0, distinctGems: 0 };
const ALL: Progress = { deepest: 1e9, maxTier: 6, distinctGems: GEMS.length };

/** Just enough of a 2D context to run the sprite code and record what it paints. */
function fakeCtx() {
  const fills: string[] = [];
  const ctx = {
    fillStyle: '' as string,
    fillRect() { fills.push(this.fillStyle); },
    save() {}, restore() {}, translate() {}, scale() {},
  };
  return { ctx: ctx as unknown as CanvasRenderingContext2D, fills };
}

describe('cosmetics catalogue', () => {
  it('has unique ids within each slot', () => {
    for (const s of SLOTS) {
      const ids = s.options.map((o) => o.id);
      expect(new Set(ids).size, s.key).toBe(ids.length);
    }
  });

  it('defaults are free, match DEFAULT_OUTFIT, and every slot has at least two free picks', () => {
    for (const s of SLOTS) {
      expect(s.options[0].req.kind, s.key).toBe('free');
      expect(DEFAULT_OUTFIT[s.key], s.key).toBe(s.options[0].id);
      expect(s.options.filter((o) => o.req.kind === 'free').length, s.key).toBeGreaterThanOrEqual(2);
    }
  });

  it('every earned option is reachable', () => {
    for (const s of SLOTS) for (const o of s.options) expect(isUnlocked(o.req, ALL), `${s.key}:${o.id}`).toBe(true);
  });

  it('cargo heaps fit the 16-wide rim and hats stay near the head', () => {
    for (const c of CARGOS) for (const r of c.rows ?? []) expect(r.length, c.id).toBe(16);
    for (const hat of HATS) {
      for (const [x, y, w, hgt] of hat.rects) {
        expect(x, hat.id).toBeGreaterThanOrEqual(-6);
        expect(x + w, hat.id).toBeLessThanOrEqual(6);
        expect(y, hat.id).toBeGreaterThanOrEqual(-20);
        expect(y + hgt, hat.id).toBeLessThanOrEqual(-14);
      }
    }
  });
});

describe('unlock rules', () => {
  it('checks each requirement kind at its boundary', () => {
    expect(isUnlocked({ kind: 'free' }, NONE)).toBe(true);
    expect(isUnlocked({ kind: 'depth', m: 1400 }, { ...NONE, deepest: 1399 })).toBe(false);
    expect(isUnlocked({ kind: 'depth', m: 1400 }, { ...NONE, deepest: 1400 })).toBe(true);
    expect(isUnlocked({ kind: 'tier', tier: 5 }, { ...NONE, maxTier: 4 })).toBe(false);
    expect(isUnlocked({ kind: 'tier', tier: 5 }, { ...NONE, maxTier: 6 })).toBe(true);
    expect(isUnlocked({ kind: 'gems', n: 10 }, { ...NONE, distinctGems: 9 })).toBe(false);
    expect(isUnlocked({ kind: 'gems', n: 10 }, { ...NONE, distinctGems: 10 })).toBe(true);
  });

  it('builds progress from the codex', () => {
    const gold = GEMS.find((g) => g.tier === 4)!;
    const pebble = GEMS.find((g) => g.tier === 1)!;
    const p = progressFrom({ [gold.id]: { count: 1, first: 'x' }, [pebble.id]: { count: 3, first: 'x' }, bogus: { count: 1, first: 'x' } }, 900);
    expect(p).toEqual({ deepest: 900, maxTier: 4, distinctGems: 2 });
  });

  it('writes readable hints', () => {
    expect(hintFor({ kind: 'depth', m: 3700 })).toBe('Reach Magma Veins (3,700 m)');
    expect(hintFor({ kind: 'tier', tier: 6 })).toBe('Find a Motherlode gem');
    expect(hintFor({ kind: 'tier', tier: 4 })).toBe('Find a Precious gem or better');
    expect(hintFor({ kind: 'gems', n: 12 })).toBe('Find 12 different gems');
  });
});

describe('outfits', () => {
  it('sanitize falls back on unknown or locked choices', () => {
    const o = sanitizeOutfit({ ...DEFAULT_OUTFIT, hat: 'goldhelm', pick: 'no-such-pick', paint: 'rust', seen: [] }, NONE);
    expect(o.hat).toBe('hardhat');
    expect(o.pick).toBe('iron');
    expect(o.paint).toBe('rust');
    expect(sanitizeOutfit({ ...DEFAULT_OUTFIT, hat: 'goldhelm' }, ALL).hat).toBe('goldhelm');
  });

  it('newUnlocks lists earned options not yet seen, never free ones', () => {
    expect(newUnlocks(NONE, [])).toEqual([]);
    const p = { ...NONE, deepest: 400 };
    expect(newUnlocks(p, [])).toEqual([unlockKey('hat', 'copperpot'), unlockKey('cargo', 'ore')]);
    expect(newUnlocks(p, [unlockKey('hat', 'copperpot')])).toEqual([unlockKey('cargo', 'ore')]);
  });

  it('every option draws without error and actually changes the sprite', () => {
    const poses: Pose[] = ['idle', 'raise', 'swing', 'cheer', 'brace', 'wipe', 'ride'];
    const base = fakeCtx();
    drawMiner(base.ctx, 20, 30, 'idle', 0, true, 1, minerLookFor(DEFAULT_OUTFIT));
    for (const s of SLOTS) {
      for (const opt of s.options) {
        const outfit = { ...DEFAULT_OUTFIT, [s.key]: opt.id };
        const { ctx, fills } = fakeCtx();
        if (s.tab === 'miner') {
          for (const pose of poses) for (const facing of [1, -1] as const) drawMiner(ctx, 20, 30, pose, 0, true, facing, minerLookFor(outfit));
          if (opt.id !== s.options[0].id) {
            const one = fakeCtx();
            drawMiner(one.ctx, 20, 30, 'idle', 0, true, 1, minerLookFor(outfit));
            expect(one.fills, `${s.key}:${opt.id}`).not.toEqual(base.fills);
          }
        } else {
          drawMinecart(ctx, 20, 30, 1, true, cartLookFor(outfit));
          drawMinecart(ctx, 20, 30, 1, true, cartLookFor(outfit), false);
        }
        expect(fills.length, `${s.key}:${opt.id}`).toBeGreaterThan(0);
      }
    }
  });
});
