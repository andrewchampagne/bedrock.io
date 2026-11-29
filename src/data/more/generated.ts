// Prompts drafted with scripts/generate-prompts.ts and merged by
// `npm run prompts:accept` after review. Edit generated.json, not this file.
import data from './generated.json';
import type { MorePrompt } from './types';

export const PROMPTS_GENERATED: readonly MorePrompt[] = data as MorePrompt[];
