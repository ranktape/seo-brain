import { expect, test } from 'bun:test';
import { reread } from './reread';
import type { Claim } from './rulebook';

const claim = (id: string, url: string, quote: string): Claim => ({ id, says: id, grade: 'A', topic: 'found', source: { url, publisher: 'Test' }, quote, checked: '2026-12-25', expires: '2027-06-25' });

test('each page is opened once, one at a time on its own site, and every rule gets an honest answer', async () => {
  const opened: string[] = [];
  let atOnce = 0;
  let most = 0;
  const claims = [
    claim('stays', 'https://a.example/1', 'a sitemap helps search engines find pages'),
    claim('stays-too', 'https://a.example/1', 'search engines find pages'),
    claim('gone', 'https://a.example/2', 'this sentence was taken off the page'),
    claim('moved', 'https://a.example/old', 'the words went with it to the new place'),
    claim('check', 'https://b.example/', 'a bot check has none of the words in it'),
    claim('down', 'https://c.example/', 'this one never answered us at all'),
  ];
  const r = await reread(
    async (url) => {
      opened.push(url);
      if (url.includes('a.example')) most = Math.max(most, ++atOnce);
      await new Promise((r) => setTimeout(r, 2));
      if (url.includes('a.example')) atOnce--;
      if (url === 'https://a.example/1') return { status: 200, text: '<p>A sitemap <b>helps</b> search engines find pages.</p>', url };
      if (url === 'https://a.example/2') return { status: 200, text: '<p>Something else.</p>', url };
      if (url === 'https://a.example/old') return { status: 200, text: 'The words went with it to the new place.', url: 'https://a.example/new' };
      if (url === 'https://b.example/') return { status: 202, text: 'checking your browser' };
      throw new Error('no answer');
    },
    { claims, pauseMs: 0 },
  );
  expect(opened.sort()).toEqual(['https://a.example/1', 'https://a.example/2', 'https://a.example/old', 'https://b.example/', 'https://c.example/']);
  expect(most).toBe(1);
  expect(r).toEqual([
    { id: 'stays', state: 'found', note: '' },
    { id: 'stays-too', state: 'found', note: '' },
    { id: 'gone', state: 'changed', note: 'the words are gone' },
    { id: 'moved', state: 'found', note: 'moved to https://a.example/new' },
    { id: 'check', state: 'unreachable', note: 'the page answered 202' },
    { id: 'down', state: 'unreachable', note: 'no answer' },
  ]);
});

test('a robot check that answers "200 OK" is not read as the rule being gone', async () => {
  // eCFR did this on 25 December 2026: it sent our reader to unblock.federalregister.gov, which answered 200 with a
  // captcha, and a law that still stands was switched off.
  const claims = [
    claim('sent-away', 'https://law.example/part-465', 'a violation of this part for a business to write'),
    claim('same-place', 'https://shop.example/rules', 'the words that stand on the real page'),
    claim('small-wall', 'https://docs.example/rules', 'the words that stand on the real page'),
    claim('new-home', 'https://www.old.example/rules', 'the words went to a whole new address'),
    claim('really-gone', 'https://www.plain.example/rules', 'this sentence was taken off the page'),
  ];
  const r = await reread(
    async (url) => {
      if (url.includes('law.example')) return { status: 200, text: '<title>Law :: Request Access</title><p>Your request has been flagged as potentially automated.</p>', url: 'https://unblock.register.example/' };
      if (url.includes('shop.example')) return { status: 200, text: '<title>Just a moment...</title><p>Checking.</p>', url };
      if (url.includes('docs.example')) return { status: 200, text: '<title>Docs</title><p>Please complete the CAPTCHA to go on.</p>', url };
      if (url.includes('old.example')) return { status: 200, text: '<p>The words went to a whole new address.</p>', url: 'https://new.example/rules' };
      return { status: 200, text: `<p>${'A long page about something else, with a form that has a captcha in it. '.repeat(40)}</p>`, url: 'https://plain.example/rules' };
    },
    { claims, pauseMs: 0 },
  );
  expect(r).toEqual([
    { id: 'sent-away', state: 'unreachable', note: 'it sent us to unblock.register.example instead' },
    { id: 'same-place', state: 'unreachable', note: 'a robot check answered instead of the page' },
    { id: 'small-wall', state: 'unreachable', note: 'a robot check answered instead of the page' },
    { id: 'new-home', state: 'found', note: 'moved to https://new.example/rules' },
    { id: 'really-gone', state: 'changed', note: 'moved to https://plain.example/rules' },
  ]);
});

test('a site with its own door for programs is read there, and only while the rule is in force', async () => {
  const opened: string[] = [];
  const law = { ...claim('law', 'https://law.example/part-465', 'for a business to write a consumer review'), source: { url: 'https://law.example/part-465', publisher: 'Law', door: { url: 'https://law.example/api?part=465', also: '"ends_on":null' } } };
  const read = (text: string) =>
    reread(
      async (url) => {
        opened.push(url);
        return { status: 200, text, url };
      },
      { claims: [law], pauseMs: 0 },
    );
  // The way eCFR's search door really answers: JSON, with its tags written as codes.
  const answer = (ends: string) => `{"results":[{"starts_on":"2024-10-21","ends_on":${ends},"type":"Section","full_text_excerpt":"part for a business to \\u003cstrong\\u003ewrite a consumer review\\u003c/strong\\u003e, consumer"}]}`;
  expect((await read(answer('null')))[0]).toEqual({ id: 'law', state: 'found', note: '' });
  expect((await read(answer('"2027-03-01"')))[0]).toEqual({ id: 'law', state: 'changed', note: 'the words are there, but no longer in force' });
  expect((await read('{"results":[]}'))[0]).toEqual({ id: 'law', state: 'changed', note: 'the words are gone' });
  expect(new Set(opened)).toEqual(new Set(['https://law.example/api?part=465']));
});
