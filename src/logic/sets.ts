// Builds the seven boards for each Daily Delve (and Practice runs).
//
// How the daily schedule works:
// - Slots follow the difficulty ramp: easy, easy, medium, medium, medium,
//   hard, hard (config DIFFICULTY_BY_DIG).
// - All boards sit in a queue made of seeded shuffles of the whole bank
//   ("cycles"). Each slot takes the first queued board of its difficulty that
//   keeps the day varied:
//     · at most 2 boards from any one category, and at least 5 categories
//     · at most 3 "fan" boards and 2 "set" boards
//     · nothing used in the last 10 days
// - Boards that get skipped stay at the front, so they're first in line
//   tomorrow. When the queue runs low the next cycle is appended (minus
//   anything still waiting), so every board comes round once per cycle.
// - The schedule is simulated day by day from launch, so it's the same for
//   everyone and fully determined by the bank. Adding boards reshapes future
//   days only — a delve already saved keeps its own board list.
// - Hand-picked overrides for special dates live in data/schedule.json.

import { DIFFICULTY_BY_DIG, LAUNCH_DATE } from '../config';
import { BOARDS, type Board, type Difficulty } from '../data/boards';
import schedule from '../data/schedule.json';
import { daysBetween } from './daily';
import { hashString, mulberry32, shuffled } from './rng';

export interface SetRules {
  /** Difficulty of each slot, in play order. */
  slots: readonly Difficulty[];
  maxPerCategory: number;
  minCategories: number;
  maxFan: number;
  maxSet: number;
  cooldownDays: number;
}

export const DAILY_RULES: SetRules = { slots: DIFFICULTY_BY_DIG, maxPerCategory: 2, minCategories: 5, maxFan: 3, maxSet: 2, cooldownDays: 10 };

export type BoardMeta = Pick<Board, 'id' | 'category' | 'bucket' | 'kind' | 'difficulty'>;

let metaCache: Map<string, BoardMeta> | null = null;
export function allMeta(): Map<string, BoardMeta> {
  if (!metaCache) metaCache = new Map(BOARDS.map((b) => [b.id, { id: b.id, category: b.category, bucket: b.bucket, kind: b.kind, difficulty: b.difficulty }]));
  return metaCache;
}

/** Difficulties to fall back on when a slot's own runs dry. */
const NEIGHBOURS: Record<Difficulty, Difficulty[]> = { easy: ['medium', 'hard'], medium: ['easy', 'hard'], hard: ['medium', 'easy'] };

interface PickState {
  picked: (string | null)[];
  categories: Map<string, number>;
  doubles: number;
  fan: number;
  set: number;
}

/** Strictness levels, tried in order until a slot fills (small banks only
 *  ever need the later ones): 0 all rules, 1 ignore cooldown, 2 ignore kind
 *  caps, 3 ignore category caps, 4 borrow a neighbouring difficulty. */
type Level = 0 | 1 | 2 | 3 | 4;

function accepts(m: BoardMeta | undefined, want: Difficulty, s: PickState, r: SetRules, level: Level, coolOk: boolean): boolean {
  if (!m || s.picked.includes(m.id)) return false;
  if (level < 4 ? m.difficulty !== want : !NEIGHBOURS[want].includes(m.difficulty) && m.difficulty !== want) return false;
  if (level < 1 && !coolOk) return false;
  if (level < 2) {
    if (m.kind === 'fan' && s.fan >= r.maxFan) return false;
    if (m.kind === 'set' && s.set >= r.maxSet) return false;
  }
  if (level < 3) {
    const n = s.categories.get(m.category) ?? 0;
    if (n >= r.maxPerCategory) return false;
    if (n >= 1 && s.doubles >= r.slots.length - r.minCategories) return false;
  }
  return true;
}

function take(m: BoardMeta, slot: number, s: PickState): void {
  const n = s.categories.get(m.category) ?? 0;
  if (n >= 1) s.doubles++;
  s.categories.set(m.category, n + 1);
  if (m.kind === 'fan') s.fan++;
  if (m.kind === 'set') s.set++;
  s.picked[slot] = m.id;
}

