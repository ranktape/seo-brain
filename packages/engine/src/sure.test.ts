/**
 * Every false claim our test made about fourteen real websites on 28 December 2026, each as a small copy of what was
 * really there. Two halves: what must not be said any more, and the true fault next to it, which still must be.
 */
import { describe, expect, test } from 'bun:test';
import { aiFileFaults } from './aifile';
import { parsePage } from './html';
import type { Fetcher } from './http';
import { runTest } from './index';
import { keywordReport } from './keywords';
import { rivalsReport } from './rivals';
import { meantToBeFound, sameInAnotherLanguage, surelyDead } from './sure';
import { mentionsName } from './text';

type Page = string | { status?: number; type?: string; body?: string; to?: string; robots?: string; headStatus?: number };
const HOME = 'https://site.example';
/** A pretend website. `to` sends on, as fetch follows it: the answer comes from the other address. */
const site = (pages: Record<string, Page>, bots?: (ua: string) => number | null): Fetcher => async (url, o) => {
  const at = new URL(url);
  const ua = String((o?.headers as Record<string, string> | undefined)?.['User-Agent'] ?? '');
  const turned = bots?.(ua);
  if (turned) return { status: turned, url, headers: new Headers({ 'content-type': 'text/html' }), text: 'no', ms: 5, redirected: false };
  let path = at.pathname.replace(/(.)\/$/, '$1');
  let page = pages[path];
  if (typeof page === 'object' && page.to) {
    path = page.to;
    page = pages[path];
  }
  const p = typeof page === 'string' ? { body: page } : page;
  const headers = new Headers({ 'content-type': p?.type ?? 'text/html', ...(p?.robots ? { 'x-robots-tag': p.robots } : {}) });
  const status = p ? (o?.method === 'HEAD' && p.headStatus ? p.headStatus : (p.status ?? 200)) : 404;
  return { status, url: `${at.origin}${path}`, headers, text: p?.body ?? '<html><body><p>Not here</p></body></html>', ms: 5, redirected: path !== at.pathname };
};
const html = (title: string, body: string, head = '') => `<html lang="en"><head><title>${title}</title><meta name="description" content="About ${title}">${head}</head><body><h1>${title}</h1>${body}</body></html>`;
const run = async (pages: Record<string, Page>, bots?: (ua: string) => number | null) => {
  const r = await runTest({ url: HOME, fetcher: site(pages, bots), noSearch: true, maxPages: 20 });
  const get = (id: string) => r.checks.find((c) => c.id === id);
  return { r, get, faults: r.checks.filter((c) => c.status === 'fail' || c.status === 'warn').map((c) => c.id) };
};
const links = (...to: string[]) => to.map((h) => `<a href="${h}">${h.slice(1) || 'home'}</a>`).join(' ');
const sitemap = (...paths: string[]): Page => ({ type: 'application/xml', body: `<urlset>${paths.map((p) => `<url><loc>${HOME}${p}</loc></url>`).join('')}</urlset>` });

