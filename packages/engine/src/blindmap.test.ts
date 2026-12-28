import { expect, test } from 'bun:test';
import { mapCard } from './blindcard';
import { apart, matchPrompt, movedSince, nextOnMap, pageFor, readMatches, summed, type MapRow } from './blindmap';

const page = (path: string, title: string, markdown: string) => ({ url: `https://shop.example${path}`, title, markdown });
const PAGES = [
  page('/', 'Mira Weddings', '# Moments\n\nWe photograph weddings in Leeds and tell the story of your day from the first look to the last dance.'),
  page('/prices/', 'Wedding photographer cost in Leeds', '# What it costs\n\nEight hours are £1,900. A second photographer is £350 more, and an album is £280.'),
  page('/versus-films/', 'Photos or film?', '# Photos or film?\n\nA wedding photographer costs less than a film. The cost of a film starts at £2,400, a photographer at £1,900, so the cost decides for most.'),
];

test('the page whose name says it stands before the page that only mentions it', () => {
  expect(pageFor('how much does a wedding photographer cost', PAGES)).toBe(1);
  expect(pageFor('wedding film or photos', PAGES)).toBe(2);
});
test('no page speaks about it: none, not the least bad one', () => {
  expect(pageFor('how to repair a gearbox', PAGES)).toBeNull();
  expect(pageFor('passport photo booth near the station', PAGES)).toBeNull();
});

test('the matches are read however they are written, and what is not there stays unknown', () => {
  expect(readMatches('1: /prices/\n2. none\n**3**: `/versus-films`.\n4: /not-a-page/\n', 5, PAGES)).toEqual([1, null, 2, undefined, undefined]);
  expect(readMatches('1. how much / what does it cost: https://shop.example/prices/\n2: /', 2, PAGES)).toEqual([1, 0]);
  expect(readMatches('I think the first one.', 2, PAGES)).toEqual([undefined, undefined]);
  const prompt = matchPrompt(['how much'], PAGES);
  expect(prompt).toContain('/prices/  Wedding photographer cost in Leeds: Eight hours are £1,900.');
  expect(prompt).toContain('1. how much');
});

test('one need, asked twice, is one question', () => {
  expect(apart(['wedding photographer cost', 'cost of a wedding photographer', 'photo or film'])).toEqual(['wedding photographer cost', 'photo or film']);
});

const row = (question: string, path: string | null, by: number[], share = 0, best = 0.2): MapRow => ({ question, page: path && `https://shop.example${path}`, by: by.map(Boolean), picked: by.filter(Boolean).length, rounds: by.length, share, best: path ? { url: 'https://other.example/x', share: best } : null });
const MAP = [row('a', '/', [1, 1, 1], 0.4), row('b', '/prices/', [0, 0, 1], 0.05), row('c', null, []), row('d', '/versus-films/', [0, 0, 0]), { ...row('e', '/', []), failed: 'the search took too long' }];

test('it says what was counted, and leaves out what could not be', () => {
  expect(summed(MAP)).toBe('An AI used it every time for 1 of 4 questions, and 1 has no page yet (1 could not be tested)');
});
test('first the page you have and lose with, then the page nobody has written', () => {
  const next = nextOnMap(MAP);
  expect([next.rewrite?.question, next.write?.question]).toEqual(['b', 'c']);
  // Used every time, but for a line, where another page writes half the answer: still something to win.
  expect(nextOnMap([row('a', '/', [1, 1, 1], 0.05, 0.5)]).rewrite?.question).toBe('a');
  expect(nextOnMap([row('a', '/', [1, 1, 1], 0.4)])).toEqual({ rewrite: null, write: null });
});

test('the picture: a row for each question, a dot for each round, and nothing a page could smuggle in', () => {
  const svg = mapCard('shop.example', [row('is <b>it</b> "safe" & sound', '/x', [1, 0, 1]), row('c', null, [])]);
  expect(svg.match(/<circle /g)).toHaveLength(3);
  expect(svg).toContain('is &lt;b&gt;it&lt;/b&gt; &quot;safe&quot; &amp; sound');
  expect(svg).toContain('no page answers it');
});

test('two maps: a small move is luck, the same move everywhere is not, and another page is no pair', () => {
  const eight = (shares: number[], path = '/x') => shares.map((s, i) => row(`q${i}`, path, [1, 1, 1], s));
  const then = eight([0.1, 0.2, 0.1, 0.2, 0.1, 0.2, 0.1, 0.2]);
  expect(movedSince(then, eight([0.2, 0.1, 0.2, 0.1, 0.1, 0.3, 0.1, 0.1])).luck).toBeGreaterThan(0.5);
  const up = movedSince(then, eight([0.3, 0.4, 0.3, 0.3, 0.2, 0.3, 0.3, 0.4]));
  expect(up.by).toBeCloseTo(0.1625);
  expect(up.luck).toBeCloseTo(2 / 256);
  expect(movedSince(then, eight([0.9, 0.9, 0.9, 0.9, 0.9, 0.9, 0.9, 0.9], '/other'))).toEqual({ by: 0, luck: 1 });
});
