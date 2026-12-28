import { describe, expect, test } from 'bun:test';
import { runTest, type Fetcher, type FetchResult, type Note } from './index';
import { doorsNote, homeNote, nameNote, pagesNote, rivalsNote, searchesNote, wordsNote } from './notes';
import { BOTS, type BotProbe } from './probes';
import { makeSuggester } from './suggest';
import type { Crawl } from './crawl';
import type { Keyword, PageFacts, Rival, SpellingResult } from './types';

const page = (o: Partial<PageFacts> = {}): PageFacts => ({ h1: ['Invoices that get paid'], title: 'Acme: invoices that get paid', robots: '', xRobots: '', ms: 420, words: 812, text: '', ...o }) as PageFacts;
const listed = (...urls: string[]): Crawl['sitemap'] => ({ found: urls.length > 0, urls, sources: [], errors: [], lastmods: new Map(), compressed: false });
const crawled = (o: Partial<Crawl> = {}): Crawl =>
  ({ home: page(), homeStatus: 200, homeError: '', homeHtml: '', challenged: false, pages: [page()], broken: [], sitemap: listed('https://acme.test/'), ...o }) as unknown as Crawl;
const probe = (o: Partial<BotProbe> = {}): BotProbe[] => BOTS.map((bot) => ({ bot, allowed: true, status: bot.ua ? 200 : null, refused: false, thin: false, ...o }));

