import { expect, test } from 'bun:test';
import { brokenPages, stopwatch } from './broken.testing';
import { onePass, wordsOn } from './onepass';

const pieces = (html: string) => [...onePass(html)].map((p) => (p.is === 'words' ? html.slice(p.from, p.to) : `${p.is === 'open' ? '+' : '-'}${p.tag}`));

test('a page in pieces: its words and its tags, and nothing it does not show', () => {
  expect(pieces('<!doctype html><title>A &amp; <b></title><p class="[&>svg]:size-4" title=\'>\'>Hi<br/> you<!-- <p>old</p> --></p><script>"<p>no</p>"</script><svg><text>no</text></svg>bye')).toEqual(['+title', 'A &amp; <b>', '-title', '+p', 'Hi', '+br', ' you', '-p', '+script', '-script', '+svg', '-svg', 'bye']);
  expect(pieces('1 < 2 <3')).toEqual(['1 < 2 <3']);
  expect(pieces('<P>a</P >b')).toEqual(['+p', 'a', '-p', 'b']);
  expect(pieces('')).toEqual([]);
});

test('a broken page still gives what can be read', () => {
  expect(pieces('<svg><p>a')).toEqual(['+svg', '+p', 'a']); // the drawing never ends
  expect(pieces('<p class="x>a</p><i>b</i>')).toEqual(['+p', 'a', '-p', '+i', 'b', '-i']); // the value never does
  expect(pieces('a<!-- b')).toEqual(['a']);
  expect(pieces('a<p')).toEqual(['a']);
});

test('words are counted as a person would', () => {
  expect(wordsOn('<html><head><title>Not me</title></head><body class="x"><h1>Get paid</h1><p>in a <b>minute</b>.</p><script>not me</script></body></html>')).toBe(6);
  expect(wordsOn('plain words')).toBe(2);
});

test('whatever a page is like, it is gone over once', () => {
  const slow: string[] = [];
  for (const [how, page] of Object.entries(brokenPages(1_000_000))) {
    const took = stopwatch();
    wordsOn(page);
    const ms = took();
    if (ms > 1500) slow.push(`${how}: ${Math.round(ms)} ms`);
  }
  expect(slow).toEqual([]);
}, 60_000);