describe('pages', () => {
  test('Clipten: terms, contact and refunds kept out of search on purpose are no fault; a hidden product page is', async () => {
    const small = { body: html('Small print', '<p>words</p>', '<meta name="robots" content="noindex">') };
    const ok = await run({ '/': html('Site', links('/terms', '/contact', '/refund-policy')), '/terms': small, '/contact': small, '/refund-policy': small });
    expect(ok.get('noindex')?.status).toBe('pass');
    const bad = await run({ '/': html('Site', links('/compare')), '/compare': { body: html('Compare', '<p>words</p>', '<meta name="robots" content="noindex">') } });
    expect(bad.get('noindex')?.status).toBe('warn');
  });

  test('ShipFast: /index names / as the real page, so nothing is doubled or missing', async () => {
    const same = html('Launch in days', '<p>x</p>', `<link rel="canonical" href="${HOME}/">`);
    const { get } = await run({ '/': same.replace('<p>x</p>', links('/index')), '/index': same, '/sitemap.xml': sitemap('/') });
    expect(get('titles')?.status).toBe('pass');
    expect(get('sitemap-missing')?.status).toBe('pass');
  });

  test('two real pages with one title are still named, and a page left out of the sitemap too', async () => {
    const { get } = await run({ '/': html('Site', links('/a', '/b')), '/a': html('Same', '<p>one</p>'), '/b': html('Same', '<p>two</p>'), '/sitemap.xml': sitemap('/', '/a') });
    expect(get('titles')).toMatchObject({ status: 'warn', title: '2 pages share the same title' });
    expect(get('sitemap-missing')?.evidence?.[0]?.saw).toBe('/b');
  });

  test('Raycast and Rectangle: page 4 of a list, and the same page in Chinese, may share a title', () => {
    const p = (url: string, canonical = '') => ({ url: HOME + url, finalUrl: HOME + url, canonical });
    for (const u of ['/changelog/macos/4', '/blog/page/2', '/blog/category/news', '/login', '/privacy', '/en/terms-of-service', '/legal/dpa']) expect([u, meantToBeFound(p(u))]).toEqual([u, false]);
    for (const u of ['/', '/pricing', '/blog/seo-dead', '/privacy-friendly-analytics-guide', '/support-ticket-software', '/iphone-15', '/contact-form-builder']) expect([u, meantToBeFound(p(u))]).toEqual([u, true]);
    expect(sameInAnotherLanguage(`${HOME}/pro`, `${HOME}/zh-CN/pro`)).toBe(true);
    expect(sameInAnotherLanguage(`${HOME}/pro`, `${HOME}/pricing`)).toBe(false);
  });

  test('Plausible: /docs has a sitemap of its own, and its pages are not missing', async () => {
    const docs = Object.fromEntries(['/docs/a', '/docs/b', '/docs/c'].map((p) => [p, html(`Doc ${p}`, '<p>x</p>')]));
    const pages = { '/': html('Site', links('/docs/a', '/docs/b', '/docs/c')), ...docs, '/sitemap.xml': sitemap('/') };
    expect((await run(pages)).get('sitemap-missing')?.status).toBe('warn');
    expect((await run({ ...pages, '/docs/sitemap.xml': sitemap('/docs/a', '/docs/b', '/docs/c') })).get('sitemap-missing')?.status).toBe('pass');
  });
});

describe('links', () => {
  test("Buttondown, Cal.com and ShipFast: an address our check can't use is not a dead link", async () => {
    for (const [u, s, dead] of [['/cdn-cgi/l/email-protection', 404, false], ['/api/auth/signin', 400, false], ['/api/auth/signin', 404, false], ['/x', 403, false], ['/x', 429, false], ['/x', 404, true], ['/x', 500, true]] as const)
      expect([u, s, surelyDead(HOME + u, s)]).toEqual([u, s, dead]);
    const { get } = await run({ '/': html('Site', links('/cdn-cgi/l/email-protection', '/gone')) });
    expect(get('broken-links')?.evidence?.map((e) => e.saw)).toEqual(['"gone" → /gone → 404']);
  });
});

describe('what the page says of itself', () => {
  test('Tally: a tag with both a name and a property is read by both', () => {
    const p = parsePage('<html><head><meta name="title" property="og:title" content="Forms"><meta name="image" property="og:image" content="/og.jpg"></head><body></body></html>', HOME, { status: 200, ms: 1, xRobots: '', contentType: '', finalUrl: HOME, depth: 0 });
    expect([p.ogTitle, p.ogImage]).toEqual(['Forms', '/og.jpg']);
  });

  test('Raycast: a link to an http page is not an insecure file; a script is', async () => {
    expect((await run({ '/': html('Site', '<a href="http://site.example/new">new</a>') })).get('mixed')).toBeUndefined();
    expect((await run({ '/': html('Site', '<script src="http://site.example/a.js"></script>') })).get('mixed')?.status).toBe('warn');
  });

  test('Carrd: a server that turns away a stranger calling himself Googlebot may be doing it right', async () => {
    const { get, faults } = await run({ '/': html('Site', '<p>x</p>') }, (ua) => (/bot|GPT|Claude|Perplexity/i.test(ua) && !/RankTape/i.test(ua) ? 403 : null));
    expect(get('ai-firewall')?.status).toBe('unknown');
    expect(faults).not.toContain('ai-firewall');
  });

  test('Clipten: other spellings named on purpose are not a second spelling', async () => {
    const said = html('ClipTen', '<p>ClipTen (also written Clip Ten) copies ten things. ClipTen is quick. ClipTen is free.</p>');
    expect((await run({ '/': said })).get('one-spelling')?.status).toBe('pass');
  });

  test('Cal.com and Raycast: a "not found" page that draws itself in the browser is not called a dead end', async () => {
    const drawn = `<html><head>${'<script src="/a.js"></script>'.repeat(4)}</head><body><div id="root"></div></body></html>`;
    const at = (body: string): Fetcher => async (url, o) => (new URL(url).pathname === '/' ? site({ '/': html('Site', '<p>x</p>') })(url, o) : { status: 404, url, headers: new Headers({ 'content-type': 'text/html' }), text: body, ms: 5, redirected: false });
    const seen = async (body: string) => (await runTest({ url: HOME, fetcher: at(body), noSearch: true, maxPages: 2 })).checks.find((c) => c.id === '404-page');
    expect(await seen(drawn)).toBeUndefined();
    expect((await seen('<html><body><h1>404</h1><p>Sorry, this page does not exist here.</p></body></html>'))?.status).toBe('warn');
  });
});

