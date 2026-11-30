// Local persistence. Every access is wrapped: private windows and blocked
// storage simply fall back to in-memory defaults.

import { previousKey } from './daily';

const PREFIX = 'bedrock:v1:';
const memory = new Map<string, string>();

function readRaw(key: string): string | null {
  try {
    const v = localStorage.getItem(PREFIX + key);
    if (v !== null) return v;
  } catch {
    /* storage unavailable */
  }
  return memory.get(key) ?? null;
}

function writeRaw(key: string, value: string): void {
  memory.set(key, value);
  try {
    localStorage.setItem(PREFIX + key, value);
  } catch {
    /* storage unavailable */
  }
}

function read<T>(key: string, fallback: T): T {
  const raw = readRaw(key);
  if (!raw) return fallback;
  try {
    return { ...fallback, ...JSON.parse(raw) } as T;
  } catch {
    return fallback;
  }
}

function write(key: string, value: unknown): void {
  writeRaw(key, JSON.stringify(value));
}

// ---------------------------------------------------------------- settings
export interface Settings {
  muted: boolean;
  crt: boolean;
  seenHelp: boolean;
}

const DEFAULT_SETTINGS: Settings = { muted: false, crt: false, seenHelp: false };

export const loadSettings = (): Settings => read('settings', DEFAULT_SETTINGS);
export const saveSettings = (s: Settings): void => write('settings', s);

// ---------------------------------------------------------------- outfit
/** The miner's and minecart's look: one option id per slot (see
 *  data/cosmetics.ts), plus the earned options already shown as "new". */
export interface Outfit {
  hat: string;
  pick: string;
  paint: string;
  trim: string;
  wheels: string;
  cargo: string;
  seen: string[];
}

export const DEFAULT_OUTFIT: Outfit = { hat: 'hardhat', pick: 'iron', paint: 'iron', trim: 'iron', wheels: 'spoked', cargo: 'empty', seen: [] };

export function loadOutfit(): Outfit {
  const o = read('outfit', { ...DEFAULT_OUTFIT, seen: [] as string[] });
  if (!Array.isArray(o.seen)) o.seen = [];
  return o;
}

export const saveOutfit = (o: Outfit): void => write('outfit', o);

/** Deepest single run ever, practice included (stats only track dailies). */
export function loadDeepest(): number {
  const n = Number(readRaw('deepest'));
  return Number.isFinite(n) && n > 0 ? n : 0;
}

export function recordDeepest(m: number): void {
  if (m > loadDeepest()) writeRaw('deepest', String(m));
}

// ---------------------------------------------------------------- delves
/** One guess on a board. rank = 1..6 when it pried a slot open, null for the miss. */
export interface GuessRecord {
  input: string;
  rank: number | null;
}

export type EndReason = 'miss' | 'timeout' | 'clear' | 'reload';

/** One finished board. */
export interface RoundRecord {
  boardId: string;
  guesses: GuessRecord[];
  /** Ranks found, in the order they were found. */
  found: number[];
  /** Number of finds (0..6); also the gem tier. */
  count: number;
  depthGain: number;
  gemId: string | null;
  endedBy: EndReason;
}

/** The board currently on the billboard, saved after every guess. */
export interface CurrentBoard {
  found: number[];
  guesses: GuessRecord[];
}

export type DelveKind = 'shaft' | 'tunnels';

export interface DelveRecord {
  mode: 'daily' | 'practice';
  kind: DelveKind;
  /** Tunnels: run seed, path taken (L/R per fork) and category of each shaft. */
  seed?: string;
  path?: ('L' | 'R')[];
  shafts?: string[];
  key: string;
  number: number;
  boardIds: string[];
  rounds: RoundRecord[];
  /** The board in progress (index = rounds.length), or null between boards. */
  current: CurrentBoard | null;
  finished: boolean;
}

const dailySlot = (kind: DelveKind = 'shaft') => (kind === 'tunnels' ? 'tunnels-daily-v2' : 'daily-v2');
const statsSlot = (kind: DelveKind = 'shaft') => (kind === 'tunnels' ? 'stats-tunnels-v2' : 'stats-v2');

