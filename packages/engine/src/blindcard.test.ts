import { expect, test } from 'bun:test';
import type { BlindResult, PageCount } from './blind';
import { blindCard, shortAddress } from './blindcard';

const page = (n: number, url: string, parts: number[], yours = false): PageCount => ({ page: n, url, yours, parts, by: parts.map(Boolean), picked: parts.filter(Boolean).length, share: parts.reduce((a, b) => a + b, 0) / parts.length, line: '', lineIn: 0 });
const result = (pages: PageCount[]): BlindResult => ({ question: 'is <b>this</b> & "that" safe', rounds: 2, pages, you: pages.find((p) => p.yours) ?? null, best: pages.find((p) => !p.yours) ?? null });
const before = result([page(1, 'https://a.com/x', [1, 1]), page(0, 'https://mine.com', [0, 0], true)]);
const after = result([page(0, 'https://mine.com', [0.5, 0.5], true), page(1, 'https://a.com/x', [0.5, 0.5])]);

test('a row for each page, a dot for each round, and a page’s words can’t become part of the picture', () => {
  const svg = blindCard(before);
  expect(svg.match(/<circle /g)).toHaveLength(4);
  expect(svg.match(/class="on"/g)).toHaveLength(2);
  expect(svg).toContain('is &lt;b&gt;this&lt;/b&gt; &amp; &quot;that&quot; safe');
  expect(svg).not.toContain('<b>');
});

test('before stands right under you', () => {
  const names = [...blindCard(before, after).matchAll(/class="(?:mine|name)">([^<]+)/g)].map((m) => m[1]).filter((x) => !/ of /.test(x!));
  expect(names).toEqual(['mine.com', 'yours, before', 'a.com']);
});

test('your page is in the picture however far down it stands', () => {
  const many = Array.from({ length: 9 }, (_, i) => page(i + 1, `https://s${i}.com`, [1, 1]));
  expect(blindCard(result([...many, page(0, 'https://mine.com', [0, 0], true)]))).toContain('mine.com');
});

test('a result that was saved and read again has your page in it once', () => {
  // It stood there twice, on top and at the end: after JSON `you` is a copy of the page, not the page (26 December 2026).
  const read = JSON.parse(JSON.stringify([before, after])) as [typeof before, typeof after];
  expect(blindCard(...read)).toBe(blindCard(before, after));
});

test('two pages of one site are told apart by their path', () => {
  const all = ['https://www.a.com/x', 'https://a.com/y/', 'https://b.com/z'];
  expect(all.map((u) => shortAddress(u, all))).toEqual(['a.com/x', 'a.com/y', 'b.com']);
  expect(shortAddress('draft.md')).toBe('draft.md');
});
