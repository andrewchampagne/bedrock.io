// A single run: Daily Delve, Practice Shaft, Daily Tunnels or Practice
// Tunnels. Tracks which prompts, what's been answered, running depth/score,
// tunnel choices, and persistence.

import { QUESTIONS_PER_DELVE } from '../config';
import { GEMS, gemFor, type GemDef } from '../data/gems';
import { promptById } from '../data/prompts';
import type { ThemeId } from '../data/themes';
import { dateKey, delveNumber } from '../logic/daily';
import type { AnswerEntry, PromptDef } from '../logic/match';
import { scoreRound, variantForDepth } from '../logic/scoring';
import { dailySet, practiceSet } from '../logic/sets';
import {
  addGemToCodex, loadDaily, recordDailyFinished, saveDaily,
  type DelveKind, type DelveRecord, type RoundRecord, type Stats,
} from '../logic/storage';
import { FORK_AFTER, SHAFT_SIZES, TUNNEL_DIGS, firstTheme, forkOptions, shaftPrompts, type Side } from '../logic/tunnels';

export type { DelveKind, Side };

export interface Session {
  rec: DelveRecord;
  prompts: PromptDef[];
}

export interface AnswerOutcome {
  round: RoundRecord;
  gem: GemDef | null;
  isNewGem: boolean;
  depthBefore: number;
  depthAfter: number;
}

export const kindOf = (s: Session): DelveKind => s.rec.kind ?? 'shaft';
export const isTunnels = (s: Session) => kindOf(s) === 'tunnels';

function hydrate(rec: DelveRecord): Session {
  const prompts = rec.promptIds.map((id) => promptById(id)).filter((p): p is PromptDef => !!p);
  return { rec, prompts };
}

function newTunnelRecord(mode: 'daily' | 'practice', key: string, seed: string): DelveRecord {
  const theme = firstTheme(seed);
  const soft = mode === 'daily' ? new Set(dailySet(key)) : new Set<string>();
  return {
    mode, kind: 'tunnels', key, number: mode === 'daily' ? delveNumber(key) : 0, seed, path: [], shafts: [theme],
    promptIds: shaftPrompts(seed, [], theme, SHAFT_SIZES[0], new Set(), soft),
    rounds: [], active: null, finished: false,
  };
}

/** Today's run of the given kind: resumes saved progress. A question that
 *  was on screen when the page was closed counts as a cave-in. */
export function openDailySession(now = new Date(), kind: DelveKind = 'shaft'): Session {
  const key = dateKey(now);
  let rec = loadDaily(key, kind);
  if (!rec) {
    rec = kind === 'tunnels'
      ? newTunnelRecord('daily', key, `tunnels-${key}`)
      : { mode: 'daily', kind: 'shaft', key, number: delveNumber(key), promptIds: dailySet(key), rounds: [], active: null, finished: false };
    saveDaily(rec);
  }
  const s = hydrate(rec);
  if (!rec.finished && rec.active !== null && rec.active === rec.rounds.length && rec.active < s.prompts.length) {
    rec.rounds.push(caveInRound(s.prompts[rec.active].id));
    rec.active = null;
    if (rec.rounds.length >= totalQuestions(s)) rec.finished = true;
    saveDaily(rec);
  }
  return s;
}

export function peekDaily(now = new Date(), kind: DelveKind = 'shaft'): DelveRecord | null {
  return loadDaily(dateKey(now), kind);
}

export function openPracticeSession(kind: DelveKind = 'shaft', seed = Date.now()): Session {
  const key = dateKey();
  if (kind === 'tunnels') return hydrate(newTunnelRecord('practice', key, `tunnels-practice-${seed}`));
  return hydrate({ mode: 'practice', kind: 'shaft', key, number: 0, promptIds: practiceSet(seed), rounds: [], active: null, finished: false });
}

function persist(s: Session): void {
  if (s.rec.mode === 'daily') saveDaily(s.rec);
}

export const totalQuestions = (s: Session) => (isTunnels(s) ? TUNNEL_DIGS : Math.min(QUESTIONS_PER_DELVE, s.prompts.length));
export const currentIndex = (s: Session) => s.rec.rounds.length;
export const isComplete = (s: Session) => s.rec.rounds.length >= totalQuestions(s);
export const sessionDepth = (s: Session) => s.rec.rounds.reduce((d, r) => d + r.depthGain, 0);
export const sessionScore = (s: Session) => s.rec.rounds.reduce((d, r) => d + r.points + r.bonus, 0);

