import type { PromptDef } from '../../logic/match';

export type Theme = 'food' | 'wild' | 'earth' | 'science' | 'culture' | 'games' | 'everyday' | 'history';
export type Breadth = 'wide' | 'medium' | 'narrow';

/** A prompt plus scheduling tags (theme, how many valid answers exist). */
export interface MorePrompt extends PromptDef {
  theme: Theme;
  breadth: Breadth;
}
