import { afterEach, describe, expect, test } from 'bun:test';
import { roadCommand, roadLines, type Closer, type Road } from './commands/road';
import { parseArgs } from './ui';

const real = { fetch: globalThis.fetch, write: process.stdout.write };
afterEach(() => {
  globalThis.fetch = real.fetch;
  process.stdout.write = real.write;
});

const R: Road = {
  from: 'ycombinator.com', to: 'mine.dev', sure: true, of: 126_131_366, map: 'October to December 2026',
  proof: { url: 'https://news.ycombinator.com/item?id=1', says: '“A post”, 214 points' },
  stops: [{ host: 'ycombinator.com', place: 702, gives: 98_400 }, { host: 'blog.net', place: 24_512, gives: 90 }, { host: 'letter.co', place: 412_300, gives: 30 }, { host: 'mine.dev', place: 31_000_450, gives: 4 }],
};
const C: Closer = { many: 41, beside: ['rival.com'], places: [{ host: 'makers.com', place: 9_000, beside: ['rival.com', 'other.io', 'third.io'], oneIn: 6 }] };
const text = (r: Partial<Road>, c: Closer | null = null) => roadLines({ ...R, ...r }, c).join('\n');

describe('ranktape road', () => {
  test('every website on the way, in order, with the page behind the first step', () => {
    const t = text({});
    expect(t).toContain('3 links from Hacker News to mine.dev');
    expect(t.match(/[●○] .*/g)!.map((l) => l.replace(/ +/g, ' ').trim())).toEqual(['○ Hacker News', '○ blog.net #24,512', '○ letter.co #412,300', '● mine.dev']);
    expect(t).toContain('“A post”, 214 points  https://news.ycombinator.com/item?id=1');
    expect(text({ sure: false })).toContain('3 links at most from');
    expect(text({ stops: [R.stops![0]!, R.stops![3]!] })).toContain('1 link from');
  });

  test('who would make it shorter, and a way to ask when nobody is known', () => {
    const t = text({}, C);
    expect(t).toContain('One link from any of these makes it 2');
    expect(t).toMatch(/makers\.com +1 in 6 +links to rival\.com and other\.io\n/);
    expect(t).toContain('and 40 more');
    expect(t).toContain('not a promise');
    // One in hundreds is the same for everybody, so it isn't said.
    const poor = text({}, { ...C, places: [{ ...C.places[0]!, oneIn: 211 }] });
    expect(poor).toMatch(/makers\.com +links to rival\.com/);
    expect(poor).not.toContain('1 in');
    expect(text({}, { places: [], many: 0, beside: [] })).toContain('--like rival.com');
  });

  test('no road is said with its reason, and never as a number', () => {
    expect(text({ stops: null, none: 'nobody' })).toContain('The first link is the first road');
    expect(text({ stops: null, none: 'to' })).toContain('Nobody on the map of 126 million websites');
    expect(text({ stops: null, none: 'from', from: 'x.example' })).toContain("hasn't met x.example");
    expect(text({ stops: null, none: 'nobody' })).not.toMatch(/undefined|NaN|null/);
  });

  test('asks for bare names, and for a shorter road only where there is one', async () => {
    const asked: string[] = [];
    let out = '';
    process.stdout.write = ((s: string) => ((out += s), true)) as never;
    globalThis.fetch = (async (url: string) => (asked.push(url), Response.json(url.includes('/closer') ? C : R))) as unknown as typeof fetch;
    await roadCommand(parseArgs(['https://www.mine.dev/blog', '--like', 'https://rival.com/x, other.io', '--json']));
    expect(asked.map((u) => decodeURIComponent(new URL(u).pathname + new URL(u).search))).toEqual(['/api/road?from=news.ycombinator.com&to=mine.dev', '/api/road/closer?from=news.ycombinator.com&to=mine.dev&like=rival.com,other.io']);
    expect(JSON.parse(out).closer).toEqual(C);
    asked.length = 0;
    globalThis.fetch = (async (url: string) => (asked.push(url), Response.json({ ...R, stops: R.stops!.slice(0, 2) }))) as unknown as typeof fetch;
    await roadCommand(parseArgs(['mine.dev', '--from', 'wikipedia.org', '--json']));
    expect(asked).toHaveLength(1);
  });
});