// ------------------------------------------------------------ tunnels
/** True when the player must pick a tunnel before the next dig. */
export function needsFork(s: Session): boolean {
  if (!isTunnels(s) || isComplete(s)) return false;
  const done = s.rec.rounds.length;
  const forksPassed = s.rec.path?.length ?? 0;
  return FORK_AFTER.indexOf(done) === forksPassed;
}

/** Theme of the shaft the miner is in (or just left, at a fork). */
export function currentTheme(s: Session): ThemeId | null {
  const shafts = s.rec.shafts as ThemeId[] | undefined;
  return shafts?.length ? shafts[shafts.length - 1] : null;
}

/** [left, right] themes at the current fork. */
export function forkChoices(s: Session): [ThemeId, ThemeId] {
  return forkOptions(s.rec.seed ?? '', s.rec.path ?? [], (s.rec.shafts ?? []) as ThemeId[]);
}

/** Take the left or right tunnel: adds the next shaft and its prompts. */
export function chooseTunnel(s: Session, side: Side): ThemeId {
  const [left, right] = forkChoices(s);
  const theme = side === 'L' ? left : right;
  const path = [...(s.rec.path ?? []), side];
  const shaftIndex = path.length;
  const used = new Set(s.rec.promptIds);
  const soft = s.rec.mode === 'daily' ? new Set(dailySet(s.rec.key)) : new Set<string>();
  const next = shaftPrompts(s.rec.seed ?? '', path, theme, SHAFT_SIZES[shaftIndex] ?? 1, used, soft);
  s.rec.path = path;
  s.rec.shafts = [...(s.rec.shafts ?? []), theme];
  s.rec.promptIds = [...s.rec.promptIds, ...next];
  s.prompts = hydrate(s.rec).prompts;
  persist(s);
  return theme;
}

/** Shaft number (0-based) a given dig index belongs to. */
export function shaftOfDig(index: number): number {
  let n = 0;
  for (let i = 0; i < SHAFT_SIZES.length; i++) {
    n += SHAFT_SIZES[i];
    if (index < n) return i;
  }
  return SHAFT_SIZES.length - 1;
}

// ------------------------------------------------------------ answers
export function markActive(s: Session, index: number): void {
  s.rec.active = index;
  persist(s);
}

function caveInRound(promptId: string): RoundRecord {
  const sc = scoreRound(0, 0);
  return { promptId, input: '', answer: null, tier: 0, points: sc.points, bonus: 0, depthGain: sc.depth, gemId: null, secondsLeft: 0 };
}

/** Record the player's locked-in answer (or a cave-in when entry is null). */
export function recordAnswer(s: Session, entry: AnswerEntry | null, input: string, secondsLeft: number): AnswerOutcome {
  const prompt = s.prompts[currentIndex(s)];
  const depthBefore = sessionDepth(s);
  let round: RoundRecord;
  let gem: GemDef | null = null;
  let isNewGem = false;
  if (!entry) {
    round = caveInRound(prompt.id);
  } else {
    const sc = scoreRound(entry.tier, secondsLeft);
    gem = gemFor(entry.tier, variantForDepth(depthBefore));
    isNewGem = addGemToCodex(gem.id, s.rec.key);
    round = {
      promptId: prompt.id, input, answer: entry.display, tier: entry.tier, points: sc.points, bonus: sc.bonus,
      depthGain: sc.depth, gemId: gem.id, secondsLeft: Math.round(secondsLeft * 10) / 10,
    };
  }
  s.rec.rounds.push(round);
  s.rec.active = null;
  if (isComplete(s)) s.rec.finished = true;
  persist(s);
  return { round, gem, isNewGem, depthBefore, depthAfter: depthBefore + round.depthGain };
}

/** Called once when the results screen is shown. Returns updated stats for
 *  dailies (practice runs don't touch stats). */
export function finishSession(s: Session): Stats | null {
  s.rec.finished = true;
  persist(s);
  if (s.rec.mode !== 'daily') return null;
  return recordDailyFinished(s.rec, sessionScore(s), sessionDepth(s));
}

export const gemOfRound = (r: RoundRecord): GemDef | null => (r.gemId ? GEMS.find((g) => g.id === r.gemId) ?? null : null);
