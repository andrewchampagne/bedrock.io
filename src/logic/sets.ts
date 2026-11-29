// Builds the seven prompts for each Daily Delve (and Practice runs).
//
// How the daily schedule works:
// - All prompts sit in a queue made of seeded shuffles of the whole bank
//   ("cycles"). Each day walks the queue from the front and takes the first
//   prompts that keep the set varied:
//     · at most 2 prompts from any one theme, and at least 5 themes overall
//     · at least 2 "wide" prompts (lots of valid answers) and at most 2
//       "narrow" ones (short finite lists)
//     · nothing used in the last 10 days
// - Prompts that get skipped stay at the front, so they're first in line
//   tomorrow. When the queue runs low the next cycle is appended (minus
//   anything still waiting), so every prompt comes round once per cycle.
// - The schedule is simulated day by day from launch, so it's the same for
//   everyone and fully determined by the bank. Adding prompts reshapes future
//   days only — a delve already saved keeps its own prompt list.
// - Hand-picked overrides for special dates live in data/schedule.json.

import { LAUNCH_DATE, QUESTIONS_PER_DELVE } from '../config';
import { allMeta, type PromptMeta } from '../data/meta';
import schedule from '../data/schedule.json';
import { daysBetween } from './daily';
import { hashString, mulberry32, shuffled } from './rng';

export interface SetRules {
  size: number;
  maxPerTheme: number;
  minThemes: number;
  minWide: number;
  maxNarrow: number;
  cooldownDays: number;
}

export const DAILY_RULES: SetRules = { size: QUESTIONS_PER_DELVE, maxPerTheme: 2, minThemes: 5, minWide: 2, maxNarrow: 2, cooldownDays: 10 };

interface PickState {
  picked: string[];
  themes: Map<string, number>;
  doubles: number;
  wide: number;
  narrow: number;
}

/** Strictness levels, tried in order until the set fills (small banks only
 *  ever need the later ones). */
type Level = 0 | 1 | 2 | 3;

function accepts(m: PromptMeta | undefined, s: PickState, r: SetRules, level: Level, coolOk: boolean): boolean {
  if (!m || s.picked.includes(m.id)) return false;
  if (level < 1 && !coolOk) return false;
  if (level < 3) {
    const tc = s.themes.get(m.theme) ?? 0;
    if (tc >= r.maxPerTheme) return false;
    if (tc >= 1 && s.doubles >= r.size - r.minThemes) return false;
  }
  if (level < 2) {
    if (m.breadth === 'narrow' && s.narrow >= r.maxNarrow) return false;
    const slotsAfter = r.size - s.picked.length - 1;
    if (m.breadth !== 'wide' && s.wide + slotsAfter < r.minWide) return false;
  }
  return true;
}

function take(m: PromptMeta, s: PickState): void {
  const tc = s.themes.get(m.theme) ?? 0;
  if (tc >= 1) s.doubles++;
  s.themes.set(m.theme, tc + 1);
  if (m.breadth === 'wide') s.wide++;
  if (m.breadth === 'narrow') s.narrow++;
  s.picked.push(m.id);
}

/** Pick a varied set from an ordered candidate list. */
export function pickSet(candidates: readonly string[], rules: SetRules, meta = allMeta(), cooledDown: (id: string) => boolean = () => true): string[] {
  const s: PickState = { picked: [], themes: new Map(), doubles: 0, wide: 0, narrow: 0 };
  for (const level of [0, 1, 2, 3] as Level[]) {
    for (const id of candidates) {
      if (s.picked.length >= rules.size) break;
      const m = meta.get(id);
      if (accepts(m, s, rules, level, cooledDown(id))) take(m!, s);
    }
    if (s.picked.length >= rules.size) break;
  }
  return orderForPlay(s.picked, meta);
}

/** Open with a wide prompt (an easy warm-up), keep narrow ones away from the
 *  very start, otherwise keep the chosen order. */
function orderForPlay(ids: string[], meta: Map<string, PromptMeta>): string[] {
  const wide = ids.findIndex((id) => meta.get(id)?.breadth === 'wide');
  if (wide > 0) {
    const [w] = ids.splice(wide, 1);
    ids.unshift(w);
  }
  if (ids.length > 2 && meta.get(ids[1])?.breadth === 'narrow') {
    const swap = ids.findIndex((id, i) => i > 1 && meta.get(id)?.breadth !== 'narrow');
    if (swap > 0) [ids[1], ids[swap]] = [ids[swap], ids[1]];
  }
  return ids;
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
    const fresh = shuffled(this.ids, mulberry32(hashString(`bedrock-daily-cycle-${this.cycle++}`)));
    for (const id of fresh) if (!inQueue.has(id)) this.queue.push(id);
  }

  private mark(day: number, picked: string[]): void {
    for (const id of picked) this.lastUsed.set(id, day);
    const used = new Set(picked);
    this.queue = this.queue.filter((id) => !used.has(id));
  }

  private build(day: number): string[] {
    const meta = allMeta();
    const forced = this.overrides.get(day)?.filter((id) => meta.has(id));
    if (forced && forced.length >= this.rules.size) {
      const picked = forced.slice(0, this.rules.size);
      this.mark(day, picked);
      return picked;
    }
    while (this.queue.length < this.rules.size * 3 && this.cycle < 10000) this.refill();
    const cooled = (id: string) => {
      const last = this.lastUsed.get(id);
      return last === undefined || day - last >= this.rules.cooldownDays;
    };
    // The queue comes first; behind it, everything else from least to most
    // recently used, so a thin day (say, every wide prompt already taken
    // this cycle) can still meet the rules before any rule is relaxed.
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

/** The seven prompt ids for a given local date key (YYYY-MM-DD). */
export function dailySet(key: string): string[] {
  const day = daysBetween(LAUNCH_DATE, key);
  if (day < 0) return practiceSet(hashString(`before-launch-${key}`));
  return [...getScheduler().day(day)];
}

/** A varied random set for Practice runs. */
export function practiceSet(seed = Date.now()): string[] {
  const ids = [...allMeta().keys()];
  return pickSet(shuffled(ids, mulberry32(seed >>> 0)), DAILY_RULES);
}
