// A single run: Daily Delve, Practice Shaft, Daily Tunnels or Practice
// Tunnels. Tracks which boards, every guess, running depth, tunnel choices
// and persistence.
//
// Depth rules: on each board the k-th find digs 100·2^(k-1) m (100, 200,
// 400 … 3,200). The first miss (or the fuse running out) closes the board and
// the next board starts again at 100 m. Each closed board with at least one
// find awards one gem; its tier is the number of finds.

import { QUESTIONS_PER_DELVE, digDepth, questionDepth } from '../config';
import { GEMS, gemFor, type GemDef } from '../data/gems';
import { boardById, type Board, type CategoryId } from '../data/boards';
import { dateKey, delveNumber } from '../logic/daily';
import { variantForDepth } from '../logic/scoring';
import { dailySet, practiceSet } from '../logic/sets';
import {
  addGemToCodex, addSeen, loadDaily, loadSeen, recordDailyFinished, recordDeepest, saveDaily,
  type DelveKind, type DelveRecord, type EndReason, type RoundRecord, type Stats,
} from '../logic/storage';
import { FORK_AFTER, SHAFT_SIZES, TUNNEL_DIGS, firstCategory, forkOptions, shaftBoards, shaftStart, type Side } from '../logic/tunnels';

export type { DelveKind, Side };

export interface Session {
  rec: DelveRecord;
  boards: Board[];
}

/** What one guess did. */
export interface GuessOutcome {
  /** 1..6 when a slot opened. */
  rank: number | null;
  /** Metres this guess dug. */
  gain: number;
  depthBefore: number;
  depthAfter: number;
  /** Set when this guess closed the board. */
  closed: BoardOutcome | null;
}

/** What a closed board earned. */
export interface BoardOutcome {
  round: RoundRecord;
  gem: GemDef | null;
  isNewGem: boolean;
  /** Depth when the board opened, and now. */
  depthBefore: number;
  depthAfter: number;
}

export const kindOf = (s: Session): DelveKind => s.rec.kind;
export const isTunnels = (s: Session) => kindOf(s) === 'tunnels';

function hydrate(rec: DelveRecord): Session {
  const boards = rec.boardIds.map((id) => boardById(id)).filter((b): b is Board => !!b);
  return { rec, boards };
}

function newTunnelRecord(mode: 'daily' | 'practice', key: string, seed: string): DelveRecord {
  const category = firstCategory(seed);
  const soft = mode === 'daily' ? new Set(dailySet(key)) : new Set<string>();
  return {
    mode, kind: 'tunnels', key, number: mode === 'daily' ? delveNumber(key) : 0, seed, path: [], shafts: [category],
    boardIds: shaftBoards(seed, [], category, 0, SHAFT_SIZES[0], new Set(), soft),
    rounds: [], current: null, finished: false,
  };
}

/** Today's run of the given kind: resumes saved progress. A board that was on
 *  the billboard when the page closed is closed with whatever was found. */
export function openDailySession(now = new Date(), kind: DelveKind = 'shaft'): Session {
  const key = dateKey(now);
  let rec = loadDaily(key, kind);
  if (!rec) {
    rec = kind === 'tunnels'
      ? newTunnelRecord('daily', key, `tunnels-${key}`)
      : { mode: 'daily', kind: 'shaft', key, number: delveNumber(key), boardIds: dailySet(key), rounds: [], current: null, finished: false };
    saveDaily(rec);
  }
  const s = hydrate(rec);
  if (!rec.finished && rec.current && rec.rounds.length < s.boards.length) closeBoard(s, 'reload');
  return s;
}

export function peekDaily(now = new Date(), kind: DelveKind = 'shaft'): DelveRecord | null {
  return loadDaily(dateKey(now), kind);
}

export function openPracticeSession(kind: DelveKind = 'shaft', seed = Date.now()): Session {
  const key = dateKey();
  if (kind === 'tunnels') return hydrate(newTunnelRecord('practice', key, `tunnels-practice-${seed}`));
  return hydrate({ mode: 'practice', kind: 'shaft', key, number: 0, boardIds: practiceSet(seed, new Set(loadSeen())), rounds: [], current: null, finished: false });
}

function persist(s: Session): void {
  if (s.rec.mode === 'daily') saveDaily(s.rec);
}

export const totalQuestions = (s: Session) => (isTunnels(s) ? TUNNEL_DIGS : Math.min(QUESTIONS_PER_DELVE, s.boards.length));
export const currentIndex = (s: Session) => s.rec.rounds.length;
export const currentBoard = (s: Session): Board | undefined => s.boards[currentIndex(s)];
export const isComplete = (s: Session) => s.rec.rounds.length >= totalQuestions(s);
export const foundOnBoard = (s: Session): number[] => s.rec.current?.found ?? [];
export const boardOpen = (s: Session) => !!s.rec.current;