describe('what a finding says', () => {
  test('the home page: opened, not opened, a wall, hidden, no heading', () => {
    expect(homeNote(crawled())).toEqual({ id: 'home', tone: 'good', says: 'Your home page opened in 0.4 seconds. Your headline:', seen: ['Invoices that get paid'] });
    expect(homeNote(crawled({ home: page({ ms: 1000 }) })).says).toStartWith('Your home page opened in 1 second.');
    expect(homeNote(crawled({ home: null, homeStatus: 500 }))).toMatchObject({ tone: 'gap', says: 'Your home page answers with an error (500).' });
    expect(homeNote(crawled({ home: null, homeStatus: 0, homeError: 'Timed out' }))).toMatchObject({ tone: 'gap', says: 'Your home page did not open for us.', seen: ['Timed out'] });
    expect(homeNote(crawled({ challenged: true, homeStatus: 403 }))).toMatchObject({ tone: 'gap', says: expect.stringContaining('A security check answered') });
    expect(homeNote(crawled({ home: page({ robots: 'noindex, nofollow' }) }))).toMatchObject({ tone: 'gap', says: 'Your home page tells Google not to list it.' });
    expect(homeNote(crawled({ home: page({ h1: [' '] }) }))).toMatchObject({ tone: 'gap', seen: ['Acme: invoices that get paid'] });
  });

  test('a page built only by JavaScript is called out, at the same bar as the finished report', () => {
    expect(wordsNote(crawled({ home: page({ words: 1 }) }))).toMatchObject({ tone: 'gap', says: 'Without JavaScript your home page has 1 word. That is all most AI readers get.' });
    expect(wordsNote(crawled({ home: page({ words: 1240 }) }))).toMatchObject({ tone: 'good', says: 'AI readers get 1,240 words from your home page.' });
    expect(wordsNote(crawled({ home: null }))).toBeNull();
  });

  test('pages: dead links first, then a missing sitemap, then all well', () => {
    const broken = [{ url: 'https://acme.test/old', status: 404, from: '', text: '' }, { url: 'https://acme.test/old?x=1', status: 404, from: '', text: '' }];
    expect(pagesNote(crawled({ broken }))).toMatchObject({ tone: 'gap', says: '1 link on your site leads nowhere.', seen: ['/old'] });
    expect(pagesNote(crawled({ sitemap: listed() }))).toMatchObject({ tone: 'gap', says: 'We read 1 page. There is no sitemap, so Google has no list of them.' });
    expect(pagesNote(crawled())).toMatchObject({ tone: 'good', says: 'Your sitemap lists 1 page. We read 1 and found no dead links.' });
  });

  test('doors: "can open your site" is only said when every one of them really got in', () => {
    expect(doorsNote(probe())).toMatchObject({ tone: 'good', says: 'Google, Bing, ChatGPT, Claude and Perplexity can all open your site.' });
    const shut = probe().map((b) => (b.bot.token === 'OAI-SearchBot' ? { ...b, allowed: false } : b));
    expect(doorsNote(shut)).toMatchObject({ tone: 'gap', says: '1 of 11 search and AI readers are kept out.', seen: ['ChatGPT search'] });
    expect(doorsNote(probe().map((b) => (b.bot.token === 'Googlebot' ? { ...b, status: null } : b)))).toMatchObject({ tone: 'fact', says: '10 of 11 search and AI readers got in. The rest got no clear answer.' });
    // A reader that only trains is the owner's own choice: keeping it out is no gap.
    expect(doorsNote(probe().map((b) => (b.bot.purpose === 'training' ? { ...b, allowed: false } : b)))).toMatchObject({ tone: 'good' });
    expect(doorsNote(null)).toBeNull();
  });

  const spelling = (o: Partial<SpellingResult>): SpellingResult => ({ typed: 'clipten', how: '', likely: 1, suggested: {}, reachesYou: false, leadsTo: '', rank: null, topResult: '', ...o });
  test('the name: known, sent elsewhere, unknown, and silent when no search box answered', () => {
    expect(nameNote('Acme', spelling({ typed: 'acme', reachesYou: true, suggested: { google: ['acme login', 'acmeology'], bing: ['acme'] } }))).toMatchObject({ tone: 'good', seen: ['acme login', 'acme'] });
    expect(nameNote('ClipTen', spelling({ leadsTo: 'leptin', suggested: { google: ['leptin'] } }))).toMatchObject({ tone: 'gap', says: 'Type “clipten” and search boxes offer “leptin” instead.' });
    expect(nameNote('ClipTen', spelling({ suggested: { google: [] } }))).toMatchObject({ tone: 'fact' });
    expect(nameNote('ClipTen', spelling({}))).toBeNull();
    expect(nameNote('ClipTen', null)).toBeNull();
  });

  const word = (text: string, o: Partial<Keyword> = {}): Keyword => ({ text, demand: 50, fit: 1, intent: 'other', engines: ['google'], page: '', suggestPage: '/x', reach: 'wide', ...o });
  test('searches: counted like the report, the most wanted missing ones first', () => {
    const keywords = [word('invoice app', { page: '/' }), word('free invoice app', { demand: 90 }), word('invoice app for ipad', { demand: 95 }), word('acme login', { intent: 'brand' }), word('invoice clipart', { fit: 0.4 })];
    expect(searchesNote({ keywords })).toEqual({ id: 'searches', tone: 'gap', says: '3 real searches fit you. You have a page for 1. Still missing:', seen: ['invoice app for ipad', 'free invoice app'] });
    expect(searchesNote({ keywords: [word('invoice app')] })?.says).toBe('1 real search fits you, and no page of yours answers it yet:');
    expect(searchesNote({ keywords: [word('invoice app', { page: '/' })] })).toMatchObject({ tone: 'good' });
    expect(searchesNote({ keywords: [] })).toBeNull();
  });

  test('rivals: only the ones with a page to point at', () => {
    const rival = (name: string, from: Rival['from'], reached = true) => ({ name, from, reached }) as Rival;
    expect(rivalsNote({ rivals: [rival('Ditto', 'site'), rival('Maccy', 'site', false), rival('Guess', 'suggest')] })?.says).toBe('Your own pages compare you with Ditto and Maccy.');
    expect(rivalsNote({ rivals: ['A', 'B', 'C', 'D', 'E'].map((n) => rival(n, 'search')) })?.says).toBe('Next to you in search results: A, B and 3 more.');
    expect(rivalsNote({ rivals: [rival('Guess', 'suggest')] })).toBeNull();
  });
});

