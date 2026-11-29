// Answer matching: turns whatever the player typed into one of the prompt's
// known answers (or null). Forgiving about case, accents, articles, plurals,
// spacing, word order, sound-alike spellings and typos.

export type TierStrings = readonly [string, string, string, string, string, string];

export interface PromptDef {
  id: string;
  text: string;
  /** Answers per tier (index 0 = tier 1 = most common). Entries are
   *  comma-separated; aliases inside an entry are separated by "|" and the
   *  first alias is the display name. */
  t: TierStrings;
}

export interface AnswerEntry {
  display: string;
  tier: number; // 1..6
  keys: string[]; // normalized aliases
}

export interface PromptIndex {
  prompt: PromptDef;
  entries: AnswerEntry[];
  exact: Map<string, AnswerEntry>;
  derived: Map<string, AnswerEntry>;
  compact: Map<string, AnswerEntry>;
  sound: Map<string, AnswerEntry>;
  words: Map<string, AnswerEntry>;
  /** Every (variant key → entry) pair, for fuzzy search. */
  fuzzy: { compact: string; sound: string; words: string; entry: AnswerEntry }[];
}

export type MatchHow = 'exact' | 'plural' | 'spacing' | 'sound' | 'words' | 'typo';

export interface MatchResult {
  entry: AnswerEntry | null;
  how?: MatchHow;
  /** Set when two different answers fit equally well; entry is null then. */
  ambiguous?: AnswerEntry[];
}

const IRREGULAR: Record<string, string> = {
  geese: 'goose', mice: 'mouse', teeth: 'tooth', feet: 'foot', oxen: 'ox', children: 'child',
  women: 'woman', men: 'man', people: 'person', cacti: 'cactus', fungi: 'fungus', octopi: 'octopus',
  dice: 'die', lice: 'louse', loaves: 'loaf', knives: 'knife', wolves: 'wolf', leaves: 'leaf',
};

