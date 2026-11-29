import { describe, expect, it } from 'vitest';
import { PROMPTS, PROMPT_IDS, promptById } from '../../src/data/prompts';
import { GEMS, gemFor } from '../../src/data/gems';
import { applyExtra } from '../../src/data/extras';
import { buildIndex, editDistance, matchAnswer, matchDetailed, normalize, parseEntries, soundKey, typoLimit, type PromptDef } from '../../src/logic/match';
import { daysBetween, delveNumber, formatCountdown, previousKey } from '../../src/logic/daily';
import { scoreRound, variantForDepth } from '../../src/logic/scoring';
import { MAX_DEPTH, TIERS } from '../../src/config';

const idx = (id: string) => buildIndex(promptById(id)!);
const tierOf = (id: string, input: string) => matchAnswer(idx(id), input)?.tier ?? 0;

describe('normalize', () => {
  it('lowercases, strips accents, punctuation and leading articles', () => {
    expect(normalize('  The Tempest! ')).toBe('tempest');
    expect(normalize('Açaí')).toBe('acai');
    expect(normalize("Jack-o'-Lantern")).toBe('jack o lantern');
    expect(normalize('Ham & Cheese')).toBe('ham and cheese');
  });
});

describe('editDistance', () => {
  it('counts substitutions, insertions and transpositions', () => {
    expect(editDistance('banana', 'banana')).toBe(0);
    expect(editDistance('banana', 'bananna')).toBe(1);
    expect(editDistance('rambutan', 'rmabutan')).toBe(1);
    expect(editDistance('kitten', 'sitting')).toBe(3);
  });
});

describe('matchAnswer', () => {
  it('matches exact answers to the right tier', () => {
    expect(tierOf('fruit', 'apple')).toBe(1);
    expect(tierOf('fruit', 'Rambutan')).toBe(5);
    expect(tierOf('fruit', 'jabuticaba')).toBe(6);
  });
  it('handles plurals', () => {
    expect(tierOf('fruit', 'Apples')).toBe(1);
    expect(tierOf('fruit', 'cherries')).toBe(2);
    expect(tierOf('vegetable', 'tomatoes')).toBe(2);
    expect(tierOf('vegetable', 'brussels sprouts')).toBe(4);
  });
  it('handles aliases', () => {
    expect(tierOf('europe', 'Holland')).toBe(3);
    expect(tierOf('dinosaur', 't-rex')).toBe(1);
    expect(tierOf('dinosaur', 'T Rex')).toBe(1);
    expect(tierOf('africa', 'swaziland')).toBe(5);
  });
  it('handles spacing differences', () => {
    expect(tierOf('fruit', 'dragonfruit')).toBe(4);
    expect(tierOf('fruit', 'dragon fruit')).toBe(4);
  });
  it('tolerates small typos on longer words only', () => {
    expect(tierOf('fruit', 'bananna')).toBe(1);
    expect(tierOf('fruit', 'pomegranite')).toBe(3);
    expect(tierOf('africa', 'madagasgar')).toBe(2);
    expect(tierOf('fruit', 'fug')).toBe(0); // too short for fuzzy
  });
  it('rejects nonsense and empty input', () => {
    expect(tierOf('fruit', 'carburetor')).toBe(0);
    expect(tierOf('fruit', '   ')).toBe(0);
    expect(tierOf('fruit', '!!!')).toBe(0);
  });
});

