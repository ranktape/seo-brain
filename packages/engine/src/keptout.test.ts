import { expect, test } from 'bun:test';
import { gotIn, runTest, type Fetcher } from './index';
import { aiFileFaults } from './aifile';
import { parsePage } from './html';
import { namesFromYourLinks } from './rivals';

// simpleanalytics.com, 28 December 2026: "too many requests" was called a broken home page, with no name in its title.
for (const status of [401, 403, 429, 503])
  test(`a site that answers ${status} kept the test out: nothing is said about it`, async () => {
    const fetcher: Fetcher = async (url) => ({ status, url, headers: new Headers({ 'content-type': 'text/html' }), text: `<title>${status} - Too Many Requests</title><h1>Too many requests</h1>`, ms: 1, redirected: false });
    const report = await runTest({ url: 'busy.example', fetcher, noSearch: true, pauseMs: 0 });
    expect(report.checks.filter((c) => c.status === 'fail' || c.status === 'warn').map((c) => c.id)).toEqual([]);
    expect(gotIn(report)).toBe(false);
  });

test('a site that hangs up on whoever is not a browser is asked again as one', async () => {
  const asked: string[] = [];
  const fetcher: Fetcher = async (url, opts) => {
    const browser = /Chrome/.test(String((opts?.headers as Record<string, string>)?.['User-Agent'] ?? ''));
    asked.push(`${new URL(url).pathname} ${browser}`);
    if (!browser) return { status: 0, url, headers: new Headers(), text: '', ms: 1, redirected: false, error: 'read ECONNRESET' };
    const home = new URL(url).pathname === '/';
    return { status: home ? 200 : 404, url, headers: new Headers({ 'content-type': 'text/html' }), text: home ? '<title>Shy</title><h1>Shy search</h1><p>A search engine for shy people.</p>' : '', ms: 1, redirected: false };
  };
  const report = await runTest({ url: 'shy.example', fetcher, noSearch: true, pauseMs: 0 });
  expect(asked.slice(0, 2)).toEqual(['/ false', '/ true']);
  expect(report.checks.find((c) => c.id === 'reachable')?.status).toBe('pass');
});
test('and one that hangs up on everybody is not called broken: we could not see', async () => {
  const report = await runTest({ url: 'gone.example', fetcher: async (url) => ({ status: 0, url, headers: new Headers(), text: '', ms: 1, redirected: false, error: 'read ECONNRESET' }), noSearch: true, pauseMs: 0 });
  expect(report.checks.map((c) => [c.id, c.status])).toEqual([['reachable', 'unknown']]);
});

