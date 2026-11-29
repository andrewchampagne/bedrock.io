// Core tuning for BEDROCK. Everything gameplay-related that a designer might
// want to tweak lives here.

import type { Difficulty } from './data/boards/types';

/** The fuse: seconds per guess. A correct guess relights it; running out is a miss. */
export const GUESS_SECONDS = 20;
export const QUESTIONS_PER_DELVE = 7;
/** World pixels (at the low internal resolution) per metre of depth. */
export const PX_PER_M = 0.5;
/** Daily Delve #1. Local calendar date. */
export const LAUNCH_DATE = '2026-11-28';

/** Board difficulty for each dig: the mine gets harder the deeper you go. */
export const DIFFICULTY_BY_DIG: readonly Difficulty[] = ['easy', 'easy', 'medium', 'medium', 'medium', 'hard', 'hard'];
export const difficultyForDig = (i: number): Difficulty => DIFFICULTY_BY_DIG[Math.min(i, DIFFICULTY_BY_DIG.length - 1)];

/** Metres for the first find on a board; every further find doubles it. */
export const BASE_DIG = 100;
/** Metres dug by the k-th find (1-based) on one board: 100, 200, 400 … 3,200. */
export const digDepth = (k: number): number => (k < 1 ? 0 : BASE_DIG * 2 ** (k - 1));
/** Total metres for n finds on one board: 100·(2ⁿ − 1). A full board is 6,300 m. */
export const questionDepth = (n: number): number => BASE_DIG * (2 ** Math.max(0, n) - 1);

/** Where bedrock begins: the goal. Needs roughly a full board plus a solid one,
 *  or an average of about 4.3 finds per board. */
export const BEDROCK_DEPTH = 7500;
/** Deepest possible run: every board cleared. Bedrock itself is endless. */
export const MAX_DEPTH = QUESTIONS_PER_DELVE * questionDepth(6);

export interface TierDef {
  /** Finds on the board (1..6). */
  id: number;
  key: string;
  name: string;
  color: string;
  emoji: string;
  blurb: string;
}

/** Gem tiers, one per number of finds on a board (index = finds - 1). */
export const TIERS: readonly TierDef[] = [
  { id: 1, key: 'rubble', name: 'Rubble', color: '#b3a08a', emoji: '🟫', blurb: 'One plank pried loose.' },
  { id: 2, key: 'ore', name: 'Ore', color: '#ec8f4d', emoji: '🟧', blurb: 'A common seam. Solid work.' },
  { id: 3, key: 'crystal', name: 'Crystal', color: '#c393ff', emoji: '🟪', blurb: 'Half the board, cracked open.' },
  { id: 4, key: 'precious', name: 'Precious', color: '#4fe596', emoji: '🟩', blurb: 'Few miners dig this far.' },
  { id: 5, key: 'mythic', name: 'Mythic', color: '#62dcff', emoji: '🟦', blurb: 'Whispered about in the bunkhouse.' },
  { id: 6, key: 'motherlode', name: 'Motherlode', color: '#ffe066', emoji: '🟨', blurb: 'The whole board. One in a bedrock.' },
];

/** A board with no finds. */
export const EMPTY_BOARD = { emoji: '⬛', color: '#e8463a', name: 'Bust' } as const;

export interface ZoneDef {
  key: string;
  name: string;
  /** Depth in metres where this zone begins. */
  top: number;
  color: string;
  /** Which of a tier's four gem variants you unearth here (0..3). */
  variant: number;
}

/** Strata, shallow to deep. Boundaries are non-linear so a typical delve
 *  passes through several; bedrock is endless. */
export const ZONES: readonly ZoneDef[] = [
  { key: 'topsoil', name: 'Topsoil', top: 0, color: '#6b4428', variant: 0 },
  { key: 'clay', name: 'Clay Beds', top: 150, color: '#a5532e', variant: 0 },
  { key: 'granite', name: 'Granite Halls', top: 400, color: '#6f6a6c', variant: 1 },
  { key: 'cascade', name: 'Cascade Caves', top: 800, color: '#3a6a8a', variant: 1 },
  { key: 'crystal', name: 'Crystal Caverns', top: 1400, color: '#5b3a9c', variant: 1 },
  { key: 'glowshroom', name: 'Glowshroom Grotto', top: 2000, color: '#2a4fa0', variant: 2 },
  { key: 'hive', name: 'Overgrown Hive', top: 2800, color: '#6a8a1c', variant: 2 },
  { key: 'magma', name: 'Magma Veins', top: 3700, color: '#b8401c', variant: 2 },
  { key: 'pearl', name: 'Pearl Hollow', top: 4800, color: '#c08ac8', variant: 3 },
  { key: 'diamond', name: 'Diamond Depths', top: 6200, color: '#5aa8d8', variant: 3 },
  { key: 'bedrock', name: 'Eternal Bedrock', top: BEDROCK_DEPTH, color: '#3a2a6a', variant: 3 },
];

export type ZoneKey = 'topsoil' | 'clay' | 'granite' | 'cascade' | 'crystal' | 'glowshroom' | 'hive' | 'magma' | 'pearl' | 'diamond' | 'bedrock';

export function zoneIndexAt(depth: number): number {
  let idx = 0;
  for (let i = 0; i < ZONES.length; i++) if (depth >= ZONES[i].top) idx = i;
  return idx;
}

export function zoneAt(depth: number): ZoneDef {
  return ZONES[zoneIndexAt(depth)];
}

export const zoneByKey = (key: string): ZoneDef => ZONES.find((z) => z.key === key) ?? ZONES[0];