/** A small pretend internet: one site, and search boxes that take their time. */
function internet(o: { boxMs?: number; robots?: string } = {}): { fetcher: Fetcher; asked: string[] } {
  const asked: string[] = [];
  const html = (body: string, status = 200) => ({ status, body, type: 'text/html' });
  const words = 'Send an invoice in a minute and get paid by card. '.repeat(12);
  const site: Record<string, { status: number; body: string; type: string }> = {
    '/': html(`<html><head><title>Acme: invoice app for freelancers</title></head><body><h1>Invoices that get paid</h1><p>The invoice app for freelancers. ${words}</p><a href="/pricing">Pricing</a><a href="/account">Account</a><a href="/gone">Old page</a></body></html>`),
    '/pricing': html(`<html><head><title>Acme pricing</title></head><body><h1>Pricing</h1><p>${words}</p></body></html>`),
    '/account': html('Sign in first', 401),
    '/robots.txt': { status: 200, body: o.robots ?? 'User-agent: *\nAllow: /\nSitemap: https://acme.test/sitemap.xml', type: 'text/plain' },
    '/sitemap.xml': { status: 200, body: '<?xml version="1.0"?><urlset><url><loc>https://acme.test/</loc></url><url><loc>https://acme.test/pricing</loc></url></urlset>', type: 'application/xml' },
  };
  const fetcher: Fetcher = async (url): Promise<FetchResult> => {
    asked.push(url);
    const u = new URL(url);
    const answer = (status: number, text: string, type: string): FetchResult => ({ status, url, headers: new Headers({ 'content-type': type }), text, ms: 40, redirected: false });
    if (/suggestqueries|osjson|duckduckgo/.test(url)) {
      await Bun.sleep(o.boxMs ?? 0);
      const q = u.searchParams.get('q') ?? u.searchParams.get('query') ?? '';
      return answer(200, JSON.stringify([q, q === 'acme' ? ['acme invoice', 'acme corporation'] : [`${q} free`, `${q} online`]]), 'application/json');
    }
    if (u.host !== 'acme.test' || u.protocol !== 'https:') return { ...answer(0, '', ''), error: 'no such site' };
    const hit = site[u.pathname];
    return hit ? answer(hit.status, hit.body, hit.type) : answer(404, '<html><body>Not found</body></html>', 'text/html');
  };
  return { fetcher, asked };
}

