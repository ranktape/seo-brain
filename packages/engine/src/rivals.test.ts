import { describe, expect, test } from 'bun:test';
import type { Fetcher } from './http';
import { parsePage } from './html';
import { rivalsReport } from './rivals';
import type { SiteContext } from './types';

const page = (title: string) => `<html><head><title>${title}</title></head><body><h1>${title}</h1><p>${'Web analytics for your website, with reports on visitors and pages. '.repeat(8)}</p></body></html>`;

describe('finding where a rival lives', () => {
  test("a big company's product is found on the company's site, not at its name", async () => {
    const asked: string[] = [];
    const fetcher: Fetcher = async (url) => {
      asked.push(url);
      const text = url.startsWith('https://marketingplatform.google.com/') ? page('Analytics Tools &amp; Solutions for Your Business - Google Analytics') : url === 'https://ga4.com/' ? page('Your Guide to Google Analytics 4') : '';
      return { status: text ? 200 : 404, url, headers: new Headers({ 'content-type': 'text/html' }), text, ms: 1, redirected: false };
    };
    const report = await rivalsReport({ context: { rivals: ['GA4'] } as SiteContext, brand: 'Plausible', host: 'plausible.io', category: 'web analytics', pages: [], suggest: null, search: null, fetcher, max: 3 });
    expect(report.rivals[0]).toMatchObject({ name: 'GA4', url: 'https://marketingplatform.google.com/about/analytics/', reached: true });
    expect(asked).not.toContain('https://ga4.com/');
  });

  test('a silent guessed address holds nobody up: they are asked at once, briefly, and the first that fits is kept', async () => {
    let open = 0;
    let most = 0;
    const waits: number[] = [];
    const fetcher: Fetcher = async (url, o) => {
      open++;
      most = Math.max(most, open);
      waits.push(o?.timeoutMs ?? 0);
      await Bun.sleep(5);
      open--;
      // The .com belongs to nobody who answers, the .app to someone else, and .io and .org are theirs.
      const text = url === 'https://matomoo.app/' ? '<html><head><title>Matomoo pasta</title></head><body><h1>Pasta</h1></body></html>' : url === 'https://matomoo.io/' || url === 'https://matomoo.org/' ? page('Matomoo: web analytics') : '';
      return { status: text ? 200 : 0, url, headers: new Headers({ 'content-type': 'text/html' }), text, ms: 1, redirected: false };
    };
    const suggest = async (q: string) => (q === 'plausible vs' ? ['plausible vs matomoo', 'plausible vs 20'] : []);
    const report = await rivalsReport({ context: {}, brand: 'Plausible', host: 'plausible.io', category: 'web analytics', pages: [], suggest, search: null, fetcher, max: 3 });
    expect(report.rivals.map((r) => r.url)).toEqual(['https://matomoo.io/']);
    expect(most).toBe(5);
    expect(Math.max(...waits)).toBe(4000);
    // A number is nobody's name.
    expect(report.namesSeen).toEqual(['matomoo']);
  });

  test('two companies with one name: the one that sells what your page about it speaks of, and nobody when none does', async () => {
    const yours = parsePage('<html><head><title>Best Ghost alternative for blogging in 2026</title></head><body><h1>The Ghost alternative made for Notion</h1><p>Ghost is a publishing platform for a blog and a newsletter with paid members.</p></body></html>', 'https://feather.example/alternatives/ghost', { status: 200, ms: 1, xRobots: '', contentType: 'text/html', finalUrl: 'https://feather.example/alternatives/ghost', depth: 1 });
    const html = (title: string, h1: string) => `<html><head><title>${title}</title></head><body><h1>${h1}</h1></body></html>`;
    const SITES: Record<string, string> = { 'https://ghost.app/': html('Ghost: hide apps on your phone', 'Disappear from every screen'), 'https://ghost.org/': html('Ghost: independent publishing for a blog', 'Turn your audience into members of a newsletter') };
    const fetcher: Fetcher = async (url) => ({ status: SITES[url] ? 200 : 404, url, headers: new Headers({ 'content-type': 'text/html' }), text: SITES[url] ?? '', ms: 1, redirected: false });
    const ask = async () => (await rivalsReport({ context: {}, brand: 'Feather', host: 'feather.example', category: '', pages: [yours], suggest: null, search: null, fetcher, max: 3 })).rivals.filter((r) => r.reached).map((r) => r.url);
    expect(await ask()).toEqual(['https://ghost.org/']);
    delete SITES['https://ghost.org/'];
    expect(await ask()).toEqual([]);
  });

  test('a name heard in lower case is written the way the product writes it', async () => {
    const fetcher: Fetcher = async (url) => {
      const text = url.startsWith('https://marketingplatform.google.com/') ? page('Analytics Tools for Your Business') : '';
      return { status: text ? 200 : 404, url, headers: new Headers({ 'content-type': 'text/html' }), text, ms: 1, redirected: false };
    };
    const suggest = async (q: string) => (q.startsWith('plausible vs') ? ['plausible vs ga4'] : []);
    const report = await rivalsReport({ context: {} as SiteContext, brand: 'Plausible', host: 'plausible.io', category: 'web analytics', pages: [], suggest, search: null, fetcher, max: 3 });
    expect(report.rivals.map((r) => r.name)).toContain('GA4');
  });
});

