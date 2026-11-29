// Board bank validation and repeat detection. Shared by `npm run boards:check`,
// `boards:accept` and the unit tests, so the same rules guard every path a
// board can take into the game.

import { normalize, singularCandidates } from '../../logic/match';
import { BOARD_KINDS, CATEGORY_IDS, DIFFICULTIES, type Board, type BoardData, type CategoryFile, type CategoryId, type Difficulty } from './types';

export interface Issue {
  level: 'error' | 'warn';
  id: string;
  msg: string;
}

export const ID_RE = /^[a-z0-9]+(-[a-z0-9]+)*$/;
export const MIN_PER_CATEGORY = 10;
export const MIN_PER_DIFFICULTY = 4;

/** Words that don't change what a board is about. */
const STOP = new Set([
  'a', 'an', 'the', 'of', 'in', 'on', 'by', 'for', 'to', 'and', 'or', 'with', 'at', 'from', 'as', 'ever', 'all', 'time', 'alltime',
  'top', 'most', 'best', 'biggest', 'largest', 'greatest', 'highest', 'popular', 'famous', 'iconic', 'world', 'worlds', 's',
]);

/** A board's topic fingerprint: content words of the question, singular, sorted.
 *  Two boards with the same fingerprint are almost certainly the same question. */
export function fingerprint(q: string): string {
  // numbers are noise ("top 6"), except years: "hits of 2022" isn't "hits of all time"
  const words = normalize(q.replace(/[-–—]/g, ' ')).split(' ').filter((w) => w && !STOP.has(w) && (!/^\d+$/.test(w) || /^(1[0-9]|20)\d\d$/.test(w)));
  return [...new Set(words.map((w) => singularCandidates(w)[0] ?? w))].sort().join(' ');
}

/** Normalised keys for one "Display|alias" entry. */
export const entryKeys = (entry: string): string[] => [...new Set(entry.split('|').map((a) => normalize(a.trim())).filter(Boolean))];

/** Normalised display names of a board's top 6. */
export const topSet = (b: BoardData): Set<string> => new Set(b.top.map((e) => normalize(e.split('|')[0])));

/**
 * Finds keys that appear twice in the same JSON object. JSON.parse silently
 * keeps the last one, which would quietly delete a board.
 */
export function duplicateJsonKeys(raw: string): string[] {
  const dupes: string[] = [];
  const stack: ({ keys: Set<string>; expectKey: boolean } | null)[] = [];
  let i = 0;
  const readString = (): string => {
    let s = '';
    i++; // opening quote
    while (i < raw.length && raw[i] !== '"') {
      if (raw[i] === '\\') {
        s += raw[i + 1];
        i += 2;
      } else s += raw[i++];
    }
    i++; // closing quote
    return s;
  };
  while (i < raw.length) {
    const ch = raw[i];
    const top = stack[stack.length - 1];
    if (ch === '"') {
      const s = readString();
      if (top && top.expectKey) {
        if (top.keys.has(s)) dupes.push(s);
        top.keys.add(s);
        top.expectKey = false;
      }
      continue;
    }
    if (ch === '{') stack.push({ keys: new Set(), expectKey: true });
    else if (ch === '[') stack.push(null);
    else if (ch === '}' || ch === ']') stack.pop();
    else if (ch === ',' && top) top.expectKey = true;
    i++;
  }
  return dupes;
}

/** Problems inside a single board (no bank context needed). */
export function checkBoard(id: string, b: BoardData): Issue[] {
  const out: Issue[] = [];
  const err = (msg: string) => out.push({ level: 'error', id, msg });
  const warn = (msg: string) => out.push({ level: 'warn', id, msg });
  if (!ID_RE.test(id)) err('id must be lowercase words joined by "-"');
  if (typeof b.q !== 'string' || b.q.trim().length < 6) err('q is missing or too short');
  else if (b.q.length > 70) warn(`q is long (${b.q.length} chars); the billboard fits about 60`);
  if (/^(name|top \d)/i.test(b.q ?? '')) warn('q should read like a billboard title ("Most populous countries"), not "Name..."/"Top 6..."');
  if (!BOARD_KINDS.includes(b.kind)) err(`kind must be ${BOARD_KINDS.join('|')}`);
  if (!DIFFICULTIES.includes(b.difficulty)) err(`difficulty must be ${DIFFICULTIES.join('|')}`);
  if (!Array.isArray(b.top) || b.top.length !== 6) {
    err(`top must have exactly 6 entries (has ${Array.isArray(b.top) ? b.top.length : 0})`);
    return out;
  }
  if (b.near !== undefined && (!Array.isArray(b.near) || b.near.length > 6)) err('near must be a list of at most 6');
  const seen = new Map<string, string>();
  const all = [...b.top.map((e, i) => [e, `#${i + 1}`] as const), ...(b.near ?? []).map((e) => [e, 'near'] as const)];
  for (const [entry, where] of all) {
    if (typeof entry !== 'string' || !entry.trim()) {
      err(`empty entry at ${where}`);
      continue;
    }
    if (entry.includes(',')) err(`"${entry}" contains a comma (use "|" for aliases)`);
    const keys = entryKeys(entry);
    if (!keys.length) err(`"${entry}" has no letters or digits`);
    // the game ignores guesses under 2 characters (stray keypresses), so a
    // one-letter answer or alias could never be played
    for (const k of keys) if (k.replace(/ /g, '').length < 2) err(`"${k}" is too short to type (answers and aliases need 2+ letters or digits)`);
    for (const k of keys) {
      const prev = seen.get(k);
      if (prev && prev !== where) err(`"${k}" appears at both ${prev} and ${where}`);
      seen.set(k, where);
    }
  }
  return out;
}

