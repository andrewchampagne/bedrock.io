// Shapes for the Top 6 board bank.
//
// Each category lives in its own JSON file (src/data/boards/<category>.json)
// as a dictionary of hidden sub-buckets, each a dictionary of boards keyed
// by a unique slug id:
//
//   { "category": "geo",
//     "buckets": {
//       "countries": {
//         "most-populous-countries": { "q": "...", "kind": "stat", "difficulty": "medium", "top": [6 entries] }
//       } } }
//
// Entries in `top` are in rank order (index 0 = #1). Aliases are separated by
// "|" with the display name first, e.g. "United States|USA|US|America".

export const CATEGORY_IDS = ['pop', 'screen', 'music', 'fandom', 'sports', 'geo', 'history', 'science', 'food', 'books'] as const;
export type CategoryId = (typeof CATEGORY_IDS)[number];

export const DIFFICULTIES = ['easy', 'medium', 'hard'] as const;
export type Difficulty = (typeof DIFFICULTIES)[number];

/** stat = measurable ranking; fan = subjective, poll or broad consensus;
 *  set = a closed group of exactly six (order is just the canonical listing). */
export const BOARD_KINDS = ['stat', 'fan', 'set'] as const;
export type BoardKind = (typeof BOARD_KINDS)[number];

export interface BoardData {
  /** The billboard title, e.g. "Most populous countries". */
  q: string;
  kind: BoardKind;
  difficulty: Difficulty;
  /** Exactly six entries, rank order. */
  top: string[];
  /** Optional ranks 7-10, shown as "just off the board". */
  near?: string[];
  /** Year (or season) the ranking holds for, for lists that change. */
  asOf?: number | string;
  /** Free-text note for fact-checkers. Never shown in game. */
  source?: string;
}

export interface CategoryFile {
  category: CategoryId;
  buckets: Record<string, Record<string, BoardData>>;
}

export interface Board extends BoardData {
  id: string;
  category: CategoryId;
  bucket: string;
}