describe('what only you say', () => {
  const at = (path: string, html: string) => parsePage(html, `https://clipto.example${path}`, { status: 200, ms: 1, xRobots: '', contentType: 'text/html', finalUrl: `https://clipto.example${path}`, depth: 0 });
  const pages = [
    at(
      '/',
      `<html><head><title>Clipto - Ten clipboards on number keys</title><meta name="description" content="Snap windows. Still wins. Keep reading. Paste without limits."></head>
       <body><h1>Ten clipboards</h1><h2>Ditto alternative</h2><a href="/paste-app-alternative">Paste</a> <a href="/best-free-alternative">More</a></body></html>`,
    ),
    // A sign-in or licence page says nothing about what the product stands for.
    at('/activate', '<html><head><title>Premium licence</title></head><body><h1>Activate your licence key</h1></body></html>'),
  ];
  const fetcher: Fetcher = async (url) => {
    const text = url.startsWith('https://ditto.example/') ? page('Ditto clipboard history') : '';
    return { status: text ? 200 : 404, url, headers: new Headers({ 'content-type': 'text/html' }), text, ms: 1, redirected: false };
  };

  test('half a sentence, account pages and rival names are never called yours, and a two-word page name finds the rival', async () => {
    const r = await rivalsReport({ context: { rivals: [{ name: 'Ditto', url: 'https://ditto.example/' }] } as SiteContext, brand: 'Clipto', host: 'clipto.example', category: 'clipboard manager', pages, suggest: null, search: null, fetcher, max: 3 });
    expect(r.onlyYou).toContain('ten clipboards');
    for (const t of ['still wins', 'keep reading', 'paste without', 'premium licence', 'licence key', 'ditto alternative']) expect(r.onlyYou).not.toContain(t);
    const names = r.namesSeen.map((x) => x.toLowerCase());
    // "/paste-app-alternative" is about Paste; "/best-free-alternative" names nobody.
    expect(names).toContain('paste');
    expect(names.some((n) => n.includes('best') || n.includes('free'))).toBe(false);
  });
});

describe('the sentence to say who you are for', () => {
  const at = (path: string, html: string) => parsePage(html, `https://clipto.example${path}`, { status: 200, ms: 1, xRobots: '', contentType: 'text/html', finalUrl: `https://clipto.example${path}`, depth: 0 });
  const pages = [at('/', '<html><head><title>Clipto</title></head><body><h1>Clipto</h1></body></html>')];
  const nowhere: Fetcher = async (url) => ({ status: 404, url, headers: new Headers({ 'content-type': 'text/html' }), text: '', ms: 1, redirected: false });
  const said = async (context: SiteContext) => (await rivalsReport({ context, brand: 'Clipto', host: 'clipto.example', category: 'clipboard manager', pages, suggest: null, search: null, fetcher: nowhere, max: 3 })).positioning;

  test('what only you have, or what only you do, both read as a sentence', async () => {
    expect(await said({ audience: 'For people who copy all day.', unique: ['ten clipboards on number keys'] })).toBe('For people who copy all day, Clipto is the clipboard manager with ten clipboards on number keys.');
    expect(await said({ audience: 'writers', unique: ['keeps every copy for a year'] })).toBe('For writers, Clipto is the clipboard manager that keeps every copy for a year.');
    // What nobody told us stays a blank to fill, never a guess.
    expect(await said({})).toBe('For [who it is for], Clipto is the clipboard manager that [does the one thing only you do].');
  });
});

