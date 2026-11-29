import { readFileSync, readdirSync } from 'node:fs';
import { join } from 'node:path';
import { describe, expect, it } from 'vitest';
import { BOARDS, CATEGORIES, toPromptDef, type CategoryFile } from '../../src/data/boards';
import { CATEGORY_IDS, DIFFICULTIES, type Board } from '../../src/data/boards/types';
import { checkBank, checkBoard, crossCheck, duplicateJsonKeys, fingerprint } from '../../src/data/boards/validate';
import { buildIndex, buildNearIndex, judgeGuess } from '../../src/logic/match';

const DIR = 'src/data/boards';
const files = readdirSync(DIR).filter((f) => f.endsWith('.json')).map((name) => {
  const raw = readFileSync(join(DIR, name), 'utf8');
  return { name, raw, data: JSON.parse(raw) as CategoryFile };
});

const mk = (id: string, q: string, top: string[], extra: Partial<Board> = {}): Board => ({ id, q, top, kind: 'stat', difficulty: 'medium', category: 'geo', bucket: 'x', ...extra });

describe('repeat detection', () => {
  it('catches duplicate keys that JSON.parse would silently drop', () => {
    expect(duplicateJsonKeys('{"a":{"x":1},"b":{"x":2},"a":{"y":3}}')).toEqual(['a']);
    expect(duplicateJsonKeys('{"a":{"x":1,"y":[{"x":1}]}}')).toEqual([]);
  });

  it('fingerprints questions so rewordings collide', () => {
    expect(fingerprint('Largest countries by area')).toBe(fingerprint('Biggest countries by area'));
    expect(fingerprint('The most populous countries')).toBe(fingerprint('Most populous country'));
    expect(fingerprint('Longest rivers in the world')).not.toBe(fingerprint('Longest rivers in Europe'));
    expect(fingerprint('Highest-grossing films of 2022')).not.toBe(fingerprint('Highest-grossing films'));
    expect(fingerprint('Top 6 highest-grossing films')).toBe(fingerprint('Highest-grossing films'));
  });

  it('flags repeat questions and boards sharing most of their answers', () => {
    const a = mk('populous', 'Most populous countries', ['India', 'China', 'USA', 'Indonesia', 'Pakistan', 'Nigeria']);
    const b = mk('populous-2', 'Populous countries', ['Brazil', 'Peru', 'Chile', 'Cuba', 'Fiji', 'Oman']);
    const c = mk('people', 'Nations with the most people', ['China', 'India', 'USA', 'Indonesia', 'Brazil', 'Peru']);
    const issues = crossCheck([b, c], [a]);
    expect(issues.some((i) => i.id === 'populous-2' && i.level === 'error' && /repeat question/.test(i.msg))).toBe(true);
    expect(issues.some((i) => i.id === 'people' && i.level === 'warn' && /shares 4\/6/.test(i.msg))).toBe(true);
    expect(crossCheck([mk('populous', 'Something else entirely', ['a1', 'b2', 'c3', 'd4', 'e5', 'f6'])], [a]).some((i) => /id already used/.test(i.msg))).toBe(true);
  });

  it('rejects malformed boards', () => {
    const errs = (b: Board) => checkBoard(b.id, b).filter((i) => i.level === 'error').map((i) => i.msg).join(' | ');
    expect(errs(mk('five', 'Five things here', ['a', 'b', 'c', 'd', 'e']))).toMatch(/exactly 6/);
    expect(errs(mk('comma', 'Comma things here', ['a, b', 'c', 'd', 'e', 'f', 'g']))).toMatch(/comma/);
    expect(errs(mk('shared', 'Shared alias here', ['Ross Geller|Geller', 'Monica Geller|Geller', 'c', 'd', 'e', 'f']))).toMatch(/appears at both/);
    expect(errs(mk('Bad Id', 'Bad id here ok', ['a', 'b', 'c', 'd', 'e', 'f']))).toMatch(/id must be/);
    expect(errs(mk('bad-kind', 'Bad kind here', ['ab', 'bc', 'cd', 'de', 'ef', 'fg'], { kind: 'vibes' as never }))).toMatch(/kind/);
    expect(errs(mk('letters', 'Most common letters in English', ['E', 'T', 'A', 'O', 'I', 'N']))).toMatch(/too short to type/);
    expect(errs(mk('alias', 'Short alias here', ['Uranus|U', 'bb', 'cc', 'dd', 'ee', 'ff']))).toMatch(/too short to type/);
  });

  it('only flags shared answers between related boards', () => {
    const flag = mk('olympic-flag', 'Colours on the Olympic flag', ['Blue', 'Yellow', 'Black', 'Green', 'Red', 'White'], { category: 'sports' });
    const sweets = mk('mm-colours', 'Colours of M&Ms', ['Red', 'Orange', 'Yellow', 'Green', 'Blue', 'Brown'], { category: 'food' });
    const jerseys = mk('tour-jerseys', 'Tour de France jersey colours', ['Yellow', 'Green', 'White', 'Red', 'Pink', 'Blue'], { category: 'sports' });
    expect(crossCheck([sweets], [flag]).filter((i) => i.level === 'warn')).toEqual([]);
    expect(crossCheck([jerseys], [flag]).some((i) => /likely repeat/.test(i.msg))).toBe(true);
  });
});

describe('the board bank', () => {
  const report = checkBank(files);

  it('has a file for each of the ten categories', () => {
    expect(files.map((f) => f.data.category).sort()).toEqual([...CATEGORY_IDS].sort());
    expect(CATEGORIES.map((c) => c.id).sort()).toEqual([...CATEGORY_IDS].sort());
  });

  it('passes every validation rule with no repeats', () => {
    const errors = report.issues.filter((i) => i.level === 'error');
    expect(errors.map((e) => `${e.id}: ${e.msg}`)).toEqual([]);
    expect(BOARDS.length).toBe(report.boards.length);
  });

  it('holds 10–20 boards per category with an even difficulty mix', () => {
    for (const c of CATEGORY_IDS) {
      const row = report.balance[c];
      const total = DIFFICULTIES.reduce((n, d) => n + row[d], 0);
      expect(total, c).toBeGreaterThanOrEqual(10);
      for (const d of DIFFICULTIES) expect(row[d], `${c} ${d}`).toBeGreaterThanOrEqual(4);
      const vals = DIFFICULTIES.map((d) => row[d]);
      expect(Math.max(...vals) - Math.min(...vals), `${c} mix`).toBeLessThanOrEqual(2);
    }
  });

  it('every answer and alias lands on its own slot, and runners-up never do', () => {
    const problems: string[] = [];
    for (const b of BOARDS) {
      const idx = buildIndex(toPromptDef(b));
      const near = buildNearIndex(b.id, b.near);
      b.top.forEach((entry, i) => {
        for (const alias of entry.split('|')) {
          const j = judgeGuess(idx, alias, new Set(), near);
          if (j.kind !== 'hit' || j.entry.tier !== i + 1) problems.push(`${b.id}: "${alias}" → ${j.kind}${'entry' in j ? ` #${j.entry.tier}` : ''} (want hit #${i + 1})`);
        }
      });
      for (const entry of b.near ?? []) {
        const alias = entry.split('|')[0];
        const j = judgeGuess(idx, alias, new Set(), near);
        if (j.kind === 'hit') problems.push(`${b.id}: runner-up "${alias}" counts as #${j.entry.tier}`);
      }
    }
    expect(problems).toEqual([]);
  });
});