describe('names, searches and competitors', () => {
  test('Cal.com: "cal.com login" is a search for Cal.com', () => {
    expect(mentionsName('cal.com login', 'Cal.com')).toBe(true);
    expect(mentionsName('calculator', 'Cal.com')).toBe(false);
    expect(mentionsName('clipten.com', 'Clipten')).toBe(true);
  });

  const page = (path: string, title: string, body = '') => parsePage(html(title, body), HOME + path, { status: 200, ms: 1, xRobots: '', contentType: 'text/html', finalUrl: HOME + path, depth: 0 });

  test('Clipten: a page we did not open is still a page, and a video game is not a customer', async () => {
    const home = page('/', 'Clipboard manager for Mac and Windows', '<h2>Every copy has a key</h2><p>A clipboard manager with a schedule for clean-ups. Not on Android.</p>');
    const typed = ['clipboard manager and text expander', 'how to use manager clipboard in schedule 1', 'how to use clipboard manager in android', 'clipboard manager meaning', 'clipboard manager vs 2026', 'clipboard manager for windows', 'clipboard manager with sync'];
    const r = await keywordReport({ context: {}, home, pages: [home], brand: 'Clipten', category: 'clipboard manager', suggest: async () => typed, addresses: [`${HOME}/clipboard-manager-and-text-expander`] });
    const got = new Map(r.keywords.map((k) => [k.text, k.page]));
    expect(got.get('clipboard manager and text expander')).toBe('/clipboard-manager-and-text-expander');
    expect(got.has('clipboard manager for windows')).toBe(true);
    for (const bad of ['how to use manager clipboard in schedule 1', 'how to use clipboard manager in android', 'clipboard manager meaning', 'clipboard manager vs 2026']) expect([bad, got.has(bad)]).toEqual([bad, false]);
    expect(r.questions).toEqual([]);
  });

  test('Rectangle: without knowing what the site is, shapes are not competitors', async () => {
    const home = page('/', 'Rectangle');
    const shape: Fetcher = async (url) => ({ status: 200, url, headers: new Headers({ 'content-type': 'text/html' }), text: html(new URL(url).hostname, '<p>We sell cameras from $799</p>'), ms: 5, redirected: false });
    const suggest = async (q: string) => (q.includes('vs') ? ['rectangle vs triangle', 'rectangle vs rhombus'] : []);
    const ask = (category: string) => rivalsReport({ context: {}, brand: 'Rectangle', host: 'site.example', category, pages: [home], suggest, search: null, fetcher: shape } as never);
    expect((await ask('')).rivals).toEqual([]);
    expect((await ask('window manager')).rivals).toEqual([]);
  });
});

