import { describe, expect, it } from 'vitest';
import { GEMS, gemFor } from '../../src/data/gems';
import { buildIndex, buildNearIndex, editDistance, judgeGuess, matchDetailed, normalize, soundKey, typoLimit, type PromptDef, type TierStrings } from '../../src/logic/match';
import { daysBetween, delveNumber, formatCountdown, previousKey } from '../../src/logic/daily';
import { digDepth, questionDepth, variantForDepth } from '../../src/logic/scoring';
import { BEDROCK_DEPTH, MAX_DEPTH, QUESTIONS_PER_DELVE, ZONES, DIFFICULTY_BY_DIG } from '../../src/config';
import { PALETTE } from '../../src/render/palette';

const board = (id: string, top: string[]): PromptDef => ({ id, text: id, t: top as unknown as TierStrings });
const POP = board('pop', ['India', 'China|PRC', 'United States|USA|US|America', 'Indonesia', 'Pakistan', 'Nigeria']);
const POP_NEAR = buildNearIndex('pop', ['Brazil', 'Bangladesh', 'Russia', 'Ethiopia']);
const WIVES = board('wives', ['Catherine of Aragon|Aragon', 'Anne Boleyn|Boleyn', 'Jane Seymour|Seymour', 'Anne of Cleves|Cleves', 'Catherine Howard|Howard', 'Catherine Parr|Parr']);
const RIVERS = board('rivers', ['Nile', 'Amazon', 'Yangtze|Chang Jiang', 'Mississippi–Missouri|Mississippi|Missouri', 'Yenisei', 'Yellow River|Huang He']);
const none = new Set<number>();
const judge = (b: PromptDef, raw: string, found: Set<number> = none, near: ReturnType<typeof buildNearIndex> = null) => judgeGuess(buildIndex(b), raw, found, near);

describe('normalize', () => {
  it('lowercases, strips accents, punctuation and leading articles', () => {
    expect(normalize('  The Tempest! ')).toBe('tempest');
    expect(normalize('Açaí')).toBe('acai');
    expect(normalize("Jack-o'-Lantern")).toBe('jack o lantern');
    expect(normalize('Ham & Cheese')).toBe('ham and cheese');
    expect(normalize('C++')).toBe('c plus plus');
  });
});

describe('fuzzy helpers', () => {
  it('counts edits with transpositions', () => {
    expect(editDistance('banana', 'bananna')).toBe(1);
    expect(editDistance('rambutan', 'rmabutan')).toBe(1);
    expect(editDistance('kitten', 'sitting')).toBe(3);
  });
  it('allows 1 typo from 4 letters, 2 from 7, 3 from 11', () => {
    expect([3, 4, 7, 11].map(typoLimit)).toEqual([0, 1, 2, 3]);
  });
  it('folds sound-alike spellings', () => {
    expect(soundKey('phoenix')).toBe(soundKey('foenix'));
    expect(soundKey('chihuahua')).toBe(soundKey('chiwawa'));
  });
});

describe('judgeGuess: one guess on a Top 6 board', () => {
  it('accepts clean matches, aliases and plurals straight away', () => {
    expect(judge(POP, 'india')).toMatchObject({ kind: 'hit', entry: { tier: 1 } });
    expect(judge(POP, 'USA')).toMatchObject({ kind: 'hit', entry: { tier: 3, display: 'United States' } });
    expect(judge(POP, 'the united states')).toMatchObject({ kind: 'hit', entry: { tier: 3 } });
    expect(judge(RIVERS, 'huang he')).toMatchObject({ kind: 'hit', entry: { tier: 6 } });
    expect(judge(RIVERS, 'mississippi missouri')).toMatchObject({ kind: 'hit', entry: { tier: 4 } });
  });

  it('asks "Did you mean…?" for misspellings instead of accepting them', () => {
    expect(judge(POP, 'indonseia')).toMatchObject({ kind: 'confirm', entry: { display: 'Indonesia' } });
    expect(judge(POP, 'pakistn')).toMatchObject({ kind: 'confirm', entry: { display: 'Pakistan' } });
    expect(judge(WIVES, 'catherine howerd')).toMatchObject({ kind: 'confirm', entry: { display: 'Catherine Howard' } });
  });

  it('asks about longer phrases that contain an answer', () => {
    expect(judge(RIVERS, 'nile river')).toMatchObject({ kind: 'confirm', entry: { display: 'Nile' } });
    expect(judge(RIVERS, 'the amazon river')).toMatchObject({ kind: 'confirm', entry: { display: 'Amazon' } });
  });

  it('says "already up" for a found answer, without counting a miss', () => {
    expect(judge(POP, 'India', new Set([1]))).toMatchObject({ kind: 'already', entry: { tier: 1 } });
    expect(judge(POP, 'indai', new Set([1]))).toMatchObject({ kind: 'already' });
  });

  it('asks for more when the guess is only part of an answer', () => {
    expect(judge(WIVES, 'Catherine')).toEqual({ kind: 'vague' });
    expect(judge(WIVES, 'anne')).toEqual({ kind: 'vague' });
    expect(judge(WIVES, 'anne', new Set([2, 4]))).toMatchObject({ kind: 'already' });
    expect(judge(WIVES, 'boleyn')).toMatchObject({ kind: 'hit', entry: { tier: 2 } });
  });

  it('treats runners-up as misses, even when they look like a typo of an answer', () => {
    expect(judge(POP, 'Brazil', none, POP_NEAR)).toEqual({ kind: 'miss', near: { display: 'Brazil', rank: 7 } });
    const iraq = board('iraq', ['Iraq', 'Peru', 'Chad', 'Togo', 'Fiji', 'Oman']);
    expect(judge(iraq, 'iran', none, buildNearIndex('iraq', ['Iran']))).toMatchObject({ kind: 'miss', near: { display: 'Iran' } });
    expect(judge(iraq, 'iran')).toMatchObject({ kind: 'confirm', entry: { display: 'Iraq' } });
  });

  it('offers both when two answers fit equally', () => {
    const b = board('amb', ['Mali', 'Bali', 'Peru', 'Chad', 'Togo', 'Fiji']);
    const r = judge(b, 'kali');
    expect(r.kind).toBe('ambiguous');
    if (r.kind === 'ambiguous') expect(r.options.map((e) => e.display).sort()).toEqual(['Bali', 'Mali']);
    expect(matchDetailed(buildIndex(b), 'malu').entry?.display).toBe('Mali');
  });

  it('rejects everything else and ignores empty input', () => {
    expect(judge(POP, 'France')).toEqual({ kind: 'miss' });
    expect(judge(POP, 'carburetor')).toEqual({ kind: 'miss' });
    expect(judge(POP, '   ')).toEqual({ kind: 'empty' });
    expect(judge(POP, '!!!')).toEqual({ kind: 'empty' });
  });
});

