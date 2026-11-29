import { beforeEach, describe, expect, it } from 'vitest';
import { DIFFICULTY_BY_DIG } from '../../src/config';
import { boardById } from '../../src/data/boards';
import { CATEGORY_IDS } from '../../src/data/boards/types';
import { dailySet, practiceSet, DAILY_RULES, allMeta } from '../../src/logic/sets';
import { previousKey } from '../../src/logic/daily';
import { FORK_AFTER, TUNNEL_DIGS, forkOptions } from '../../src/logic/tunnels';
import * as S from '../../src/game/session';

const meta = allMeta();

function nextKey(key: string): string {
  const [y, m, d] = key.split('-').map(Number);
  const t = new Date(Date.UTC(y, m - 1, d) + 86400000);
  return `${t.getUTCFullYear()}-${String(t.getUTCMonth() + 1).padStart(2, '0')}-${String(t.getUTCDate()).padStart(2, '0')}`;
}

beforeEach(() => {
  try {
    localStorage.clear();
  } catch {
    /* node: in-memory storage */
  }
});

describe('daily set builder', () => {
  it('is deterministic per date', () => {
    expect(dailySet('2027-02-03')).toEqual(dailySet('2027-02-03'));
  });

  it('ramps difficulty and stays varied for 400 days, with no repeats inside the cooldown', () => {
    const lastSeen = new Map<string, number>();
    let key = '2026-11-28';
    for (let day = 0; day < 400; day++) {
      const ids = dailySet(key);
      expect(ids, key).toHaveLength(7);
      expect(new Set(ids).size, key).toBe(7);
      expect(ids.map((id) => meta.get(id)!.difficulty), key).toEqual([...DIFFICULTY_BY_DIG]);
      const cats = new Map<string, number>();
      let fan = 0;
      let set = 0;
      for (const id of ids) {
        const m = meta.get(id)!;
        cats.set(m.category, (cats.get(m.category) ?? 0) + 1);
        if (m.kind === 'fan') fan++;
        if (m.kind === 'set') set++;
        const seen = lastSeen.get(id);
        if (seen !== undefined) expect(day - seen, `${id} repeated on ${key}`).toBeGreaterThanOrEqual(DAILY_RULES.cooldownDays);
        lastSeen.set(id, day);
      }
      expect(cats.size, `categories on ${key}`).toBeGreaterThanOrEqual(5);
      expect(Math.max(...cats.values()), `category cap on ${key}`).toBeLessThanOrEqual(2);
      expect(fan, `fan boards on ${key}`).toBeLessThanOrEqual(DAILY_RULES.maxFan);
      expect(set, `set boards on ${key}`).toBeLessThanOrEqual(DAILY_RULES.maxSet);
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
    expect(seen.size).toBeGreaterThan(Math.min(meta.size, 30 * 7) * 0.7);
  });

  it('builds ramped practice sets and prefers boards not seen yet', () => {
    const ids = practiceSet(12345);
    expect(new Set(ids).size).toBe(7);
    expect(ids.map((id) => meta.get(id)!.difficulty)).toEqual([...DIFFICULTY_BY_DIG]);
    const seen = new Set(ids);
    const again = practiceSet(12345, seen);
    expect(again.filter((id) => seen.has(id)).length).toBeLessThan(3);
  });
});

describe('a board, guess by guess', () => {
  it('doubles the dig with each find and closes on the first miss', () => {
    const s = S.openPracticeSession('shaft', 7);
    S.openBoard(s);
    expect(S.nextDig(s)).toBe(100);
    expect(S.submitGuess(s, 1, 'a')).toMatchObject({ rank: 1, gain: 100, depthAfter: 100, closed: null });
    expect(S.submitGuess(s, 4, 'b')).toMatchObject({ rank: 4, gain: 200, depthAfter: 300, closed: null });
    expect(S.nextDig(s)).toBe(400);
    // an answer already up changes nothing
    expect(S.submitGuess(s, 4, 'b')).toMatchObject({ gain: 0, closed: null });
    const miss = S.submitGuess(s, null, 'zzz');
    expect(miss.closed?.round).toMatchObject({ count: 2, found: [1, 4], depthGain: 300, endedBy: 'miss' });
    expect(miss.closed?.gem?.tier).toBe(2);
    expect(S.sessionDepth(s)).toBe(300);
    // the next board starts back at 100 m
    S.openBoard(s);
    expect(S.nextDig(s)).toBe(100);
    expect(S.submitGuess(s, 2, 'c').gain).toBe(100);
  });

  it('a full board digs 6,300 m and pays a Motherlode gem', () => {
    const s = S.openPracticeSession('shaft', 8);
    S.openBoard(s);
    let last: S.GuessOutcome | null = null;
    for (const rank of [3, 1, 6, 2, 5, 4]) last = S.submitGuess(s, rank, String(rank));
    expect(last?.gain).toBe(3200);
    expect(last?.closed?.round).toMatchObject({ count: 6, depthGain: 6300, endedBy: 'clear' });
    expect(last?.closed?.gem?.tier).toBe(6);
  });

  it('a burned-out fuse is the miss, and an empty board pays no gem', () => {
    const s = S.openPracticeSession('shaft', 9);
    S.openBoard(s);
    const out = S.timeoutBoard(s, 'half-typed');
    expect(out.round).toMatchObject({ count: 0, depthGain: 0, endedBy: 'timeout', gemId: null });
    expect(out.gem).toBeNull();
  });

  it('runs seven boards per delve, easy to hard', () => {
    const s = S.openPracticeSession('shaft', 10);
    expect(s.boards.map((b) => b.difficulty)).toEqual([...DIFFICULTY_BY_DIG]);
    while (!S.isComplete(s)) {
      S.openBoard(s);
      S.submitGuess(s, null, 'x');
    }
    expect(s.rec.rounds).toHaveLength(7);
    expect(s.rec.finished).toBe(true);
  });

  it('a reload mid-board closes it, keeping what was found', () => {
    const when = new Date(2027, 0, 5, 12);
    const s = S.openDailySession(when, 'shaft');
    S.openBoard(s);
    S.submitGuess(s, 2, 'first');
    S.submitGuess(s, 5, 'second');
    const again = S.openDailySession(when, 'shaft');
    expect(again.rec.rounds).toHaveLength(1);
    expect(again.rec.rounds[0]).toMatchObject({ found: [2, 5], count: 2, depthGain: 300, endedBy: 'reload' });
    expect(again.rec.current).toBeNull();
    expect(S.sessionDepth(again)).toBe(300);
  });
});

describe('tunnels mode', () => {
  const play = (s: S.Session, path: ('L' | 'R')[]) => {
    const taken = [...path];
    while (!S.isComplete(s)) {
      if (S.needsFork(s)) S.chooseTunnel(s, taken.shift() ?? 'L');
      S.openBoard(s);
      S.submitGuess(s, null, '');
    }
  };

  it('forks after boards 2, 4 and 6 and finishes at 7', () => {
    expect([...FORK_AFTER]).toEqual([2, 4, 6]);
    expect(TUNNEL_DIGS).toBe(7);
    const s = S.openPracticeSession('tunnels', 42);
    expect(s.boards).toHaveLength(2);
    const forkAt: number[] = [];
    while (!S.isComplete(s)) {
      if (S.needsFork(s)) {
        forkAt.push(s.rec.rounds.length);
        S.chooseTunnel(s, 'R');
      }
      S.openBoard(s);
      S.submitGuess(s, null, '');
    }
    expect(forkAt).toEqual([2, 4, 6]);
    expect(s.rec.rounds).toHaveLength(7);
    expect(s.rec.shafts).toHaveLength(4);
  });

  it('serves each shaft from its category, following the difficulty ramp, with no repeats', () => {
    for (const path of [['L', 'R', 'L'], ['R', 'R', 'R'], ['L', 'L', 'L']] as ('L' | 'R')[][]) {
      const s = S.openPracticeSession('tunnels', 7);
      play(s, path);
      expect(new Set(s.rec.boardIds).size).toBe(7);
      s.rec.boardIds.forEach((id, i) => {
        const b = boardById(id)!;
        expect(b.category, `${id} in shaft ${S.shaftOfDig(i)}`).toBe(s.rec.shafts![S.shaftOfDig(i)]);
        expect(b.difficulty, `${id} at dig ${i + 1}`).toBe(DIFFICULTY_BY_DIG[i]);
      });
    }
  });

  it('never offers the current category, and offers two different ones', () => {
    for (let seed = 0; seed < 50; seed++) {
      const [a, b] = forkOptions(`seed-${seed}`, [], ['food']);
      expect(a).not.toBe(b);
      expect(a).not.toBe('food');
      expect(CATEGORY_IDS).toContain(a);
    }
  });

  it('is deterministic for the same seed and path, and branches by path', () => {
    const a = S.openPracticeSession('tunnels', 99);
    const b = S.openPracticeSession('tunnels', 99);
    play(a, ['L', 'L', 'R']);
    play(b, ['L', 'L', 'R']);
    expect(a.rec.boardIds).toEqual(b.rec.boardIds);
    const c = S.openPracticeSession('tunnels', 99);
    play(c, ['R', 'L', 'R']);
    expect(c.rec.boardIds.slice(0, 2)).toEqual(a.rec.boardIds.slice(0, 2));
    expect(c.rec.shafts![1]).not.toBe(a.rec.shafts![1]);
  });
});