describe('findings arrive while the test runs', () => {
  test('each one the moment it is known: the doors never wait for slow search boxes', async () => {
    const { fetcher } = internet({ boxMs: 25 });
    const came: Array<{ note: Note; at: number }> = [];
    const t0 = performance.now();
    const report = await runTest({ url: 'https://acme.test', fetcher, pauseMs: 0, onProgress: (e) => e.note && came.push({ note: e.note, at: performance.now() - t0 }) });
    const total = performance.now() - t0;
    const at = (id: Note['id']) => came.find((c) => c.note.id === id)!.at;
    expect(came.map((c) => c.note.id).slice(0, 2)).toEqual(['home', 'words']);
    // The searches take many questions, one after another. Everything about the site itself is out long before.
    for (const id of ['home', 'words', 'pages', 'doors', 'name', 'kind'] as const) expect(at(id)).toBeLessThan(at('searches'));
    expect(at('doors')).toBeLessThan(total / 2);
    // And the report keeps them, in the order they came.
    expect(report.notes).toEqual(came.map((c) => c.note));
  });

  test('a big site: who can open it and what its name leads to are out before its pages are read', async () => {
    const { fetcher } = internet();
    const slowPages: Fetcher = async (url, opts) => {
      if (/acme\.test\/(pricing|account|gone)/.test(url)) await Bun.sleep(120);
      return fetcher(url, opts);
    };
    const report = await runTest({ url: 'https://acme.test', fetcher: slowPages, pauseMs: 0 });
    const order = report.notes!.map((n) => n.id);
    expect(order.indexOf('doors')).toBeLessThan(order.indexOf('pages'));
    expect(order.indexOf('name')).toBeLessThan(order.indexOf('pages'));
  });

  test('the site is never asked as a crawler while its pages are being read: our own rush must not look like a refusal', async () => {
    const { fetcher } = internet();
    let walking = 0;
    let both = false;
    const watched: Fetcher = async (url, opts) => {
      const asBot = /GPTBot|Googlebot|bingbot|SearchBot|ClaudeBot|Perplexity/.test(opts?.headers?.['User-Agent'] ?? '');
      const page = /acme\.test\/(pricing|account|gone)/.test(url);
      if (asBot && walking) both = true;
      if (page) walking++;
      await Bun.sleep(5);
      const r = await fetcher(url, opts);
      if (page) walking--;
      return r;
    };
    await runTest({ url: 'https://acme.test', fetcher: watched, pauseMs: 0, noSearch: true });
    expect(both).toBe(false);
  });

  test('they say what the finished report says', async () => {
    const { fetcher } = internet();
    const report = await runTest({ url: 'https://acme.test', fetcher, pauseMs: 0 });
    const note = (id: Note['id']) => report.notes!.find((n) => n.id === id)!;
    const check = (id: string) => report.checks.find((c) => c.id === id)!;
    expect(note('home').seen).toEqual(['Invoices that get paid']);
    expect(check('no-js').title).toContain(`${note('words').says.match(/\d+/)![0]} words`);
    // "/gone" is a dead link; "/account" asks for a sign-in, and that is not one.
    expect(note('pages')).toMatchObject({ tone: 'gap', says: '1 link on your site leads nowhere.', seen: ['/gone'] });
    expect(check('broken-links').title).toBe('1 link on your site is broken');
    const [fits, have] = note('searches').says.match(/\d+/g)!;
    expect(check('coverage').title).toBe(`You have a page for ${have} of ${fits} real searches that fit you`);
  });

  test('a reader robots.txt keeps out is said in both places', async () => {
    const { fetcher } = internet({ robots: 'User-agent: OAI-SearchBot\nDisallow: /' });
    const report = await runTest({ url: 'https://acme.test', fetcher, pauseMs: 0, noSearch: true });
    expect(report.notes!.find((n) => n.id === 'doors')).toMatchObject({ tone: 'gap', seen: ['ChatGPT search'] });
    expect(report.checks.find((c) => c.id === 'ai-robots')!.title).toContain('ChatGPT search');
    // Nothing was asked of search boxes, so nothing is claimed about them.
    expect(report.notes!.some((n) => n.id === 'name' || n.id === 'searches')).toBe(false);
  });

  test('a site that does not open is told so at once, and no more is claimed', async () => {
    const down: Fetcher = async (url) => ({ status: 0, url, headers: new Headers(), text: '', ms: 5, redirected: false, error: 'Timed out' });
    const report = await runTest({ url: 'https://acme.test', fetcher: down, pauseMs: 0, noSearch: true });
    expect(report.notes).toEqual([{ id: 'home', tone: 'gap', says: 'Your home page did not open for us.', seen: ['Timed out'] }]);
  });

  test('what people search is looked up while the links are still being checked, not after', async () => {
    const { fetcher } = internet();
    let lastLink = 0;
    const slowLinks: Fetcher = async (url, opts) => {
      if (opts?.method !== 'HEAD') return fetcher(url, opts);
      await Bun.sleep(150);
      lastLink = performance.now();
      return fetcher(url, opts);
    };
    let kind = 0;
    // One page is read, so its three links are only checked.
    await runTest({ url: 'https://acme.test', fetcher: slowLinks, maxPages: 1, pauseMs: 0, onProgress: (e) => e.note?.id === 'kind' && (kind = performance.now()) });
    expect(lastLink).toBeGreaterThan(0);
    expect(kind).toBeGreaterThan(0);
    expect(kind).toBeLessThan(lastLink);
  });

  test('a search box that says nothing is left alone, and the others are still asked', async () => {
    const asked: string[] = [];
    const web: Fetcher = async (url) => {
      asked.push(url);
      const up = url.includes('google');
      return { status: up ? 200 : 0, url, headers: new Headers(), text: up ? '["q",["q one"]]' : '', ms: 1, redirected: false };
    };
    const suggest = makeSuggester(web, { delayMs: 0 });
    for (const q of ['a', 'b', 'c', 'd']) expect(await suggest(q, 'bing')).toBeNull();
    // Two silences cost two waits, not four.
    expect(asked.length).toBe(2);
    expect(await suggest('a', 'google')).toEqual(['q one']);
  });

  test('each search engine is asked one question at a time', async () => {
    const going = new Map<string, number>();
    let most = 0;
    const { fetcher } = internet({ boxMs: 3 });
    const counted: Fetcher = async (url, opts) => {
      const box = /suggestqueries|bing\.com|duckduckgo/.exec(url)?.[0];
      if (!box) return fetcher(url, opts);
      going.set(box, (going.get(box) ?? 0) + 1);
      most = Math.max(most, going.get(box)!);
      const r = await fetcher(url, opts);
      going.set(box, going.get(box)! - 1);
      return r;
    };
    await runTest({ url: 'https://acme.test', fetcher: counted, pauseMs: 0 });
    expect(most).toBe(1);
  });
});
