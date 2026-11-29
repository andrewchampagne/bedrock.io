// Tunnels mode planning. A run is 7 digs spread over 4 shafts (2·2·2·1).
// After digs 2, 4 and 6 the player picks a left or right minecart; each
// tunnel leads to a shaft with its own theme.
//
// Everything is seeded by the run seed plus the path taken so far, so in a
// Daily Tunnels run everyone who goes the same way sees the same forks and
// the same prompts.

import { allMeta, promptsByTheme } from '../data/meta';
import { THEMES, type ThemeId } from '../data/themes';
import { hashString, mulberry32, shuffled } from './rng';

export type Side = 'L' | 'R';

/** Digs per shaft; forks sit between shafts. */
export const SHAFT_SIZES = [2, 2, 2, 1] as const;
export const TUNNEL_DIGS = SHAFT_SIZES.reduce((a, b) => a + b, 0);

/** Dig counts after which a fork appears (2, 4, 6). */
export const FORK_AFTER: readonly number[] = SHAFT_SIZES.slice(0, -1).map((_, i) => SHAFT_SIZES.slice(0, i + 1).reduce((a, b) => a + b, 0));

const rng = (...parts: string[]) => mulberry32(hashString(parts.join('|')));

export function firstTheme(seed: string): ThemeId {
  const ids = THEMES.map((t) => t.id);
  return ids[Math.floor(rng(seed, 'first')() * ids.length)];
}

/** The two tunnel themes offered at the fork reached after `path`.
 *  Prefers themes not yet visited this run; never offers the current one. */
export function forkOptions(seed: string, path: readonly Side[], visited: readonly ThemeId[]): [ThemeId, ThemeId] {
  const current = visited[visited.length - 1];
  const all = THEMES.map((t) => t.id).filter((id) => id !== current);
  const fresh = all.filter((id) => !visited.includes(id));
  const pool = fresh.length >= 2 ? fresh : all;
  const order = shuffled(pool, rng(seed, 'fork', path.join('')));
  return [order[0], order[1]];
}

/** Prompt ids for a shaft. Avoids `exclude` (earlier digs, and for daily
 *  runs the day's Delve prompts) when the theme has enough left. Opens with
 *  a roomier prompt when it can, saving narrow ones for later. */
export function shaftPrompts(seed: string, path: readonly Side[], theme: ThemeId, size: number, exclude: ReadonlySet<string>, softExclude: ReadonlySet<string> = new Set()): string[] {
  const meta = allMeta();
  const inTheme = promptsByTheme(theme).filter((id) => !exclude.has(id));
  const preferred = inTheme.filter((id) => !softExclude.has(id));
  const base = preferred.length >= size ? preferred : inTheme;
  const order = shuffled(base, rng(seed, 'shaft', path.join(''), theme));
  order.sort((a, b) => rank(meta.get(a)?.breadth) - rank(meta.get(b)?.breadth));
  const picked = order.slice(0, size);
  if (picked.length < size) {
    // tiny bank: borrow from anywhere so the run can always continue
    const extra = shuffled([...meta.keys()].filter((id) => !exclude.has(id) && !picked.includes(id)), rng(seed, 'borrow', path.join('')));
    picked.push(...extra.slice(0, size - picked.length));
  }
  return picked;
}

function rank(b: string | undefined): number {
  return b === 'narrow' ? 1 : 0;
}

/** Arrow per fork for share text. */
export const sideArrow = (s: Side) => (s === 'L' ? '⬅️' : '➡️');