describe('lenient matching', () => {
  it('allows 1 typo from 4 letters, 2 from 7, 3 from 11', () => {
    expect(typoLimit(3)).toBe(0);
    expect(typoLimit(4)).toBe(1);
    expect(typoLimit(7)).toBe(2);
    expect(typoLimit(11)).toBe(3);
    expect(tierOf('fruit', 'mangp')).toBe(2); // 5 letters, 1 typo
    expect(tierOf('fruit', 'rasbery')).toBe(3); // raspberry, 2 typos
    expect(tierOf('dog', 'chiwawa')).toBe(2); // chihuahua: sound + typos
    expect(tierOf('element', 'molibdenim')).toBe(5); // molybdenum
  });
  it('folds sound-alike spellings', () => {
    expect(soundKey('phoenix')).toBe(soundKey('foenix'));
    expect(soundKey('xylophone')).toBe(soundKey('zylofone'));
    expect(tierOf('fruit', 'rambootan')).toBe(5);
    expect(tierOf('element', 'praseodimyum')).toBe(6);
    expect(tierOf('dog', 'dashund')).toBe(2);
  });
  it('ignores word order', () => {
    expect(tierOf('sea', 'shark hammerhead')).toBe(4);
    expect(tierOf('fruit', 'orange blood')).toBe(4);
  });
  it('keeps symbols that matter', () => {
    expect(normalize('C++')).toBe('c plus plus');
    expect(normalize('C#')).toBe('c sharp');
    expect(normalize('AT&T')).toBe('at and t');
  });
  it('asks instead of guessing when two answers fit equally', () => {
    const p: PromptDef = { id: 'test-amb', text: 'Name a test', t: ['Mali, Bali', 'Peru', 'Chad', 'Togo', 'Fiji', 'Oman'] };
    const r = matchDetailed(buildIndex(p), 'kali');
    expect(r.entry).toBeNull();
    expect(r.ambiguous?.map((e) => e.display).sort()).toEqual(['Bali', 'Mali']);
    // a shared first letter breaks the tie
    expect(matchDetailed(buildIndex(p), 'malu').entry?.display).toBe('Mali');
  });
  it('still rejects unrelated answers', () => {
    expect(tierOf('europe', 'brazil')).toBe(0);
    expect(tierOf('fruit', 'car')).toBe(0);
    expect(tierOf('fruit', 'potato')).toBe(0);
    expect(tierOf('africa', 'france')).toBe(0);
    expect(tierOf('dog', 'kitten')).toBe(0);
  });
  it('reports how it matched', () => {
    expect(matchDetailed(idx('fruit'), 'apple').how).toBe('exact');
    expect(matchDetailed(idx('fruit'), 'apples').how).toBe('plural');
    expect(matchDetailed(idx('fruit'), 'mangp').how).toBe('typo');
  });
});

describe('extra answers', () => {
  const base: PromptDef = { id: 'x', text: 'Name a cocktail', t: ['Margarita', 'Mojito', 'Negroni', 'Gimlet', 'Aviation', 'Saturn'] };

  it('accepts Madras for the cocktail prompt', () => {
    const hit = matchAnswer(buildIndex(promptById('cocktail')!), 'madras');
    expect(hit?.display).toBe('Madras');
    expect(matchAnswer(buildIndex(promptById('cocktail')!), 'cosmo')?.display).toBe('Cosmopolitan');
  });

  it('appends answers to the right tier and aliases to existing entries', () => {
    const p = applyExtra(base, { add: ['', '', 'Paloma|Palomita', '', '', ''], aliases: { negroni: ['Negroni Sbagliato'] } });
    const entries = parseEntries(p);
    expect(entries.find((e) => e.display === 'Paloma')?.tier).toBe(3);
    expect(entries.find((e) => e.display === 'Negroni')?.keys).toContain('negroni sbagliato');
    expect(applyExtra(base, undefined)).toBe(base);
  });
});

describe('question bank integrity', () => {
  it('has unique prompt ids and enough prompts for a week without repeats', () => {
    expect(new Set(PROMPT_IDS).size).toBe(PROMPT_IDS.length);
    expect(PROMPTS.length).toBeGreaterThanOrEqual(42);
  });

  for (const p of PROMPTS) {
    it(`${p.id}: every tier has answers and no key appears twice`, () => {
      const entries = parseEntries(p);
      for (let t = 1; t <= 6; t++) expect(entries.some((e) => e.tier === t), `tier ${t} empty`).toBe(true);
      const seen = new Map<string, string>();
      const dupes: string[] = [];
      for (const e of entries) {
        for (const k of e.keys) {
          if (seen.has(k)) dupes.push(`"${k}" (T${e.tier} ${e.display} vs ${seen.get(k)})`);
          else seen.set(k, `T${e.tier} ${e.display}`);
        }
      }
      expect(dupes, dupes.join('; ')).toEqual([]);
    });
  }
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

describe('scoring', () => {
  it('scores tiers with a small speed bonus', () => {
    expect(scoreRound(1, 0)).toEqual({ points: 10, bonus: 0, depth: 50 });
    expect(scoreRound(6, 20)).toEqual({ points: 100, bonus: 10, depth: 1000 });
    expect(scoreRound(3, 10).bonus).toBe(5);
  });
  it('treats tier 0 as a cave-in', () => {
    expect(scoreRound(0, 0).points).toBe(0);
  });
  it('seven motherlodes reach max depth', () => {
    expect(TIERS[5].depth * 7).toBe(MAX_DEPTH);
  });
  it('maps depth to gem variants', () => {
    expect(variantForDepth(0)).toBe(0);
    expect(variantForDepth(600)).toBe(1);
    expect(variantForDepth(2500)).toBe(2);
    expect(variantForDepth(5200)).toBe(3);
  });
  it('has a gem for every tier/variant pair', () => {
    expect(GEMS).toHaveLength(24);
    for (let t = 1; t <= 6; t++) for (let v = 0; v < 4; v++) expect(gemFor(t, v).tier).toBe(t);
  });
});