export function normalize(raw: string): string {
  let s = raw.normalize('NFD').replace(/[̀-ͯ]/g, '').toLowerCase();
  s = s.replace(/ß/g, 'ss').replace(/æ/g, 'ae').replace(/ø/g, 'o').replace(/œ/g, 'oe');
  // keep symbols that change meaning ("C++", "C#", "AT&T")
  s = s.replace(/\+\+/g, ' plus plus ').replace(/\+/g, ' plus ').replace(/#/g, ' sharp ').replace(/&/g, ' and ');
  s = s.replace(/['’`]/g, '').replace(/[^a-z0-9]+/g, ' ').trim();
  s = s.replace(/^(a|an|the)\s+/, '');
  return s;
}

/** Possible singular forms of the last word of a normalized phrase. */
export function singularCandidates(n: string): string[] {
  const sp = n.lastIndexOf(' ');
  const head = sp >= 0 ? n.slice(0, sp + 1) : '';
  const w = sp >= 0 ? n.slice(sp + 1) : n;
  const out = new Set<string>();
  if (IRREGULAR[w]) out.add(head + IRREGULAR[w]);
  if (w.length > 3) {
    if (w.endsWith('ies')) out.add(head + w.slice(0, -3) + 'y');
    if (w.endsWith('ves')) {
      out.add(head + w.slice(0, -3) + 'f');
      out.add(head + w.slice(0, -3) + 'fe');
    }
    if (w.endsWith('es')) out.add(head + w.slice(0, -2));
    if (w.endsWith('s') && !w.endsWith('ss')) out.add(head + w.slice(0, -1));
  }
  out.delete(n);
  return [...out];
}

const compactOf = (n: string) => n.replace(/ /g, '');

/** Same words in any order: "bear grizzly" ≡ "grizzly bear". */
export const wordsKey = (n: string) => n.split(' ').filter(Boolean).sort().join(' ');

/** A rough "sounds like" key: folds spellings people commonly mix up
 *  (ph/f, ck/k, c/k/s, z/s, y/i, doubled letters, silent letters). */
export function soundKey(n: string): string {
  let s = compactOf(n);
  s = s.replace(/^kn/, 'n').replace(/^wr/, 'r').replace(/^gn/, 'n').replace(/^ps/, 's').replace(/^x/, 'z');
  s = s.replace(/ph/g, 'f').replace(/ck/g, 'k').replace(/q/g, 'k').replace(/x/g, 'ks').replace(/z/g, 's');
  s = s.replace(/hu(?=[aeio])/g, 'w'); // chihuahua ≈ chiwawa
  s = s.replace(/c(?=[eiy])/g, 's').replace(/c/g, 'k');
  s = s.replace(/([bdfgjklmnprstvw])h/g, '$1');
  s = s.replace(/y/g, 'i').replace(/ee|ea|ie/g, 'i').replace(/oo|ou/g, 'u');
  s = s.replace(/(.)\1+/g, '$1');
  if (s.length > 3) s = s.replace(/e$/, '');
  return s;
}

/** Optimal-string-alignment distance (Levenshtein + adjacent transpositions),
 *  bailing out early once it exceeds `max`. */
export function editDistance(a: string, b: string, max = 3): number {
  if (a === b) return 0;
  if (Math.abs(a.length - b.length) > max) return max + 1;
  const m = a.length;
  const n = b.length;
  let prev2 = new Array<number>(n + 1).fill(0);
  let prev = Array.from({ length: n + 1 }, (_, j) => j);
  let cur = new Array<number>(n + 1).fill(0);
  for (let i = 1; i <= m; i++) {
    cur[0] = i;
    let rowMin = cur[0];
    for (let j = 1; j <= n; j++) {
      const cost = a[i - 1] === b[j - 1] ? 0 : 1;
      let v = Math.min(prev[j] + 1, cur[j - 1] + 1, prev[j - 1] + cost);
      if (i > 1 && j > 1 && a[i - 1] === b[j - 2] && a[i - 2] === b[j - 1]) v = Math.min(v, prev2[j - 2] + 1);
      cur[j] = v;
      if (v < rowMin) rowMin = v;
    }
    if (rowMin > max) return max + 1;
    [prev2, prev, cur] = [prev, cur, prev2];
  }
  return prev[n];
}

/** Typos allowed for an input of this many letters: 1 from 4 letters, 2 from
 *  7, 3 from 11 — never more than ~30% of the word. */
export function typoLimit(len: number): number {
  const byLen = len >= 11 ? 3 : len >= 7 ? 2 : len >= 4 ? 1 : 0;
  return Math.min(byLen, Math.max(len >= 4 ? 1 : 0, Math.floor(len * 0.3)));
}

export function parseEntries(prompt: PromptDef): AnswerEntry[] {
  const entries: AnswerEntry[] = [];
  prompt.t.forEach((tierStr, ti) => {
    for (const chunk of tierStr.split(',')) {
      const aliases = chunk.split('|').map((a) => a.trim()).filter(Boolean);
      if (!aliases.length) continue;
      const keys = [...new Set(aliases.map(normalize).filter(Boolean))];
      entries.push({ display: aliases[0], tier: ti + 1, keys });
    }
  });
  return entries;
}

const indexCache = new Map<string, PromptIndex>();

export function buildIndex(prompt: PromptDef): PromptIndex {
  const cached = indexCache.get(prompt.id);
  if (cached && cached.prompt === prompt) return cached;
  const entries = parseEntries(prompt);
  const exact = new Map<string, AnswerEntry>();
  const derived = new Map<string, AnswerEntry>();
  const compact = new Map<string, AnswerEntry>();
  const sound = new Map<string, AnswerEntry>();
  const words = new Map<string, AnswerEntry>();
  const fuzzy: PromptIndex['fuzzy'] = [];
  const first = <K>(m: Map<K, AnswerEntry>, k: K, e: AnswerEntry) => {
    if (!m.has(k)) m.set(k, e);
  };
  for (const e of entries) {
    for (const k of e.keys) {
      first(exact, k, e);
      first(compact, compactOf(k), e);
      first(words, wordsKey(k), e);
      first(sound, soundKey(k), e);
      fuzzy.push({ compact: compactOf(k), sound: soundKey(k), words: wordsKey(k), entry: e });
    }
  }
  for (const e of entries) {
    for (const k of e.keys) {
      for (const s of singularCandidates(k)) if (!exact.has(s) && !derived.has(s)) derived.set(s, e);
    }
  }
  const idx: PromptIndex = { prompt, entries, exact, derived, compact, sound, words, fuzzy };
  indexCache.set(prompt.id, idx);
  return idx;
}

function commonPrefix(a: string, b: string): number {
  let i = 0;
  while (i < a.length && i < b.length && a[i] === b[i]) i++;
  return i;
}

export function matchDetailed(index: PromptIndex, raw: string): MatchResult {
  const n = normalize(raw);
  if (!n) return { entry: null };
  const forms = [n, ...singularCandidates(n)];
  const tryMap = (m: Map<string, AnswerEntry>, f: (s: string) => string, how: MatchHow): MatchResult | null => {
    for (const form of forms) {
      const hit = m.get(f(form));
      if (hit) return { entry: hit, how: form === n ? how : how === 'exact' ? 'plural' : how };
    }
    return null;
  };
  const direct =
    tryMap(index.exact, (s) => s, 'exact') ??
    tryMap(index.derived, (s) => s, 'plural') ??
    tryMap(index.compact, compactOf, 'spacing') ??
    tryMap(index.words, wordsKey, 'words') ??
    tryMap(index.sound, soundKey, 'sound');
  if (direct) return direct;

  // typo search across spelling, sound and word-order variants
  const c = compactOf(n);
  const limit = typoLimit(c.length);
  if (limit === 0) return { entry: null };
  const sIn = soundKey(n);
  const wIn = wordsKey(n);
  const best = new Map<AnswerEntry, number>();
  for (const v of index.fuzzy) {
    if (v.compact.length < 3) continue;
    const d = Math.min(
      editDistance(c, v.compact, limit),
      editDistance(sIn, v.sound, limit),
      editDistance(wIn, v.words, limit),
    );
    if (d <= limit && d < (best.get(v.entry) ?? Infinity)) best.set(v.entry, d);
  }
  if (!best.size) return { entry: null };
  const min = Math.min(...best.values());
  let top = [...best.entries()].filter(([, d]) => d === min).map(([e]) => e);
  if (top.length > 1) {
    // prefer the answer sharing the longest start with what was typed
    const pre = (e: AnswerEntry) => Math.max(...e.keys.map((k) => commonPrefix(compactOf(k), c)));
    const bestPre = Math.max(...top.map(pre));
    top = top.filter((e) => pre(e) === bestPre);
  }
  if (top.length > 1) return { entry: null, ambiguous: top.slice(0, 2) };
  return { entry: top[0], how: 'typo' };
}

export function matchAnswer(index: PromptIndex, raw: string): AnswerEntry | null {
  return matchDetailed(index, raw).entry;
}

// ---------------------------------------------------------------- Top 6 guesses
// The billboard game asks one question per guess: which slot (if any) did
// that pry open? Close spellings are never accepted silently. The player
// confirms them, so a guess only lands where the player meant it to.

export type Judgement =
  /** Clean match: exact, plural, spacing or word order. */
  | { kind: 'hit'; entry: AnswerEntry }
  /** A misspelling or a longer phrase containing an answer: "Did you mean X?" */
  | { kind: 'confirm'; entry: AnswerEntry }
  /** Two answers fit equally well. */
  | { kind: 'ambiguous'; options: AnswerEntry[] }
  /** Already pried open. Not a miss. */
  | { kind: 'already'; entry: AnswerEntry }
  /** Part of an answer, e.g. "Catherine" when there are three. Not a miss. */
  | { kind: 'vague' }
  /** Not on the board. `near` is set when it's one of the runners-up. */
  | { kind: 'miss'; near?: { display: string; rank: number } }
  | { kind: 'empty' };

const CLEAN: ReadonlySet<MatchHow> = new Set<MatchHow>(['exact', 'plural', 'spacing', 'words']);
const FILLER = new Set(['of', 'and', 'the', 'de', 'la', 'le', 'van', 'von', 'da', 'del', 'el', 'a', 'an']);

/** Runner-up entries (ranks 7+) as their own index. */
export function buildNearIndex(id: string, near: readonly string[] | undefined): PromptIndex | null {
  if (!near?.length) return null;
  return buildIndex({ id: `${id}#near`, text: '', t: near as unknown as TierStrings });
}

const wordsOf = (k: string) => k.split(' ').filter(Boolean);

/** Entries whose words all appear in the input, plus at most two extra words
 *  ("nile river", "real madrid cf", "iron man 2"). */
function containedEntries(index: PromptIndex, n: string): AnswerEntry[] {
  const input = new Set(wordsOf(n));
  const extra = (k: string) => input.size - wordsOf(k).length;
  const hits = new Map<AnswerEntry, number>();
  for (const e of index.entries) {
    for (const k of e.keys) {
      const kw = wordsOf(k);
      if (compactOf(k).length < 3 || kw.length >= input.size || extra(k) > 2) continue;
      if (kw.every((w) => input.has(w))) hits.set(e, Math.max(hits.get(e) ?? 0, compactOf(k).length));
    }
  }
  if (!hits.size) return [];
  const best = Math.max(...hits.values());
  return [...hits.entries()].filter(([, len]) => len === best).map(([e]) => e);
}

/** Entries that contain every word of the input as whole words, but more
 *  besides ("catherine" → Catherine of Aragon, Catherine Howard…). */
function partialEntries(index: PromptIndex, n: string): AnswerEntry[] {
  const iw = wordsOf(n).filter((w) => !FILLER.has(w));
  if (!iw.length || compactOf(iw.join('')).length < 3) return [];
  return index.entries.filter((e) => e.keys.some((k) => {
    const kw = new Set(wordsOf(k));
    return kw.size > iw.length && iw.every((w) => kw.has(w));
  }));
}

export function judgeGuess(index: PromptIndex, raw: string, found: ReadonlySet<number>, near: PromptIndex | null = null): Judgement {
  const n = normalize(raw);
  // a stray keypress shouldn't cost the board
  if (compactOf(n).length < 2) return { kind: 'empty' };
  const isFound = (e: AnswerEntry) => found.has(e.tier);
  const nearHit = (strict: boolean) => {
    if (!near) return null;
    const r = matchDetailed(near, raw);
    if (!r.entry || (strict && !CLEAN.has(r.how!))) return null;
    return { display: r.entry.display, rank: 6 + r.entry.tier };
  };

  const r = matchDetailed(index, raw);
  if (r.entry) {
    if (isFound(r.entry)) return { kind: 'already', entry: r.entry };
    if (CLEAN.has(r.how!)) return { kind: 'hit', entry: r.entry };
    // A typo of a board answer that is *exactly* a runner-up ("Iran" vs Iraq)
    // is the runner-up, not a typo.
    const nh = nearHit(true);
    if (nh) return { kind: 'miss', near: nh };
    return { kind: 'confirm', entry: r.entry };
  }
  if (r.ambiguous?.length) {
    const open = r.ambiguous.filter((e) => !isFound(e));
    const nh = nearHit(true);
    if (nh) return { kind: 'miss', near: nh };
    if (!open.length) return { kind: 'already', entry: r.ambiguous[0] };
    if (open.length === 1) return { kind: 'confirm', entry: open[0] };
    return { kind: 'ambiguous', options: open };
  }

  const nh = nearHit(false);
  if (nh) return { kind: 'miss', near: nh };

  const contained = containedEntries(index, n);
  if (contained.length) {
    const open = contained.filter((e) => !isFound(e));
    if (!open.length) return { kind: 'already', entry: contained[0] };
    return open.length === 1 ? { kind: 'confirm', entry: open[0] } : { kind: 'ambiguous', options: open.slice(0, 2) };
  }

  const partial = partialEntries(index, n);
  if (partial.length) {
    if (partial.some((e) => !isFound(e))) return { kind: 'vague' };
    return { kind: 'already', entry: partial[0] };
  }
  return { kind: 'miss' };
}
