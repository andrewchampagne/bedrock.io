import { CAVE_IN, MAX_SPEED_BONUS, ROUND_SECONDS, TIERS, zoneIndexAt } from '../config';

export interface RoundScore {
  points: number;
  bonus: number;
  depth: number;
}

/** tier 0 = cave-in (timer ran out). */
export function scoreRound(tier: number, secondsLeft: number): RoundScore {
  if (tier <= 0) return { points: CAVE_IN.points, bonus: 0, depth: CAVE_IN.depth };
  const def = TIERS[tier - 1];
  const frac = Math.max(0, Math.min(1, secondsLeft / ROUND_SECONDS));
  const bonus = Math.round(MAX_SPEED_BONUS * frac);
  return { points: def.points, bonus, depth: def.depth };
}

/** Which of a tier's four gem variants you unearth, based on the stratum
 *  you're standing in when you strike: Topsoil/Clay → 0, Granite/Slate → 1,
 *  Crystal/Magma → 2, Bedrock → 3. */
export function variantForDepth(depth: number): number {
  const z = zoneIndexAt(depth);
  if (z >= 6) return 3;
  if (z >= 4) return 2;
  if (z >= 2) return 1;
  return 0;
}
