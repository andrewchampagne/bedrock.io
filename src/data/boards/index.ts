// The Top 6 board bank: every category file flattened into one list.
// To add boards, use the top6-boards skill or `npm run boards:accept`.

import type { PromptDef, TierStrings } from '../../logic/match';
import books from './books.json';
import fandom from './fandom.json';
import food from './food.json';
import geo from './geo.json';
import history from './history.json';
import music from './music.json';
import pop from './pop.json';
import science from './science.json';
import screen from './screen.json';
import sports from './sports.json';
import type { Board, CategoryFile, CategoryId, Difficulty } from './types';
import { flatten } from './validate';

export * from './types';
export { CATEGORIES, categoryById, type CategoryDef } from './categories';

export const CATEGORY_FILES: readonly CategoryFile[] = [pop, screen, music, fandom, sports, geo, history, science, food, books] as CategoryFile[];

export const BOARDS: readonly Board[] = flatten(CATEGORY_FILES);
export const BOARD_IDS: readonly string[] = BOARDS.map((b) => b.id);

const byId = new Map(BOARDS.map((b) => [b.id, b]));
export const boardById = (id: string): Board | undefined => byId.get(id);

export const boardsWhere = (category?: CategoryId, difficulty?: Difficulty): Board[] =>
  BOARDS.filter((b) => (!category || b.category === category) && (!difficulty || b.difficulty === difficulty));

/** The matcher's view of a board: tier n = rank n, one entry per tier. */
export function toPromptDef(b: Board): PromptDef {
  return { id: b.id, text: b.q, t: b.top.slice(0, 6) as unknown as TierStrings };
}

/** Display name of an entry ("United States|USA" → "United States"). */
export const displayOf = (entry: string): string => entry.split('|')[0].trim();