/** Pick a varied set from an ordered candidate list, one board per slot. */
export function pickSet(candidates: readonly string[], rules: SetRules, meta = allMeta(), cooledDown: (id: string) => boolean = () => true): string[] {
  const s: PickState = { picked: rules.slots.map(() => null), categories: new Map(), doubles: 0, fan: 0, set: 0 };
  // Slots fill in play order, each walking the candidates from the front.
  for (let slot = 0; slot < rules.slots.length; slot++) {
    const want = rules.slots[slot];
    for (const level of [0, 1, 2, 3, 4] as Level[]) {
      const id = candidates.find((c) => accepts(meta.get(c), want, s, rules, level, cooledDown(c)));
      if (id) {
        take(meta.get(id)!, slot, s);
        break;
      }
    }
  }
  return s.picked.filter((id): id is string => !!id);
}

class DailyScheduler {
  private days: string[][] = [];
  private queue: string[] = [];
  private lastUsed = new Map<string, number>();
  private cycle = 0;
  private overrides: Map<number, string[]>;

  constructor(private ids: readonly string[], private rules: SetRules, overrides: Record<string, string[]>) {
    this.overrides = new Map(Object.entries(overrides).map(([key, list]) => [daysBetween(LAUNCH_DATE, key), list]));
  }

  private refill(): void {
    const inQueue = new Set(this.queue);
    const fresh = shuffled(this.ids, mulberry32(hashString(`bedrock-top6-cycle-${this.cycle++}`)));
    for (const id of fresh) if (!inQueue.has(id)) this.queue.push(id);
  }

  private mark(day: number, picked: string[]): void {
    for (const id of picked) this.lastUsed.set(id, day);
    const used = new Set(picked);
    this.queue = this.queue.filter((id) => !used.has(id));
  }

  private build(day: number): string[] {
    const meta = allMeta();
    const size = this.rules.slots.length;
    const forced = this.overrides.get(day)?.filter((id) => meta.has(id));
    if (forced && forced.length >= size) {
      const picked = forced.slice(0, size);
      this.mark(day, picked);
      return picked;
    }
    while (this.queue.length < this.ids.length / 2 && this.cycle < 10000) this.refill();
    const cooled = (id: string) => {
      const last = this.lastUsed.get(id);
      return last === undefined || day - last >= this.rules.cooldownDays;
    };
    // The queue comes first; behind it, everything else from least to most
    // recently used, so a thin day can still meet the rules before any rule
    // is relaxed.
    const inQueue = new Set(this.queue);
    const rest = this.ids
      .filter((id) => !inQueue.has(id))
      .sort((a, b) => (this.lastUsed.get(a) ?? -1e9) - (this.lastUsed.get(b) ?? -1e9));
    const picked = pickSet([...this.queue, ...rest], this.rules, meta, cooled);
    this.mark(day, picked);
    return picked;
  }

  day(n: number): string[] {
    while (this.days.length <= n) this.days.push(this.build(this.days.length));
    return this.days[n];
  }
}

let scheduler: DailyScheduler | null = null;
let schedulerKey = '';

function getScheduler(): DailyScheduler {
  const ids = [...allMeta().keys()];
  const key = ids.join('|');
  if (!scheduler || key !== schedulerKey) {
    scheduler = new DailyScheduler(ids, DAILY_RULES, schedule as Record<string, string[]>);
    schedulerKey = key;
  }
  return scheduler;
}

/** The seven board ids for a given local date key (YYYY-MM-DD). */
export function dailySet(key: string): string[] {
  const day = daysBetween(LAUNCH_DATE, key);
  if (day < 0) return practiceSet(hashString(`before-launch-${key}`));
  return [...getScheduler().day(day)];
}

/** A varied random set for Practice runs. Boards in `seen` go to the back of
 *  the line, so regulars keep meeting new ones until the bank runs out. */
export function practiceSet(seed = Date.now(), seen: ReadonlySet<string> = new Set()): string[] {
  const ids = shuffled([...allMeta().keys()], mulberry32(seed >>> 0));
  const fresh = ids.filter((id) => !seen.has(id));
  const old = ids.filter((id) => seen.has(id));
  return pickSet([...fresh, ...old], DAILY_RULES);
}
