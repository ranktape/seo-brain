import { describe, expect, test } from 'bun:test';
import { paceOf } from './pace';

const NOW = new Date('2026-12-23T12:00:00Z');
const daysAgo = (n: number, count = 1) => Array.from({ length: count }, () => new Date(NOW.getTime() - n * 24 * 60 * 60 * 1000));

describe('the publishing pace guard', () => {
  test('a new site asking for 100 pages in a day gets 1 today, never 100', () => {
    const r = paceOf({ live: daysAgo(30, 5), planned: 100, now: NOW });
    expect(r.weekCap).toBe(3);
    expect(r.dayCap).toBe(1);
    expect(r.allowed).toBe(1);
    expect(r.verdict).toBe('slow');
    expect(r.nextAt?.toISOString()).toBe('2026-12-24T00:00:00.000Z');
  });

  test('a 500-page site may add 50 a week and 17 a day', () => {
    const r = paceOf({ live: daysAgo(60, 500), planned: 20, now: NOW });
    expect([r.weekCap, r.dayCap, r.allowed]).toEqual([50, 17, 17]);
  });

  test('a full week waits until its oldest new page is seven days old', () => {
    const live = [...daysAgo(90, 10), ...daysAgo(6), ...daysAgo(3), ...daysAgo(2)];
    const r = paceOf({ live, planned: 1, now: NOW });
    expect(r.addedWeek).toBe(3);
    expect(r.allowed).toBe(0);
    expect(r.nextAt?.toISOString()).toBe('2026-12-24T12:00:00.000Z');
  });

  test('within the caps, everything planned may go', () => {
    const r = paceOf({ live: daysAgo(40, 30), planned: 1, now: NOW });
    expect(r.verdict).toBe('go');
    expect(r.says).toMatch(/^All 1 can go live now/);
  });

  test('steadiness is counted: weeks with a new page, of the last twelve (week 13 is outside them)', () => {
    const live = [0, 1, 2, 3, 5, 8, 13].flatMap((w) => daysAgo(w * 7 + 1));
    expect(paceOf({ live, planned: 0, now: NOW }).steadyWeeks).toBe(6);
  });
});