export function loadDaily(key: string, kind: DelveKind = 'shaft'): DelveRecord | null {
  const raw = readRaw(dailySlot(kind));
  if (!raw) return null;
  try {
    const rec = JSON.parse(raw) as DelveRecord;
    return rec.key === key && Array.isArray(rec.boardIds) ? rec : null;
  } catch {
    return null;
  }
}

export const saveDaily = (rec: DelveRecord): void => write(dailySlot(rec.kind), rec);

// ---------------------------------------------------------------- seen boards
/** Boards this player has already met, so Practice can prefer fresh ones. */
export function loadSeen(): string[] {
  const raw = readRaw('seen');
  if (!raw) return [];
  try {
    const v = JSON.parse(raw);
    return Array.isArray(v) ? v.filter((x): x is string => typeof x === 'string') : [];
  } catch {
    return [];
  }
}

export function addSeen(ids: readonly string[], cap = 2000): void {
  const seen = loadSeen();
  const set = new Set(seen);
  for (const id of ids) if (!set.has(id)) seen.push(id);
  write('seen', seen.slice(-cap));
}

// ---------------------------------------------------------------- stats
export interface HistoryEntry {
  key: string;
  number: number;
  score: number;
  depth: number;
  tiers: number[];
}

export interface Stats {
  played: number;
  streak: number;
  maxStreak: number;
  lastDaily: string | null;
  bestDepth: number;
  bestScore: number;
  totalScore: number;
  /** index n = boards finished with n finds (0..6) */
  tierCounts: number[];
  history: HistoryEntry[];
}

const DEFAULT_STATS: Stats = {
  played: 0, streak: 0, maxStreak: 0, lastDaily: null, bestDepth: 0, bestScore: 0, totalScore: 0,
  tierCounts: [0, 0, 0, 0, 0, 0, 0], history: [],
};

export function loadStats(kind: DelveKind = 'shaft'): Stats {
  const s = read(statsSlot(kind), { ...DEFAULT_STATS, tierCounts: [0, 0, 0, 0, 0, 0, 0], history: [] });
  if (!Array.isArray(s.tierCounts) || s.tierCounts.length !== 7) s.tierCounts = [0, 0, 0, 0, 0, 0, 0];
  if (!Array.isArray(s.history)) s.history = [];
  return s;
}

/** Streak still alive if last daily was today or yesterday. */
export function currentStreak(s: Stats, todayKey: string): number {
  if (!s.lastDaily) return 0;
  if (s.lastDaily === todayKey || s.lastDaily === previousKey(todayKey)) return s.streak;
  return 0;
}

export function recordDailyFinished(rec: DelveRecord, score: number, depth: number): Stats {
  const s = loadStats(rec.kind);
  if (s.lastDaily === rec.key) return s; // already counted
  s.played += 1;
  s.streak = s.lastDaily === previousKey(rec.key) ? s.streak + 1 : 1;
  s.maxStreak = Math.max(s.maxStreak, s.streak);
  s.lastDaily = rec.key;
  s.bestDepth = Math.max(s.bestDepth, depth);
  s.bestScore = Math.max(s.bestScore, score);
  s.totalScore += score;
  for (const r of rec.rounds) s.tierCounts[r.count] = (s.tierCounts[r.count] ?? 0) + 1;
  s.history = [{ key: rec.key, number: rec.number, score, depth, tiers: rec.rounds.map((r) => r.count) }, ...s.history].slice(0, 60);
  write(statsSlot(rec.kind), s);
  return s;
}

// ---------------------------------------------------------------- codex
export type Codex = Record<string, { count: number; first: string }>;

export function loadCodex(): Codex {
  const raw = readRaw('codex');
  if (!raw) return {};
  try {
    return JSON.parse(raw) as Codex;
  } catch {
    return {};
  }
}

/** Returns true if this is the first time the gem was found. */
export function addGemToCodex(gemId: string, dateKey: string): boolean {
  const c = loadCodex();
  const isNew = !c[gemId];
  c[gemId] = { count: (c[gemId]?.count ?? 0) + 1, first: c[gemId]?.first ?? dateKey };
  write('codex', c);
  return isNew;
}
