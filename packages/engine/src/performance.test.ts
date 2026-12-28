import { describe, expect, test } from 'bun:test';
import { dpExactly, dpOf, grown, inAll, inPeople, inWords, nextMark, peopleAt, WAYS, type People } from './performance';

const p = (search: number, ai = 0, links = 0, name = 0): People => ({ search, ai, links, name });

describe('Domain Performance', () => {
  test('is ten points for every ten times as many people', () => {
    expect([0, 1, 10, 100, 1_000, 1_000_000].map(dpOf)).toEqual([0, 0, 10, 20, 30, 60]);
    // Everybody on Earth is 99, and nothing goes past 100.
    expect(dpOf(8.3e9)).toBe(99.2);
    expect(dpOf(1e12)).toBe(100);
  });

  test('three points are twice the people, at the bottom as at the top', () => {
    for (const n of [20, 700, 45_000, 9_000_000]) expect(dpExactly(n * 2) - dpExactly(n)).toBeCloseTo(3.0103, 4);
  });

  test('can be turned back into people', () => {
    for (const n of [2, 37, 999, 12_345]) expect(peopleAt(dpExactly(n))).toBe(n);
  });

  test('knows the next round mark', () => {
    expect(nextMark(400)).toEqual({ dp: 30, people: 1_000 });
    expect(nextMark(1_000)).toEqual({ dp: 40, people: 10_000 });
    expect(nextMark(0)).toEqual({ dp: 10, people: 10 });
  });
});

describe('what moved it', () => {
  test('one way alone takes every point', () => {
    const g = grown(p(100), p(200));
    expect(g.points).toBe(3);
    expect(g.parts.find((x) => x.way === 'search')!.points).toBe(3);
    expect(g.sure).toBe(true);
  });

  test('a way that lost people takes points away in a month that grew', () => {
    const g = grown(p(100, 0, 50), p(300, 0, 10));
    expect(g.points).toBeGreaterThan(0);
    expect(g.parts.find((x) => x.way === 'links')!.points).toBeLessThan(0);
  });

  test('two that swap are no move, and each is still seen', () => {
    const g = grown(p(100, 20), p(20, 100));
    expect(g.points).toBe(0);
    expect(g.parts.map((x) => x.points)).toEqual([-2.9, 2.9, 0, 0]);
    expect(g.sure).toBe(false);
  });

  test('few people going up and down by chance is not growth', () => {
    expect(grown(p(10), p(14)).sure).toBe(false);
    expect(grown(p(10), p(30)).sure).toBe(true);
    expect(grown(p(1_000), p(1_040)).sure).toBe(false);
    expect(grown(p(1_000), p(1_200)).sure).toBe(true);
  });

  test('the parts add up to the whole, for any two months', () => {
    let seed = 7;
    const r = (max: number) => ((seed = (seed * 16807) % 2147483647) % max);
    for (let i = 0; i < 3_000; i++) {
      const size = 10 ** (1 + r(5));
      const some = (): People => ({ search: r(size), ai: r(size), links: r(3) ? r(size) : 0, name: r(size) });
      const [a, b] = [some(), some()];
      const g = grown(a, b);
      expect(g.parts.reduce((s, x) => s + x.points, 0)).toBeCloseTo(g.points, 6);
      expect(g.points).toBeCloseTo(dpOf(inAll(b)) - dpOf(inAll(a)), 6);
      // No part points the wrong way by more than the rounding.
      for (const w of WAYS) {
        const part = g.parts.find((x) => x.way === w)!;
        if (part.now > part.before) expect(part.points).toBeGreaterThanOrEqual(-0.2);
        if (part.now < part.before) expect(part.points).toBeLessThanOrEqual(0.2);
      }
    }
  });

  test('from nobody at all', () => {
    const g = grown(p(0), p(60, 20, 10, 10));
    expect(g.points).toBe(20);
    expect(g.parts.reduce((s, x) => s + x.points, 0)).toBeCloseTo(20, 5);
  });
});

test('points in people', () => {
  expect(inPeople(3)).toBe('twice as many');
  expect(inPeople(6)).toBe('4 times as many');
  expect(inPeople(1)).toBe('26% more');
  expect(inPeople(-3)).toBe('50% fewer');
  expect(inPeople(10)).toBe('10 times as many');
});

describe('the line under the number', () => {
  const at = (before: number, now: number, days: number, over = days) => ({ people: now, days, grown: { ...grown(p(before), p(now)), days: over, from: 0, before } });

  test('says how many and how much more', () => {
    expect(inWords(at(1_000, 1_410, 28))).toBe('1,410 people in 28 days, 41% more');
    expect(inWords(at(100, 400, 28))).toBe('400 people in 28 days, 4 times as many');
    expect(inWords(at(400, 200, 28))).toBe('200 people in 28 days, 50% fewer');
  });
  test('over the weeks a young website has', () => {
    expect(inWords(at(100, 200, 23, 7))).toBe('200 people in 23 days, twice as many in a week');
    expect(inWords(at(100, 200, 28, 14))).toBe('200 people in 28 days, twice as many in 2 weeks');
  });
  test('and doesn’t call chance a change', () => expect(inWords(at(20, 24, 28))).toBe('24 people in 28 days. No clear change yet.'));
  test('in the first days', () => {
    expect(inWords({ people: 0, days: 0, grown: null })).toBe('Your first visitor starts it.');
    expect(inWords({ people: 1, days: 1, grown: null })).toBe('1 person in the first day. Growth shows after two weeks.');
    expect(inWords({ people: 12, days: 5, grown: null })).toBe('12 people in 5 days. Growth shows after two weeks.');
    expect(inWords({ people: 0, days: 28, grown: null })).toBe('Nobody came by themselves in 28 days.');
  });
});

