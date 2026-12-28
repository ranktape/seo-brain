import { expect, test } from 'bun:test';
import { crawl } from './crawl';
import type { Fetcher } from './http';

test('whoever waits is let in between two pages of a site', async () => {
  const paths = ['/', '/a', '/b', '/c', '/d', '/e', '/f', '/g'];
  const html = `<html><head><title>A</title></head><body>${paths.map((p) => `<a href="${p}">${p}</a>`).join('')}</body></html>`;
  // Every page is there at once, as they are when a fast site answers six at a time.
  const fetcher: Fetcher = async (url) => {
    const there = paths.includes(new URL(url).pathname);
    return { status: there ? 200 : 404, url, headers: new Headers({ 'content-type': 'text/html' }), text: there ? html : '', ms: 1, redirected: false };
  };
  let turns = 0;
  let on = true;
  const others = () => {
    turns++;
    if (on) setImmediate(others);
  };
  setImmediate(others);
  const readAt: number[] = [];
  const out = await crawl({ url: 'https://a.example/', fetcher, maxPages: 8, onProgress: (e) => e.step === 'Reading your pages' && e.done && readAt.push(turns) });
  on = false;
  expect(out.pages.length).toBe(8);
  expect(readAt.length).toBeGreaterThanOrEqual(7);
  expect(new Set(readAt).size).toBe(readAt.length);
});
