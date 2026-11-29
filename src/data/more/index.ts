// Extra themed prompts, merged into PROMPTS by ../prompts.ts.
import { PROMPTS_A } from './a';
import { PROMPTS_B } from './b';
import { PROMPTS_C } from './c';
import { PROMPTS_GENERATED } from './generated';
import type { MorePrompt } from './types';

export type { MorePrompt, Theme, Breadth } from './types';
export const MORE_PROMPTS: readonly MorePrompt[] = [...PROMPTS_A, ...PROMPTS_B, ...PROMPTS_C, ...PROMPTS_GENERATED];