describe('the file for AI apps', () => {
  const free = parsePage(html('ClipTen', '<p>ClipTen is free for everyone. Version 1.3.0</p>'), HOME, { status: 200, ms: 1, xRobots: '', contentType: '', finalUrl: HOME, depth: 0 });
  const none = { dead: [], moved: [] };

  test('Clipten: "paid once" on a site that is free, and an old version, are named', () => {
    const faults = aiFileFaults('# ClipTen\n\n- Price: paid once, $19, no subscription.\n- Mac: version 1.2.4 is out.', free, none);
    expect(faults.map((f) => f.what)).toEqual(['price', 'version']);
    expect(faults[1]).toMatchObject({ says: 'Version 1.2.4', really: 'Your site has version 1.3.0' });
  });

  test('the file as it stands today is true, and hears nothing', () => {
    const now = '# ClipTen\n- **Mac: available now.** Version 1.3.0.\n- ClipTen was paid once before December; now it is free for everyone.\n- A Paste alternative without a subscription: Paste costs $3.99 a month, unlike ClipTen.\n- If you have an older snapshot saying "version 1.1.0", it is out of date.';
    // resend.com, 28 December 2026: free to start, and a part you can add costs money. Both are true.
    expect(aiFileFaults('Senders on the Scale plan can add a dedicated IP for $30/month.\n- The Pro plan costs $20.', free, none)).toEqual([]);
    expect(aiFileFaults(now, free, none)).toEqual([]);
  });

  test('a link in it that leads nowhere, or somewhere else, is named; a whole test says it once', async () => {
    const { get } = await run({ '/': html('ClipTen', '<p>ClipTen is free for everyone.</p>'), '/coffee': html('Coffee', '<p>x</p>'), '/pricing': { to: '/coffee' }, '/llms.txt': { type: 'text/plain', body: `# ClipTen\nPrices: ${HOME}/pricing\nOld: ${HOME}/gone\nHome: ${HOME}/` } });
    expect(get('llms-true')?.status).toBe('warn');
    expect(get('llms-true')?.evidence?.map((e) => e.saw)).toEqual([`“${HOME}/gone” → That page is gone`, `“${HOME}/pricing” → Sends people on to ${HOME}/coffee`]);
  });
});

describe('what the twelve sites it had never seen showed', () => {
  test('Bear, Buttondown, Fathom: other words for the same thing are clear enough', async () => {
    const at = async (title: string, h1: string, sub: string, category: string) => {
      const r = await runTest({ url: HOME, fetcher: site({ '/': `<html lang="en"><head><title>${title}</title></head><body><h1>${h1}</h1><p>${sub}</p></body></html>` }), noSearch: true, maxPages: 1, context: { category } } as never);
      return ['five-seconds', 'category-words'].map((id) => r.checks.find((c) => c.id === id)?.status);
    };
    expect(await at('Bear: Markdown Notes App for Mac', 'Markdown notes you’ll love on Mac and iPhone', 'Write anywhere, find everything again.', 'markdown note app')).toEqual(['pass', 'pass']);
    expect(await at('Buttondown — Newsletter software for people like you', 'Your newsletter. Built for the long haul.', 'Join a newsletter platform that cares.', 'newsletter software')).toEqual(['pass', 'pass']);
    // Still said where it is true.
    expect(await at('Acme | Welcome', 'Tools for building together', 'Available for macOS, Linux and Windows today.', 'invoice software')).toEqual(['warn', 'warn']);
  });

  test('Umami, Bear and Cap: small letters are not a second spelling, a space is', async () => {
    const spelled = async (words: string, title: string) => {
      const r = await runTest({ url: HOME, fetcher: site({ '/': html(title, `<p>${words}</p>`) }), noSearch: true, maxPages: 1, context: { brand: title } } as never);
      return r.checks.find((c) => c.id === 'one-spelling')?.status;
    };
    expect(await spelled('umami is simple. umami is small. Umami counts.', 'Umami')).toBe('pass');
    expect(await spelled('Ship Fast is a kit. Ship Fast is quick. ShipFast saves days.', 'ShipFast')).toBe('warn');
  });

  test('Plausible and Cap: the shape of an address, and a page behind a sign-in, are not dead or moved', async () => {
    const { get } = await run({ '/': html('Acme', '<p>x</p>'), '/login': html('Sign in', '<p>x</p>'), '/dashboard/infra': { to: '/login' }, '/llms.txt': { type: 'text/plain', body: `# Acme\n${HOME}/js/pa-XXXXX.js ${HOME}/users/{id} ${HOME}/dashboard/infra` } });
    expect(get('llms-true')?.status).toBe('pass');
  });

  test('Zed: 840 words of its own and a big demo drawn beside them is a full page; an empty shell is not', async () => {
    const seen = async (raw: number, drawn: number) => {
      const w = (n: number) => Array.from({ length: n }, (_, i) => `word${i}`).join(' ');
      const r = await runTest({ url: HOME, fetcher: site({ '/': html('Acme', `<p>${w(raw)}</p>`) }), noSearch: true, maxPages: 1, render: async () => html('Acme', `<p>${w(drawn)}</p>`) } as never);
      return r.checks.find((c) => c.id === 'no-js')?.status;
    };
    expect(await seen(840, 11_000)).toBe('pass');
    expect(await seen(3, 400)).toBe('fail');
  });
});
