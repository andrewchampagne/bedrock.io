// Core tuning for BEDROCK. Everything gameplay-related that a designer might
// want to tweak lives here.

export const ROUND_SECONDS = 20;
export const QUESTIONS_PER_DELVE = 7;
/** World pixels (at the low internal resolution) per metre of depth. */
export const PX_PER_M = 0.5;
/** Seven Motherlode answers = 7,000 m. */
export const MAX_DEPTH = 7000;
/** Daily Delve #1. Local calendar date. */
export const LAUNCH_DATE = '2026-11-28';
/** Max points added for answering quickly. */
export const MAX_SPEED_BONUS = 10;

export interface TierDef {
  id: number;
  key: string;
  name: string;
  points: number;
  depth: number;
  color: string;
  emoji: string;
  blurb: string;
}

/** Rarity tiers, index = tier id - 1. */
export const TIERS: readonly TierDef[] = [
  { id: 1, key: 'rubble', name: 'Rubble', points: 10, depth: 50, color: '#b3a08a', emoji: '🟫', blurb: 'Everybody digs here first.' },
  { id: 2, key: 'ore', name: 'Ore', points: 25, depth: 150, color: '#ec8f4d', emoji: '🟧', blurb: 'A common seam. Solid work.' },
  { id: 3, key: 'crystal', name: 'Crystal', points: 40, depth: 300, color: '#c393ff', emoji: '🟪', blurb: 'Off the beaten tunnel.' },
  { id: 4, key: 'precious', name: 'Precious', points: 60, depth: 500, color: '#4fe596', emoji: '🟩', blurb: 'Few miners strike this.' },
  { id: 5, key: 'mythic', name: 'Mythic', points: 80, depth: 750, color: '#62dcff', emoji: '🟦', blurb: 'Whispered about in the bunkhouse.' },
  { id: 6, key: 'motherlode', name: 'Motherlode', points: 100, depth: 1000, color: '#ffe066', emoji: '🟨', blurb: 'One in a bedrock.' },
];

export const CAVE_IN = { points: 0, depth: 10, emoji: '⬛', color: '#e8463a' } as const;

export interface ZoneDef {
  key: string;
  name: string;
  /** Depth in metres where this zone begins. */
  top: number;
  color: string;
}

/** Strata, shallow to deep. Boundaries are non-linear (like ocean zones) so a
 *  typical delve passes through several of them. */
export const ZONES: readonly ZoneDef[] = [
  { key: 'topsoil', name: 'Topsoil', top: 0, color: '#6b4428' },
  { key: 'clay', name: 'Clay Beds', top: 150, color: '#a5532e' },
  { key: 'granite', name: 'Granite Halls', top: 500, color: '#6f6a6c' },
  { key: 'slate', name: 'Slate Deeps', top: 1200, color: '#3e4a68' },
  { key: 'crystal', name: 'Crystal Caverns', top: 2200, color: '#5b3a9c' },
  { key: 'magma', name: 'Magma Veins', top: 3500, color: '#b8401c' },
  { key: 'bedrock', name: 'Bedrock', top: 5000, color: '#2a2833' },
];

export function zoneIndexAt(depth: number): number {
  let idx = 0;
  for (let i = 0; i < ZONES.length; i++) if (depth >= ZONES[i].top) idx = i;
  return idx;
}

export function zoneAt(depth: number): ZoneDef {
  return ZONES[zoneIndexAt(depth)];
}
