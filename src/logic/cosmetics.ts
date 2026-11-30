// Outfitter rules: which options are unlocked, what the lock hint says, and
// resolving a saved outfit into the palettes the renderer draws with.

import { TIERS, ZONES } from '../config';
import { CARGOS, HATS, PAINTS, PICKS, SLOTS, TRIMS, WHEELS, type CosmeticBase, type Requirement, type SlotDef, type SlotKey } from '../data/cosmetics';
import { GEMS } from '../data/gems';
import { DEFAULT_OUTFIT, loadCodex, loadDeepest, loadStats, type Codex, type Outfit } from './storage';
import type { CartLook, MinerLook } from '../render/miner';

export interface Progress {
  /** Deepest single run, in metres. */
  deepest: number;
  /** Highest gem tier ever found (0 = none). */
  maxTier: number;
  /** Distinct gems in the Codex. */
  distinctGems: number;
}

export function progressFrom(codex: Codex, deepest: number): Progress {
  let maxTier = 0;
  let distinctGems = 0;
  for (const g of GEMS) {
    if (!codex[g.id]) continue;
    distinctGems++;
    maxTier = Math.max(maxTier, g.tier);
  }
  return { deepest, maxTier, distinctGems };
}

export function loadProgress(): Progress {
  const deepest = Math.max(loadDeepest(), loadStats('shaft').bestDepth, loadStats('tunnels').bestDepth);
  return progressFrom(loadCodex(), deepest);
}

export function isUnlocked(req: Requirement, p: Progress): boolean {
  switch (req.kind) {
    case 'free': return true;
    case 'depth': return p.deepest >= req.m;
    case 'tier': return p.maxTier >= req.tier;
    case 'gems': return p.distinctGems >= req.n;
  }
}

const fmtM = (m: number) => m.toLocaleString('en-US');

/** Short lock hint, e.g. "Reach Magma Veins (3,700 m)". */
export function hintFor(req: Requirement): string {
  switch (req.kind) {
    case 'free': return 'Free';
    case 'depth': {
      const zone = ZONES.find((z) => z.top === req.m);
      return zone ? `Reach ${zone.name} (${fmtM(req.m)} m)` : `Dig ${fmtM(req.m)} m in one run`;
    }
    case 'tier': {
      const t = TIERS[req.tier - 1];
      return req.tier >= 6 ? `Find a ${t.name} gem` : `Find a ${t.name} gem or better`;
    }
    case 'gems': return `Find ${req.n} different gems`;
  }
}

/** Key used in Outfit.seen for one option. */
export const unlockKey = (slot: SlotKey, id: string): string => `${slot}:${id}`;

export const slotDef = (key: SlotKey): SlotDef => SLOTS.find((s) => s.key === key)!;

export function optionIn(slot: SlotKey, id: string): CosmeticBase | undefined {
  return slotDef(slot).options.find((o) => o.id === id);
}

/** Replace unknown or locked choices with the slot's default. */
export function sanitizeOutfit(o: Outfit, p: Progress): Outfit {
  const out: Outfit = { ...DEFAULT_OUTFIT, ...o, seen: Array.isArray(o.seen) ? [...o.seen] : [] };
  for (const s of SLOTS) {
    const opt = optionIn(s.key, out[s.key]);
    if (!opt || !isUnlocked(opt.req, p)) out[s.key] = s.options[0].id;
  }
  return out;
}

/** Earned (non-free) options that are unlocked but not yet seen. */
export function newUnlocks(p: Progress, seen: readonly string[]): string[] {
  const set = new Set(seen);
  const out: string[] = [];
  for (const s of SLOTS) {
    for (const opt of s.options) {
      if (opt.req.kind === 'free' || !isUnlocked(opt.req, p)) continue;
      const k = unlockKey(s.key, opt.id);
      if (!set.has(k)) out.push(k);
    }
  }
  return out;
}

const pick = <T extends CosmeticBase>(list: readonly T[], id: string): T => list.find((x) => x.id === id) ?? list[0];

export function minerLookFor(o: Pick<Outfit, 'hat' | 'pick'>): MinerLook {
  return { hat: pick(HATS, o.hat), pick: pick(PICKS, o.pick) };
}

export function cartLookFor(o: Pick<Outfit, 'paint' | 'trim' | 'wheels' | 'cargo'>): CartLook {
  return { paint: pick(PAINTS, o.paint), trim: pick(TRIMS, o.trim), wheels: pick(WHEELS, o.wheels), cargo: pick(CARGOS, o.cargo) };
}