/** Metres from finished boards plus the finds so far on the open one. */
export const sessionDepth = (s: Session) => s.rec.rounds.reduce((d, r) => d + r.depthGain, 0) + questionDepth(foundOnBoard(s).length);
/** Score is simply metres dug. */
export const sessionScore = sessionDepth;
export const sessionGems = (s: Session) => s.rec.rounds.filter((r) => r.gemId).length;
/** Metres the next find on the open board would dig. */
export const nextDig = (s: Session) => digDepth(foundOnBoard(s).length + 1);

// ------------------------------------------------------------ tunnels
/** True when the player must pick a tunnel before the next dig. */
export function needsFork(s: Session): boolean {
  if (!isTunnels(s) || isComplete(s) || boardOpen(s)) return false;
  const done = s.rec.rounds.length;
  const forksPassed = s.rec.path?.length ?? 0;
  return FORK_AFTER.indexOf(done) === forksPassed;
}

/** Category of the shaft the miner is in (or just left, at a fork). */
export function currentCategory(s: Session): CategoryId | null {
  const shafts = s.rec.shafts as CategoryId[] | undefined;
  return shafts?.length ? shafts[shafts.length - 1] : null;
}

/** [left, right] categories at the current fork. */
export function forkChoices(s: Session): [CategoryId, CategoryId] {
  return forkOptions(s.rec.seed ?? '', s.rec.path ?? [], s.rec.shafts ?? []);
}

/** Take the left or right tunnel: adds the next shaft and its boards. */
export function chooseTunnel(s: Session, side: Side): CategoryId {
  const [left, right] = forkChoices(s);
  const category = side === 'L' ? left : right;
  const path = [...(s.rec.path ?? []), side];
  const shaftIndex = path.length;
  const used = new Set(s.rec.boardIds);
  const soft = s.rec.mode === 'daily' ? new Set(dailySet(s.rec.key)) : new Set<string>();
  const next = shaftBoards(s.rec.seed ?? '', path, category, shaftStart(shaftIndex), SHAFT_SIZES[shaftIndex] ?? 1, used, soft);
  s.rec.path = path;
  s.rec.shafts = [...(s.rec.shafts ?? []), category];
  s.rec.boardIds = [...s.rec.boardIds, ...next];
  s.boards = hydrate(s.rec).boards;
  persist(s);
  return category;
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

// ------------------------------------------------------------ boards
/** Hang the next board. Saved at once, so reloading can't re-roll it. */
export function openBoard(s: Session): Board | undefined {
  if (!s.rec.current) {
    s.rec.current = { found: [], guesses: [] };
    persist(s);
    if (s.rec.mode === 'practice') {
      const b = currentBoard(s);
      if (b) addSeen([b.id]);
    }
  }
  return currentBoard(s);
}

/** Record a locked-in guess: `rank` is the slot it opened (1..6), or null for
 *  the miss, which closes the board. A full board closes itself. */
export function submitGuess(s: Session, rank: number | null, input: string): GuessOutcome {
  const cur = s.rec.current ?? (s.rec.current = { found: [], guesses: [] });
  const depthBefore = sessionDepth(s);
  if (rank !== null && cur.found.includes(rank)) return { rank: null, gain: 0, depthBefore, depthAfter: depthBefore, closed: null };
  cur.guesses.push({ input, rank });
  if (rank === null) {
    const closed = closeBoard(s, 'miss');
    return { rank: null, gain: 0, depthBefore, depthAfter: depthBefore, closed };
  }
  cur.found.push(rank);
  const gain = digDepth(cur.found.length);
  const depthAfter = depthBefore + gain;
  const closed = cur.found.length >= 6 ? closeBoard(s, 'clear') : null;
  if (!closed) persist(s);
  return { rank, gain, depthBefore, depthAfter, closed };
}

/** The fuse burned out: that's the miss. */
export function timeoutBoard(s: Session, input = ''): BoardOutcome {
  s.rec.current?.guesses.push({ input, rank: null });
  return closeBoard(s, 'timeout');
}

function closeBoard(s: Session, endedBy: EndReason): BoardOutcome {
  const board = currentBoard(s);
  const cur = s.rec.current ?? { found: [], guesses: [] };
  const count = cur.found.length;
  const depthGain = questionDepth(count);
  const depthAfter = s.rec.rounds.reduce((d, r) => d + r.depthGain, 0) + depthGain;
  const depthBefore = depthAfter - depthGain;
  let gem: GemDef | null = null;
  let isNewGem = false;
  if (count > 0) {
    gem = gemFor(count, variantForDepth(depthAfter));
    isNewGem = addGemToCodex(gem.id, s.rec.key);
  }
  recordDeepest(depthAfter);
  const round: RoundRecord = { boardId: board?.id ?? '', guesses: cur.guesses, found: cur.found, count, depthGain, gemId: gem?.id ?? null, endedBy };
  s.rec.rounds.push(round);
  s.rec.current = null;
  if (isComplete(s)) s.rec.finished = true;
  persist(s);
  return { round, gem, isNewGem, depthBefore, depthAfter };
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
export const boardOfRound = (r: RoundRecord): Board | undefined => boardById(r.boardId);
