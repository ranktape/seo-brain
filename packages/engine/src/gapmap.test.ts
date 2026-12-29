import { describe, expect, test } from 'bun:test';
import { mkdtempSync, rmSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { customerIn, gapsOf, isTyped, openMap, questionsFor, readMap, saidCount, stepOf, STEPS, stepsOf, websitesWith, whatIsTyped, writeMap } from './gapmap';
import { BOX, MADE, tinyMap } from './gapmap.testing';
import { canBeNamed, customerKey, pageKey, rootsOf } from './gapwords';

const map = readMap(tinyMap());

describe('how many websites have made a page', () => {
  test('every page comes out as it went in, said as "at least"', () => {
    for (const [search, n] of Object.entries(MADE)) expect(websitesWith(map, search)).toBe(STEPS[stepOf(n)]!);
    expect([0, 3, 7, 8, 130, 4000].map((n) => saidCount(n && STEPS[stepOf(n)]!))).toEqual(['0–2', '3', '7', '8+', '120+', '1,500+']);
  });
  test('in any wording: order, endings, "best", "free", a year and "software" change nothing', () => {
    for (const s of ['the 10 best invoicing apps for freelancers in 2026', 'freelancer invoice software', 'free online invoicing tool for a freelancer']) expect(websitesWith(map, s)).toBe(120);
    expect(websitesWith(map, 'dental practice crm')).toBe(40);
  });
  test('a page that isn’t there has two websites at the most', () => expect(websitesWith(map, 'invoicing app for couples')).toBe(0));
  test('a word it never met, or a sentence, is not known: never a zero', () => {
    expect(websitesWith(map, 'invoicing app for zyxwans')).toBeNull();
    expect(websitesWith(map, 'invoicing vets dentist couple teen roofer')).toBeNull();
    expect(websitesWith(map, 'invoicing app for a dentist couple with a teen and a tax client')).toBeNull();
    expect(websitesWith(map, 'best free app')).toBeNull();
    expect(saidCount(null)).toBe('?');
  });

  test('many pages, in many blocks: all found, and one that isn’t there is taken for one that is less than once in 200', () => {
    const all = Array.from({ length: 20_000 }, (_, i) => i * 1009 + (i % 7));
    const m = readMap(writeMap({ crawl: 'x', read: 1, bits: 25, places: all, steps: all.map((_, i) => i % 16) }));
    expect(m.start.length).toBe(65);
    let wrong = 0;
    for (let i = 0; i < 4000; i++) if (websitesWith({ ...m }, `x${i}y`) !== null) wrong++;
    expect(wrong).toBeLessThan(20);
  });

  test('from the disk it says the same, and a file that is cut off or no map says so', () => {
    const dir = mkdtempSync(join(tmpdir(), 'map-'));
    const at = join(dir, 'web.map');
    const file = tinyMap();
    writeFileSync(at, file);
    const disk = openMap(at);
    for (const s of [...Object.keys(MADE), 'invoicing app for couples', 'zyxwans']) expect(websitesWith(disk, s)).toBe(websitesWith(map, s));
    disk.close();
    writeFileSync(at, file.subarray(0, file.length - 9));
    expect(() => openMap(at)).toThrow(/cut off/);
    expect(() => readMap(file.subarray(0, file.length - 9))).toThrow(/cut off/);
    writeFileSync(at, '<html>Not found</html>');
    expect(() => openMap(at)).toThrow(/not a map/);
    rmSync(dir, { recursive: true });
  });
});

describe('what people type', () => {
  const typed = whatIsTyped('invoicing app', new Map(Object.entries(BOX)));
  const of = (s: string) => typed.find((t) => t.search === s)?.often;

  test('thirty questions, the most telling first', () => {
    expect(questionsFor('crm').slice(0, 3)).toEqual(['crm for', 'crm for a', 'crm for b']);
    expect(questionsFor('crm')).toHaveLength(30);
  });
  test('the sooner Google names it, the more it is typed', () => {
    expect(typed[0]).toEqual({ search: 'invoicing app for freelancers', often: 3 });
    expect(of('invoicing app for dentists')).toBe(2);
    expect(of('free invoicing app without watermark')).toBe(2);
    // Not what was asked ("for x…"): last.
    expect(typed.at(-1)).toEqual({ search: 'invoicing app xero', often: 1 });
  });
  test('one page is named once, in the plainest of the ways it is typed', () => {
    expect(of('invoicing app for contractors')).toBe(3);
    expect(typed.filter((t) => /contractors/.test(t.search))).toHaveLength(1);
    expect(typed.filter((t) => /dent/.test(t.search))).toHaveLength(1);
  });
  test('left out: a phone, a place to look for it, a download, another product, another thing', () => {
    const said = typed.map((t) => t.search).join('|');
    for (const not of ['iphone', 'reddit', 'download', 'zoho', 'crm']) expect(said).not.toContain(not);
  });
  test('one keyword is asked the way it is typed: before its last part, at its first letter, whole', () => {
    expect(stepsOf('CRM for dog trainers')).toEqual([{ ask: 'crm for', often: 3 }, { ask: 'crm for d', often: 2 }, { ask: 'crm for dog trainers', often: 1 }]);
    expect(stepsOf('late fee calculator').map((s) => s.ask)).toEqual(['late fee', 'late fee c', 'late fee calculator']);
    expect(stepsOf('crm')).toEqual([{ ask: 'crm', often: 1 }]);
  });
  test('typed: the same page in other words. Not typed: more words, other words', () => {
    expect(isTyped('invoicing app for dentists', ['dental invoice software'])).toBe(true);
    expect(isTyped('invoicing app for dentists', ['invoice app for dentists free'])).toBe(true);
    expect(isTyped('invoicing app for dentists', ['invoicing app for contractors', 'invoicing app for dentists in texas'])).toBe(false);
    expect(isTyped('invoicing app for dentists', [])).toBe(false);
  });
});

describe('the gaps', () => {
  const typed = whatIsTyped('invoicing app', new Map(Object.entries(BOX)));
  const g = gapsOf(map, typed);
  test('typed and made by few, apart from typed and made by many', () => {
    expect(g.open.map((x) => [x.search, x.sites])).toEqual([['invoicing app for couples', 0], ['best invoice app for vets', 3], ['invoicing app for dentists', 0], ['free invoicing app without watermark', 0]]);
    expect(g.crowded.map((x) => [x.search, x.sites])).toEqual([['invoicing app for contractors', 40], ['invoicing app for freelancers', 120]]);
    expect(g.unknown.map((x) => x.search)).toEqual(['invoicing app xero']);
  });
  test('a page the owner has already isn’t named, whatever it calls them', () => expect(gapsOf(map, typed, { has: ['dentists'] }).open.map((x) => x.search).join()).not.toMatch(/dent/));
  test('what nobody types is told apart; what wasn’t asked isn’t called untyped', () => {
    const c = gapsOf(map, [{ search: 'invoicing app for teens', often: 0 }, { search: 'invoicing app for couples', often: null }]);
    expect(c.untyped.map((x) => x.search)).toEqual(['invoicing app for teens']);
    expect(c.open.map((x) => x.search)).toEqual(['invoicing app for couples']);
  });
  test('a narrower one goes under the wider one, when both are open', () => {
    const t = ['invoicing app for vets', 'invoicing app for vets with a dog', 'invoicing app for couples'].map((search) => ({ search, often: 2 as const }));
    const f = gapsOf(map, t, { fold: true });
    expect(f.open.map((x) => [x.search, x.also])).toEqual([['invoicing app for vets', ['invoicing app for vets with a dog']], ['invoicing app for couples', undefined]]);
    // Under a crowded one it stands by itself: that is the way in.
    expect(gapsOf(map, [{ search: 'invoicing app for freelancers', often: 3 }, { search: 'invoicing app for freelancers without watermark', often: 2 }], { fold: true }).open).toHaveLength(1);
  });
});

describe('its words', () => {
  test('one customer under many names is one', () => {
    const same = (...names: string[]) => {
      expect(new Set(names.map((n) => customerKey(rootsOf(n)))).size).toBe(1);
      expect(new Set(names.map((n) => pageKey(`crm for ${n}`).join(' '))).size).toBe(1);
    };
    same('dentists', 'a dentist', 'dental practices', 'dental clinics', 'the dental office');
    same('law firms', 'lawyers', 'attorneys');
    same('small businesses', 'local businesses', 'small business owners');
    same('plastic surgeons', 'plastic surgery clinics');
    same('real estate agents', 'realtors');
    same('non-profits', 'nonprofits', 'charities');
  });
  test('and different ones stay apart', () => {
    const names = ['teachers', 'schools', 'dentists', 'doctors', 'wedding photographers', 'photographers', 'marketing agencies', 'startups', 'women over 60'];
    expect(new Set(names.map((n) => customerKey(rootsOf(n)))).size).toBe(names.length);
    expect(new Set(names.map((n) => pageKey(`crm for ${n}`).join(' '))).size).toBe(names.length);
  });
  test('nobody in particular is no customer', () => {
    for (const n of ['you', 'everyone', 'sale', 'your home', '2026']) expect(customerKey(rootsOf(n))).toBe('');
  });
  test('words nobody could write a page for are never named, and neither is misery', () => {
    const named = (n: string) => canBeNamed(customerKey(rootsOf(n)));
    expect(['growth', 'all occasions', 'better results', 'sale in texas', 'gun owners', 'rape victims', 'everyone else'].filter(named)).toEqual([]);
    expect(['dentists', 'hot sleepers', 'small spaces', 'anxiety', 'marketing agencies', 'india'].filter((n) => !named(n))).toEqual([]);
  });
});

test('the customer a page is for stands in its address', () => {
  expect(customerIn('https://acme.example/for/dentists')).toBe('dentists');
  expect(customerIn('https://acme.example/blog/invoicing-app-for-dog-walkers/')).toBe('dog walkers');
  expect(customerIn('https://acme.example/industries/law-firms')).toBe('law firms');
  expect(customerIn('https://acme.example/pricing')).toBeNull();
});
