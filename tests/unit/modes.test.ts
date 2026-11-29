import { describe, expect, it } from 'vitest';
import { allMeta, promptsByTheme } from '../../src/data/meta';
import { THEMES } from '../../src/data/themes';
import { dailySet, practiceSet, DAILY_RULES } from '../../src/logic/sets';
import { previousKey } from '../../src/logic/daily';
import { FORK_AFTER, TUNNEL_DIGS, forkOptions } from '../../src/logic/tunnels';
import * as S from '../../src/game/session';

const meta = allMeta();

function nextKey(key: string): string {
  const [y, m, d] = key.split('-').map(Number);
  const t = new Date(Date.UTC(y, m - 1, d) + 86400000);
  return `${t.getUTCFullYear()}-${String(t.getUTCMonth() + 1).padStart(2, '0')}-${String(t.getUTCDate()).padStart(2, '0')}`;
}

describe('theme tags', () => {
  it('every prompt has a known theme and breadth', () => {
    const ids = new Set(THEMES.map((t) => t.id));
    for (const m of meta.values()) {
      expect(ids.has(m.theme), `${m.id} theme ${m.theme}`).toBe(true);
      expect(['wide', 'medium', 'narrow']).toContain(m.breadth);
    }
  });

  it('every theme has at least 14 prompts (Tunnels needs room)', () => {
    for (const t of THEMES) expect(promptsByTheme(t.id).length, t.id).toBeGreaterThanOrEqual(14);
  });
});

describe('daily set builder', () => {
  it('is deterministic per date', () => {
    expect(dailySet('2027-02-03')).toEqual(dailySet('2027-02-03'));
  });

  it('keeps every day varied for 400 days, with no repeats inside the cooldown', () => {
    const lastSeen = new Map<string, number>();
    let key = '2026-11-28';
    for (let day = 0; day < 400; day++) {
      const ids = dailySet(key);
      expect(ids, key).toHaveLength(7);
      expect(new Set(ids).size, key).toBe(7);
      const themes = new Map<string, number>();
      let wide = 0;
      let narrow = 0;
      for (const id of ids) {
        const m = meta.get(id)!;
        themes.set(m.theme, (themes.get(m.theme) ?? 0) + 1);
        if (m.breadth === 'wide') wide++;
        if (m.breadth === 'narrow') narrow++;
        const seen = lastSeen.get(id);
        if (seen !== undefined) expect(day - seen, `${id} repeated on ${key}`).toBeGreaterThanOrEqual(DAILY_RULES.cooldownDays);
        lastSeen.set(id, day);
      }
      expect(themes.size, `themes on ${key}`).toBeGreaterThanOrEqual(5);
      expect(Math.max(...themes.values()), `theme cap on ${key}`).toBeLessThanOrEqual(2);
      expect(wide, `wide on ${key}`).toBeGreaterThanOrEqual(2);
      expect(narrow, `narrow on ${key}`).toBeLessThanOrEqual(2);
      key = nextKey(key);
    }
  });

  it('uses most of the bank over a few weeks', () => {
    const seen = new Set<string>();
    let key = '2027-01-01';
    for (let i = 0; i < 30; i++) {
      dailySet(key).forEach((id) => seen.add(id));
      key = previousKey(key);
    }
    expect(seen.size).toBeGreaterThan(Math.min(meta.size, 30 * 7) * 0.85);
  });

  it('builds varied practice sets too', () => {
    const ids = practiceSet(12345);
    expect(new Set(ids).size).toBe(7);
    expect(new Set(ids.map((id) => meta.get(id)!.theme)).size).toBeGreaterThanOrEqual(5);
  });
});

describe('tunnels mode', () => {
  const play = (s: S.Session, path: ('L' | 'R')[]) => {
    const taken = [...path];
    while (!S.isComplete(s)) {
      if (S.needsFork(s)) S.chooseTunnel(s, taken.shift() ?? 'L');
      S.recordAnswer(s, null, '', 0);
    }
  };

  it('forks after digs 2, 4 and 6 and finishes at 7', () => {
    expect([...FORK_AFTER]).toEqual([2, 4, 6]);
    expect(TUNNEL_DIGS).toBe(7);
    const s = S.openPracticeSession('tunnels', 42);
    expect(s.prompts).toHaveLength(2);
    const forkAt: number[] = [];
    while (!S.isComplete(s)) {
      if (S.needsFork(s)) {
        forkAt.push(s.rec.rounds.length);
        S.chooseTunnel(s, 'R');
      }
      S.recordAnswer(s, null, '', 0);
    }
    expect(forkAt).toEqual([2, 4, 6]);
    expect(s.rec.rounds).toHaveLength(7);
    expect(s.rec.path).toEqual(['R', 'R', 'R']);
    expect(s.rec.shafts).toHaveLength(4);
  });

  it('serves each shaft from its theme, with no repeats in a run', () => {
    const s = S.openPracticeSession('tunnels', 7);
    play(s, ['L', 'R', 'L']);
    expect(new Set(s.rec.promptIds).size).toBe(7);
    s.rec.promptIds.forEach((id, i) => {
      expect(meta.get(id)!.theme).toBe(s.rec.shafts![S.shaftOfDig(i)]);
    });
  });

  it('never offers the current theme, and offers two different ones', () => {
    for (let seed = 0; seed < 50; seed++) {
      const [a, b] = forkOptions(`seed-${seed}`, [], ['food']);
      expect(a).not.toBe(b);
      expect(a).not.toBe('food');
      expect(b).not.toBe('food');
    }
  });

  it('is deterministic for the same seed and path, and branches by path', () => {
    const a = S.openPracticeSession('tunnels', 99);
    const b = S.openPracticeSession('tunnels', 99);
    play(a, ['L', 'L', 'R']);
    play(b, ['L', 'L', 'R']);
    expect(a.rec.promptIds).toEqual(b.rec.promptIds);
    const c = S.openPracticeSession('tunnels', 99);
    play(c, ['R', 'L', 'R']);
    expect(c.rec.promptIds.slice(0, 2)).toEqual(a.rec.promptIds.slice(0, 2));
    expect(c.rec.shafts![1]).not.toBe(a.rec.shafts![1]);
  });
});
