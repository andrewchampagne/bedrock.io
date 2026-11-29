// Answers added after a prompt was written, kept in more/extra.json so the
// hand-written lists stay untouched. Drafted by `npm run prompts:expand`,
// merged by `npm run prompts:expand-accept` after review.

import { normalize, type PromptDef, type TierStrings } from '../logic/match';
import extraData from './more/extra.json';

export interface PromptExtra {
  /** New answers per tier (index 0 = tier 1), same "a|alias, b" format. */
  add?: string[];
  /** Extra aliases for existing answers, keyed by display name. */
  aliases?: Record<string, string[]>;
}

export type ExtraBank = Record<string, PromptExtra>;

export const EXTRAS: ExtraBank = extraData as ExtraBank;

/** Returns the prompt with its extra answers and aliases folded in. */
export function applyExtra<P extends PromptDef>(prompt: P, extra: PromptExtra | undefined): P {
  if (!extra) return prompt;
  const aliasFor = new Map<string, string[]>();
  for (const [display, list] of Object.entries(extra.aliases ?? {})) aliasFor.set(normalize(display), list);
  const tiers = prompt.t.map((tierStr, i) => {
    let chunks = tierStr.split(',').map((c) => c.trim()).filter(Boolean);
    if (aliasFor.size) {
      chunks = chunks.map((chunk) => {
        const more = aliasFor.get(normalize(chunk.split('|')[0]));
        return more?.length ? [chunk, ...more].join('|') : chunk;
      });
    }
    const added = (extra.add?.[i] ?? '').split(',').map((c) => c.trim()).filter(Boolean);
    return [...chunks, ...added].join(', ');
  }) as unknown as TierStrings;
  return { ...prompt, t: tiers };
}

export function withExtras<P extends PromptDef>(prompts: readonly P[], bank: ExtraBank = EXTRAS): P[] {
  return prompts.map((p) => applyExtra(p, bank[p.id]));
}