export interface BankFile {
  /** File name for messages, e.g. "geo.json". */
  name: string;
  data: CategoryFile;
  /** Raw JSON text, when available, for the duplicate-key scan. */
  raw?: string;
}

export interface BankReport {
  issues: Issue[];
  boards: Board[];
  /** category → difficulty → count */
  balance: Record<CategoryId, Record<Difficulty, number>>;
}

/** Flattens category files into boards. */
export function flatten(files: readonly CategoryFile[]): Board[] {
  const out: Board[] = [];
  for (const f of files) {
    for (const [bucket, boards] of Object.entries(f.buckets ?? {})) {
      for (const [id, b] of Object.entries(boards ?? {})) out.push({ ...b, id, category: f.category, bucket });
    }
  }
  return out;
}

/** Repeat checks between boards: same id, same topic, or mostly the same answers. */
export function crossCheck(boards: readonly Board[], against: readonly Board[] = []): Issue[] {
  const out: Issue[] = [];
  const ids = new Map<string, Board>();
  const prints = new Map<string, Board>();
  for (const b of against) {
    ids.set(b.id, b);
    prints.set(fingerprint(b.q), b);
  }
  const pool = [...against];
  for (const b of boards) {
    const prevId = ids.get(b.id);
    if (prevId) out.push({ level: 'error', id: b.id, msg: `id already used (${prevId.category}/${prevId.bucket})` });
    const fp = fingerprint(b.q);
    const prevFp = prints.get(fp);
    if (prevFp && prevFp !== prevId && fp) out.push({ level: 'error', id: b.id, msg: `repeat question: same topic as "${prevFp.q}" (${prevFp.id})` });
    const mine = topSet(b);
    const words = new Set(fp.split(' '));
    for (const o of pool) {
      if (o.id === b.id) continue;
      let shared = 0;
      for (const k of topSet(o)) if (mine.has(k)) shared++;
      // generic answers (colours, countries, languages) recur across unrelated
      // topics, so 4 shared answers only count between related boards (same
      // category, or two topic words in common); 5+ is suspicious anywhere
      const common = fingerprint(o.q).split(' ').filter((w) => words.has(w)).length;
      const related = o.category === b.category || common >= 2;
      if (shared >= 5 || (shared >= 4 && related)) out.push({ level: 'warn', id: b.id, msg: `likely repeat: shares ${shared}/6 answers with "${o.q}" (${o.id})` });
    }
    ids.set(b.id, b);
    prints.set(fp, b);
    pool.push(b);
  }
  return out;
}

export function emptyBalance(): Record<CategoryId, Record<Difficulty, number>> {
  return Object.fromEntries(CATEGORY_IDS.map((c) => [c, { easy: 0, medium: 0, hard: 0 }])) as Record<CategoryId, Record<Difficulty, number>>;
}

/** Full bank check: per-board rules, repeats, category size and difficulty balance. */
export function checkBank(files: readonly BankFile[]): BankReport {
  const issues: Issue[] = [];
  const seenCats = new Set<string>();
  for (const f of files) {
    if (!CATEGORY_IDS.includes(f.data.category)) issues.push({ level: 'error', id: f.name, msg: `unknown category "${f.data.category}"` });
    if (seenCats.has(f.data.category)) issues.push({ level: 'error', id: f.name, msg: `category "${f.data.category}" defined in two files` });
    seenCats.add(f.data.category);
    if (f.raw) for (const k of duplicateJsonKeys(f.raw)) issues.push({ level: 'error', id: f.name, msg: `key "${k}" appears twice in the file (JSON keeps only the last one)` });
  }
  const boards = flatten(files.map((f) => f.data));
  for (const b of boards) issues.push(...checkBoard(b.id, b));
  issues.push(...crossCheck(boards));
  const balance = emptyBalance();
  for (const b of boards) if (balance[b.category] && DIFFICULTIES.includes(b.difficulty)) balance[b.category][b.difficulty]++;
  for (const c of CATEGORY_IDS) {
    const row = balance[c];
    const total = row.easy + row.medium + row.hard;
    if (total < MIN_PER_CATEGORY) issues.push({ level: 'warn', id: c, msg: `only ${total} boards (want ${MIN_PER_CATEGORY}+)` });
    for (const d of DIFFICULTIES) if (row[d] < MIN_PER_DIFFICULTY) issues.push({ level: 'warn', id: c, msg: `only ${row[d]} ${d} boards (want ${MIN_PER_DIFFICULTY}+)` });
    const vals = Object.values(row);
    if (total && Math.max(...vals) - Math.min(...vals) > 2) issues.push({ level: 'warn', id: c, msg: `uneven difficulty mix (easy ${row.easy} / medium ${row.medium} / hard ${row.hard})` });
  }
  return { issues, boards, balance };
}

/** The difficulty a category is shortest on (ties broken easy → medium → hard). */
export function shortestDifficulty(row: Record<Difficulty, number>): Difficulty {
  return [...DIFFICULTIES].sort((a, b) => row[a] - row[b])[0];
}
