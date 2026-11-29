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

// ---------------------------------------------------------------- delves
export interface RoundRecord {
  promptId: string;
  input: string;
  /** Display name of the matched answer, null on cave-in. */
  answer: string | null;
  tier: number; // 0 = cave-in
  points: number;
  bonus: number;
  depthGain: number;
  gemId: string | null;
  secondsLeft: number;
}

export type DelveKind = 'shaft' | 'tunnels';

export interface DelveRecord {
  mode: 'daily' | 'practice';
  /** Absent on records saved before Tunnels mode existed (= 'shaft'). */
  kind?: DelveKind;
  /** Tunnels: run seed, path taken (L/R per fork) and theme of each shaft. */
  seed?: string;
  path?: ('L' | 'R')[];
  shafts?: string[];
  key: string;
  number: number;
  promptIds: string[];
  rounds: RoundRecord[];
  /** Index of the question currently on screen (for reload-as-cave-in). */
  active: number | null;
  finished: boolean;
}

const dailySlot = (kind: DelveKind = 'shaft') => (kind === 'tunnels' ? 'tunnels-daily' : 'daily');
const statsSlot = (kind: DelveKind = 'shaft') => (kind === 'tunnels' ? 'stats-tunnels' : 'stats');

export function loadDaily(key: string, kind: DelveKind = 'shaft'): DelveRecord | null {
  const raw = readRaw(dailySlot(kind));
  if (!raw) return null;
  try {
    const rec = JSON.parse(raw) as DelveRecord;
    return rec.key === key ? rec : null;
  } catch {
    return null;
  }
}

export const saveDaily = (rec: DelveRecord): void => write(dailySlot(rec.kind), rec);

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
  /** index 0 = cave-ins, 1..6 = tiers */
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
  for (const r of rec.rounds) s.tierCounts[r.tier] = (s.tierCounts[r.tier] ?? 0) + 1;
  s.history = [{ key: rec.key, number: rec.number, score, depth, tiers: rec.rounds.map((r) => r.tier) }, ...s.history].slice(0, 60);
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