describe('depth and scoring', () => {
  it('doubles every find on a board: 100, 200, 400 … 3,200', () => {
    expect([1, 2, 3, 4, 5, 6].map(digDepth)).toEqual([100, 200, 400, 800, 1600, 3200]);
    expect(questionDepth(0)).toBe(0);
    expect(questionDepth(3)).toBe(700);
    expect(questionDepth(6)).toBe(6300);
    expect(MAX_DEPTH).toBe(QUESTIONS_PER_DELVE * 6300);
  });

  it('makes bedrock hard: steady half-boards fall short, a full board plus a solid one gets there', () => {
    expect(QUESTIONS_PER_DELVE * questionDepth(3)).toBeLessThan(BEDROCK_DEPTH);
    expect(questionDepth(6) + questionDepth(4)).toBeGreaterThanOrEqual(BEDROCK_DEPTH);
    expect(BEDROCK_DEPTH).toBeGreaterThanOrEqual(7000);
    expect(BEDROCK_DEPTH).toBeLessThanOrEqual(8000);
  });

  it('ramps difficulty: 2 easy, 3 medium, 2 hard', () => {
    expect(DIFFICULTY_BY_DIG).toEqual(['easy', 'easy', 'medium', 'medium', 'medium', 'hard', 'hard']);
  });

  it('maps depth to gem variants through the strata', () => {
    expect(variantForDepth(0)).toBe(0);
    expect(variantForDepth(500)).toBe(1);
    expect(variantForDepth(2500)).toBe(2);
    expect(variantForDepth(5000)).toBe(3);
    expect(variantForDepth(40000)).toBe(3);
  });

  it('has a gem for every finds-count and variant', () => {
    expect(GEMS).toHaveLength(24);
    for (let t = 1; t <= 6; t++) for (let v = 0; v < 4; v++) expect(gemFor(t, v).tier).toBe(t);
  });
});

describe('strata', () => {
  it('runs eleven zones down to endless bedrock', () => {
    expect(ZONES).toHaveLength(11);
    expect(new Set(ZONES.map((z) => z.key)).size).toBe(ZONES.length);
    for (let i = 1; i < ZONES.length; i++) expect(ZONES[i].top).toBeGreaterThan(ZONES[i - 1].top);
    expect(ZONES[ZONES.length - 1]).toMatchObject({ key: 'bedrock', top: BEDROCK_DEPTH });
    expect(ZONES.map((z) => z.key)).toContain('cascade');
    expect(ZONES[ZONES.length - 2].key).toBe('diamond');
  });

  it('gives every zone its UI colours', () => {
    const p = PALETTE as Record<string, string>;
    for (const z of ZONES) {
      expect(p[`z-${z.key}`], z.key).toBeTruthy();
      expect(p[`zg-${z.key}`], z.key).toBeTruthy();
    }
  });
});

describe('calendar helpers', () => {
  it('numbers delves from launch and survives DST', () => {
    expect(delveNumber('2026-11-28')).toBe(1);
    expect(delveNumber('2026-11-29')).toBe(2);
    expect(daysBetween('2027-03-13', '2027-03-15')).toBe(2);
    expect(previousKey('2027-03-01')).toBe('2027-02-28');
  });
  it('formats countdowns', () => {
    expect(formatCountdown(3_723_000)).toBe('01:02:03');
  });
});

describe('word order', () => {
  it('matches the same words in any order, but never glues words together', () => {
    const b = board('continents', ['Asia', 'Africa', 'North America', 'South America', 'Antarctica', 'Europe']);
    expect(judge(b, 'america south')).toMatchObject({ kind: 'hit', entry: { display: 'South America' } });
    expect(judge(b, 'americas').kind).not.toBe('hit');
    const c = board('amer', ['American', 'Peru', 'Chad', 'Togo', 'Fiji', 'Oman']);
    expect(judge(c, 'n america').kind).not.toBe('hit');
  });
});
