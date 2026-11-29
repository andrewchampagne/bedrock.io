// Tunnels mode planning. A run is 7 digs spread over 4 shafts (2·2·2·1).
// After digs 2, 4 and 6 the player picks a left or right minecart; each
// tunnel leads to a shaft of one category. Each dig still follows the
// difficulty ramp (easy, easy, medium, medium, medium, hard, hard), so shaft
// 1 is easy, shaft 2 medium, shaft 3 medium then hard, and shaft 4 hard.
//
// Everything is seeded by the run seed plus the path taken so far, so in a
// Daily Tunnels run everyone who goes the same way sees the same forks and
// the same boards.

import { difficultyForDig } from '../config';
import { CATEGORY_IDS, type CategoryId, type Difficulty } from '../data/boards/types';
import { allMeta } from './sets';
import { hashString, mulberry32, shuffled } from './rng';

export type Side = 'L' | 'R';

/** Digs per shaft; forks sit between shafts. */
export const SHAFT_SIZES = [2, 2, 2, 1] as const;
export const TUNNEL_DIGS = SHAFT_SIZES.reduce((a, b) => a + b, 0);

/** Dig counts after which a fork appears (2, 4, 6). */
export const FORK_AFTER: readonly number[] = SHAFT_SIZES.slice(0, -1).map((_, i) => SHAFT_SIZES.slice(0, i + 1).reduce((a, b) => a + b, 0));

/** First dig index of each shaft (0, 2, 4, 6). */
export const shaftStart = (shaft: number): number => SHAFT_SIZES.slice(0, shaft).reduce((a, b) => a + b, 0);

const rng = (...parts: string[]) => mulberry32(hashString(parts.join('|')));

export function firstCategory(seed: string): CategoryId {
  return CATEGORY_IDS[Math.floor(rng(seed, 'first')() * CATEGORY_IDS.length)];
}

/** The two tunnel categories offered at the fork reached after `path`.
 *  Prefers categories not yet visited this run; never offers the current one. */
export function forkOptions(seed: string, path: readonly Side[], visited: readonly string[]): [CategoryId, CategoryId] {
  const current = visited[visited.length - 1];
  const all = CATEGORY_IDS.filter((id) => id !== current);
  const fresh = all.filter((id) => !visited.includes(id));
  const pool = fresh.length >= 2 ? fresh : all;
  const order = shuffled(pool, rng(seed, 'fork', path.join('')));
  return [order[0], order[1]];
}

const FALLBACK: Record<Difficulty, Difficulty[]> = { easy: ['medium', 'hard'], medium: ['easy', 'hard'], hard: ['medium', 'easy'] };

/**
 * Board ids for a shaft of `category` covering digs [firstDig, firstDig+size).
 * Each dig gets a board of its ramp difficulty. Avoids `exclude` (earlier
 * digs), prefers boards outside `softExclude` (the day's Delve boards) and
 * never puts two boards from the same bucket in one shaft when it can help it.
 */
export function shaftBoards(
  seed: string, path: readonly Side[], category: CategoryId, firstDig: number, size: number,
  exclude: ReadonlySet<string>, softExclude: ReadonlySet<string> = new Set(),
): string[] {
  const meta = [...allMeta().values()];
  const order = shuffled(meta, rng(seed, 'shaft', path.join(''), category));
  const picked: string[] = [];
  const buckets = new Set<string>();
  for (let i = 0; i < size; i++) {
    const want = difficultyForDig(firstDig + i);
    const free = (id: string) => !exclude.has(id) && !picked.includes(id);
    const tiers: ((m: (typeof meta)[number]) => boolean)[] = [
      (m) => m.category === category && m.difficulty === want && !softExclude.has(m.id) && !buckets.has(m.bucket),
      (m) => m.category === category && m.difficulty === want && !buckets.has(m.bucket),
      (m) => m.category === category && m.difficulty === want,
      ...FALLBACK[want].map((d) => (m: (typeof meta)[number]) => m.category === category && m.difficulty === d),
      (m) => m.difficulty === want, // tiny bank: borrow from another category
      () => true,
    ];
    for (const ok of tiers) {
      const hit = order.find((m) => free(m.id) && ok(m));
      if (hit) {
        picked.push(hit.id);
        buckets.add(hit.bucket);
        break;
      }
    }
  }
  return picked;
}

/** Arrow per fork for share text. */
export const sideArrow = (s: Side) => (s === 'L' ? '⬅️' : '➡️');