/** Twelve big websites, 28 December 2026: what was said wrongly about them, each as a small copy. */
const web = (pages: Record<string, { status?: number; text?: string; type?: string; to?: string }>): Fetcher => async (url) => {
  const at = new URL(url);
  let path = at.pathname + (at.pathname === '/' ? '' : at.search);
  let p = pages[path];
  if (p?.to) p = pages[(path = p.to)];
  return { status: p ? (p.status ?? 200) : 404, url: at.origin + path, headers: new Headers({ 'content-type': p?.type ?? 'text/html' }), text: p?.text ?? '<title>Not here</title><p>Nothing <a href="/">home</a></p>', ms: 1, redirected: path !== at.pathname };
};
const page = (title: string, body = '') => ({ text: `<html lang="en"><head><title>${title}</title></head><body><h1>${title}</h1><p>Words about ${title}.</p>${body}</body></html>` });
const map = (...paths: string[]) => ({ type: 'application/xml', text: `<urlset>${paths.map((p) => `<url><loc>https://big.example${p}</loc></url>`).join('')}</urlset>` });
const test1 = async (pages: Parameters<typeof web>[0], url = 'big.example') => {
  const r = await runTest({ url, fetcher: web(pages), noSearch: true, pauseMs: 0, maxPages: 20 });
  return (id: string) => r.checks.find((c) => c.id === id);
};

test('framer.com: a page whose address ends in "/" is opened as its link has it, and is not broken', async () => {
  const get = await test1({ '/': page('Big', '<a href="/blog/one/">One</a> <a href="/gone/">Gone</a>'), '/blog/one/': page('One'), '/sitemap.xml': map('/', '/blog/one/') });
  expect(get('broken-links')?.evidence?.map((e) => e.saw).join()).toContain('/gone');
  expect(get('broken-links')?.evidence?.map((e) => e.saw).join()).not.toContain('/blog/one');
  expect(get('sitemap-health')?.status).toBe('pass');
});
test('replit.com: "not so fast" for a page of the sitemap says nothing about that page', async () => {
  const get = await test1({ '/': page('Big'), '/a': page('A'), '/b': { status: 429 }, '/c': { status: 403 }, '/sitemap.xml': map('/', '/a', '/b', '/c') });
  expect(get('sitemap-health')?.status).toBe('pass');
  const dead = await test1({ '/': page('Big'), '/a': page('A'), '/sitemap.xml': map('/', '/a', '/dead') });
  expect(dead('sitemap-health')?.title).toBe('1 of the 3 sitemap pages we checked have a problem');
});
test('chatbase.com: a page that asks who you are first hides nothing, and a made-up address tells nothing', async () => {
  const signIn = { text: '<html lang="en"><head><title>Sign in</title><meta name="robots" content="noindex"></head><body><h1>Sign in</h1></body></html>' };
  const pages = { '/': page('Big', '<a href="/help">Help</a>'), '/help': { to: '/auth/signin' }, '/auth/signin': signIn };
  expect((await test1(pages))('noindex')?.status).toBe('pass');
  const r = await runTest({ url: 'big.example', noSearch: true, pauseMs: 0, fetcher: async (url, o) => web(pages)(/ranktape-check/.test(url) ? 'https://big.example/help' : url, o) });
  expect(r.checks.find((c) => c.id === 'soft-404')?.status).toBe('unknown');
});
test('gumroad.com: a compressed sitemap is a sitemap', async () => {
  const get = await test1({ '/': page('Big'), '/robots.txt': { type: 'text/plain', text: 'User-agent: *\nAllow: /\nSitemap: https://big.example/map.xml.gz' } });
  expect(get('sitemap')?.status).toBe('unknown');
});
test('tldraw.com: a robots.txt that lets in the front page alone is said as it is; one with rules of its own for Google is asked those', async () => {
  const links = '<a href="/a">A</a><a href="/b">B</a><a href="/c">C</a>';
  const pages = { '/': page('Big', links), '/a': page('A'), '/b': page('B'), '/c': page('C') };
  const only = await test1({ ...pages, '/robots.txt': { type: 'text/plain', text: 'User-agent: *\nDisallow: /\nAllow: /$' } });
  expect(only('robots')?.title).toBe('Your robots.txt keeps Google out of 3 of the 4 pages we read');
  const google = await test1({ ...pages, '/robots.txt': { type: 'text/plain', text: 'User-agent: *\nDisallow: /\n\nUser-agent: Googlebot\nAllow: /' } });
  expect(google('robots')?.status).toBe('pass');
  const shut = await test1({ ...pages, '/robots.txt': { type: 'text/plain', text: 'User-agent: *\nDisallow: /' } });
  expect(shut('robots')?.status).toBe('fail');
});

/** Twelve more, 28 December 2026. */
test('pocketbase.io: a name in two colours is one word, and a real space still counts', async () => {
  const two = '<p>PocketBase is small. PocketBase is open.</p>';
  const said = async (footer: string) => (await runTest({ url: 'big.example', fetcher: web({ '/': page('PocketBase', `${two}<footer>${footer}</footer>`) }), noSearch: true, pauseMs: 0, context: { brand: 'PocketBase' } } as never)).checks.find((c) => c.id === 'one-spelling')?.status;
  expect(await said('© 2026 Pocket<span class="b">Base</span>')).toBe('pass');
  expect(await said('© 2026 Pocket Base')).toBe('warn');
});
test('posthog.com: a menu drawn in the browser hides the links, so we knock before saying "missing"', async () => {
  const get = await test1({ '/': page('Big'), '/privacy': page('Privacy policy'), '/contact': page('Talk to a human, contact us') });
  expect([get('legal')?.status, get('contact')?.status]).toEqual(['pass', 'pass']);
  const none = await test1({ '/': page('Big') });
  expect([none('legal')?.status, none('contact')?.status]).toEqual(['warn', 'warn']);
  // A website that answers every address with the same page has no privacy page.
  const same = { ...page('Big privacy company') };
  const all: Fetcher = async (url) => ({ status: 200, url, headers: new Headers({ 'content-type': 'text/html' }), text: same.text, ms: 1, redirected: false });
  expect((await runTest({ url: 'same.example', fetcher: all, noSearch: true, pauseMs: 0 })).checks.find((c) => c.id === 'legal')?.status).toBe('warn');
});
test('listmonk.app: an open project answers people in its issue list', async () => {
  expect((await test1({ '/': page('Big', '<a href="https://github.com/big/big/issues">Issues</a>') }))('contact')?.status).toBe('pass');
  expect((await test1({ '/': page('Big', '<a href="https://github.com/big/big">Code</a>') }))('contact')?.status).toBe('warn');
});
test('railway.com: a feed and a plain list are sitemaps too, a web page is not', async () => {
  const index = (at: string) => ({ type: 'application/xml', text: `<sitemapindex><sitemap><loc>https://big.example/a.xml</loc></sitemap><sitemap><loc>https://big.example${at}</loc></sitemap></sitemapindex>` });
  const base = { '/': page('Big'), '/news': page('News'), '/a.xml': map('/') };
  const feed = { type: 'application/xml', text: '<?xml version="1.0"?>\n<rss version="2.0"><channel><link>https://big.example/</link><item><title>One</title><link>https://big.example/news</link><description><![CDATA[<html>hi</html>]]></description></item></channel></rss>' };
  const ok = await test1({ ...base, '/sitemap.xml': index('/rss.xml'), '/rss.xml': feed });
  expect([ok('sitemap')?.status, ok('sitemap')?.title]).toEqual(['pass', 'Your sitemap lists 2 pages']);
  const list = await test1({ ...base, '/sitemap.xml': index('/list.txt'), '/list.txt': { type: 'text/plain', text: 'https://big.example/\nhttps://big.example/news\n' } });
  expect(list('sitemap')?.title).toBe('Your sitemap lists 2 pages');
  expect((await test1({ ...base, '/sitemap.xml': index('/web'), '/web': page('A page') }))('sitemap')?.status).toBe('warn');
});
test('railway.com: "sse-vs-websockets" explains two techniques, and an address for sale is nobody’s product', () => {
  const links = (path: string) => [{ url: `https://big.example${path}`, links: [] }] as never;
  expect(namesFromYourLinks(links('/guides/sse-vs-websockets'), 'big')).toEqual([]);
  expect(namesFromYourLinks(links('/compare/notion-vs-coda'), 'big')).toEqual([]);
  expect(namesFromYourLinks(links('/compare/big-vs-coda'), 'big').map((n) => n.name)).toEqual(['coda']);
  expect(namesFromYourLinks(links('/vs/coda'), 'big').map((n) => n.name)).toEqual(['coda']);
});

/** And the third exam, the same day. */
test('nuxt.com: an old version in the title of an old post is history, and an address for programs is no page', () => {
  const home = parsePage('<html><head><title>Big</title></head><body><h1>Big</h1><p>Version 4.7.1 is out.</p></body></html>', 'https://big.example/', { status: 200, ms: 1, xRobots: '', contentType: 'text/html', finalUrl: 'https://big.example/', depth: 0 });
  const faults = (file: string, moved: Array<{ url: string; to: string }> = []) => aiFileFaults(file, home, { dead: [], moved }).map((f) => f.what);
  expect(faults('# Big\n- [Going Full Static](https://big.example/raw/blog/static.md): Long awaited features have been shipped in v2.13\n- [Move](https://big.example/docs/move): Moving from version 3.1')).toEqual([]);
  expect(faults('# Big\nVersion 2.13, for Mac.')).toEqual(['version']);
  expect(faults('# Big\nCurrent version: 4.2.0')).toEqual(['version']);
  expect(faults('# Big', [{ url: 'https://big.example/mcp', to: 'https://big.example/docs' }])).toEqual([]);
  expect(faults('# Big', [{ url: 'https://big.example/blog', to: 'https://big.example/updates' }])).toEqual(['moved']);
});
test('tailscale.com: www opens too and names the real address, so nothing is split', async () => {
  const at = (canonical: string): Fetcher => async (url) => {
    const u = new URL(url);
    if (u.protocol === 'http:') return { status: 301, url, headers: new Headers({ location: `https://${u.host}/` }), text: '', ms: 1, redirected: false };
    const home = u.pathname === '/';
    return { status: home ? 200 : 404, url, headers: new Headers({ 'content-type': 'text/html' }), text: home ? `<html lang="en"><head><title>Big</title><link rel="canonical" href="${canonical}"></head><body><h1>Big</h1></body></html>` : '', ms: 1, redirected: false };
  };
  const www = async (canonical: string) => (await runTest({ url: 'big.example', fetcher: at(canonical), noSearch: true, pauseMs: 0 })).checks.find((c) => c.id === 'www')?.status;
  expect(await www('https://big.example')).toBe('pass');
  expect(await www('')).toBe('warn');
});
test('chartmogul.com: with a menu drawn in the browser nobody can count the presses', async () => {
  const chain = { '/a': page('A', '<a href="/b">b</a>'), '/b': page('B', '<a href="/c">c</a>'), '/c': page('C', '<a href="/d">d</a>'), '/d': page('D') };
  const drawn = await test1({ '/': page('Big', '<a href="/a">a</a><script src="/menu.js"></script>'), ...chain });
  expect(drawn('depth')?.status).toBe('unknown');
  const seen = await test1({ '/': page('Big', '<nav><a href="/a">a</a></nav><script src="/menu.js"></script>'), ...chain });
  expect(seen('depth')?.status).toBe('warn');
});
test('marimo.io: a page that lists one tag may stay out of search; a real page may not', async () => {
  const out = (robots: string) => ({ text: `<html lang="en"><head><title>T</title><meta name="robots" content="${robots}"></head><body><h1>T</h1><p>Words.</p></body></html>` });
  const at = async (path: string, robots: string) => (await test1({ '/': page('Big', `<a href="${path}">x</a>`), [path]: out(robots) }))('noindex')?.status;
  expect(await at('/blog/t/case-study', 'noindex, follow')).toBe('pass');
  // hyvor.com keeps its lists by tag and author out with the bare word, which lets links be followed all the same.
  expect(await at('/blog/tag/how-to', 'noindex')).toBe('pass');
  expect(await at('/blog/author/ada', 'noindex')).toBe('pass');
  expect(await at('/blog/tag/how-to', 'noindex, nofollow')).toBe('warn');
  expect(await at('/blog/t/case-study', 'noindex, nofollow')).toBe('warn');
  expect(await at('/features', 'noindex, follow')).toBe('warn');
});