describe('rivals the owner wrote a page about', () => {
  const at = (path: string, html: string) => parsePage(html, `https://clipto.example${path}`, { status: 200, ms: 1, xRobots: '', contentType: 'text/html', finalUrl: `https://clipto.example${path}`, depth: 0 });
  // The home page links to a page about each rival, the way clipfen.com does; those pages weren't read by the test.
  const home = at(
    '/',
    `<html><head><title>Clipto - Ten clipboards on number keys</title></head><body><h1>Ten clipboards</h1>
     <footer><a href="/raycast-alternative">Raycast alternative</a> <a href="/copyq-alternative">CopyQ alternative</a> <a href="/paste-app-alternative">Paste alternative</a> <a href="/flycut-alternative">Flycut</a> <a href="/mac-vs-windows">Mac vs Windows</a></footer></body></html>`,
  );
  const yours: Record<string, string> = {
    '/raycast-alternative': '<html><head><title>Raycast Alternative for Windows and Mac — Clipto</title></head><body><h1>A Raycast alternative</h1><a href="https://apps.microsoft.com/detail/x">Get it</a><a href="https://x.com/someone">Follow</a></body></html>',
    '/copyq-alternative': '<html><head><title>CopyQ Alternative: Simpler | Clipto</title></head><body><h1>CopyQ alternative</h1><a href="https://github.com/hluk/CopyQ/releases">CopyQ on GitHub</a></body></html>',
    '/paste-app-alternative': '<html><head><title>Paste for Windows? Clipto runs everywhere</title></head><body><h1>Paste for Windows</h1><a href="https://pastebin.com/abc">a note</a></body></html>',
    '/flycut-alternative': '<html><head><title>Flycut for Windows? A Flycut alternative</title></head><body><h1>Flycut alternative</h1></body></html>',
  };
  const ok = (url: string, text: string) => ({ status: 200, url, headers: new Headers({ 'content-type': 'text/html' }), text, ms: 1, redirected: false });
  const asked: string[] = [];
  const fetcher: Fetcher = async (url) => {
    asked.push(url);
    const u = new URL(url);
    if (u.hostname === 'clipto.example' && yours[u.pathname]) return ok(url, yours[u.pathname]!);
    // A launcher: its clipboard history is named far down the page, past what a quick look reads.
    if (url === 'https://raycast.com/') return ok(url, `<html><head><title>Raycast - Your shortcut to everything</title></head><body><h1>Your shortcut to everything</h1><p>${'Launch apps, search files, run scripts and control windows from one bar. '.repeat(120)}</p><h2>Clipboard History</h2><p>Every clipboard item you copied, searchable.</p></body></html>`);
    if (url === 'https://github.com/hluk/CopyQ') return ok(url, '<html><head><title>GitHub - hluk/CopyQ: Clipboard manager with advanced features</title></head><body><h1>CopyQ</h1><p>Clipboard manager with editing and scripting features.</p></body></html>');
    // "paste-app" is also written pasteapp: its real home.
    if (url === 'https://pasteapp.io/') return ok(url, '<html><head><title>Paste — Clipboard Manager for Mac, iPhone &amp; iPad</title></head><body><h1>Paste</h1><p>The clipboard manager for Apple devices.</p></body></html>');
    // Another company with the same name, in another market.
    if (url === 'https://paste.com/') return ok(url, '<html><head><title>Paste Inc - Adhesives</title></head><body><h1>Paste</h1><p>Glue for builders.</p></body></html>');
    return { status: 404, url, headers: new Headers({ 'content-type': 'text/html' }), text: '', ms: 1, redirected: false };
  };

  test("each is a rival by the owner's word: found at the address their page links to, or read to the end, or kept unreached", async () => {
    const r = await rivalsReport({ context: {} as SiteContext, brand: 'Clipto', host: 'clipto.example', category: 'clipboard manager', pages: [home], suggest: null, search: null, fetcher, max: 3 });
    const by = Object.fromEntries(r.rivals.map((x) => [x.name, x]));
    expect(Object.keys(by).sort()).toEqual(['CopyQ', 'Flycut', 'Paste', 'Raycast']);
    // Read to the end of its page: it really keeps a clipboard history.
    expect(by.Raycast).toMatchObject({ url: 'https://raycast.com/', reached: true, from: 'site', yourPage: '/raycast-alternative' });
    // The owner's page links to its code: that is its home, no guessing (CopyQ has no copyq.com).
    expect(by.CopyQ).toMatchObject({ url: 'https://github.com/hluk/CopyQ', reached: true, yourPage: '/copyq-alternative' });
    expect(asked).not.toContain('https://copyq.com/');
    // pastebin.com is not Paste's home, and paste.com sells glue: pasteapp.io is the one in the market.
    expect(by.Paste).toMatchObject({ url: 'https://pasteapp.io/', reached: true, yourPage: '/paste-app-alternative' });
    // No site found from here, still a rival: the owner wrote a page about it.
    expect(by.Flycut).toMatchObject({ reached: false, from: 'site', yourPage: '/flycut-alternative', url: '' });
    // "Mac vs Windows" names no rival.
    expect(r.rivals.some((x) => /windows/i.test(x.name))).toBe(false);
  });
});
