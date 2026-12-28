import { describe, expect, test } from 'bun:test';
import { parsePage } from './html';
import type { Fetcher, FetchOpts, FetchResult } from './http';
import { asMarkdown } from './markdown';
import { copyKeeper, countTo, fillFromCopy, headOf, htmlOf, lovableKind, putBack, shellWords, withCopies, wordsUpTo } from './plaincopy';
import { stopwatch } from './broken.testing';

const SHELL = `<!doctype html><html lang="en"><head><meta charset="utf-8"><title>my-app</title><meta name="description" content="Lovable Generated Project"><meta property="og:title" content="my-app"><meta name="author" content="Lovable"><link rel="icon" href="/favicon.ico"><script type="module" src="/assets/index-abc.js"></script></head><body><div id="root"></div></body></html>`;
const COPY = `---
title: "Bread by the canal | Two Ovens"
meta:
  author: Lovable
  description: 'Sourdough from Leiden, baked at five. It''s warm at seven.'
  "og:title": "Bread by the canal"
---

[Menu](https://ovens.example/menu) [Prices](https://ovens.example/prices) [Find us](https://ovens.example/find-us)

![Two ovens](https://ovens.example/a.png)

# Bread by the *canal*

Baked **every night** in [our kitchen](https://ovens.example/kitchen_(old)), sold until it's gone.

## What it costs

- Loaf: €6
- Half: €3.50

1. Order before nine
2. Fetch it at seven

| Day | Hours |
| --- | --- |
| Monday | Closed |

\`\`\`js
if (a < b) bake();
\`\`\`

${'We mill the flour ourselves and we let the dough rest for a full day before it goes in. '.repeat(5)}

[Edit with](https://lovable.dev/projects/x?utm_source=lovable-badge)`;
const base = { status: 200, ms: 1, xRobots: '', contentType: 'text/html', finalUrl: 'https://ovens.example/', depth: 0 };
const answer = (text: string, type: string, status = 200): FetchResult => ({ status, url: 'https://ovens.example/', headers: new Headers({ 'content-type': type }), text, ms: 1, redirected: false });

/** A host that keeps copies, and a note of what it was asked for. */
function host(copy: string | null, page = SHELL, at = `h${Math.random().toString(36).slice(2)}.example`) {
  const asked: Array<{ url: string; opts: FetchOpts }> = [];
  const fetcher: Fetcher = async (url, opts = {}) => {
    asked.push({ url, opts });
    const wants = opts.headers?.Accept ?? '';
    const r = /markdown/.test(wants) && copy !== null ? answer(copy, 'text/markdown; charset=utf-8') : answer(page, 'text/html; charset=utf-8');
    return { ...r, url };
  };
  return { url: `https://${at}/`, asked, fetcher: withCopies(fetcher) };
}

describe('a page that arrives empty, and the copy its host keeps', () => {
  test('the page gets its own words, title and links back', async () => {
    const h = host(COPY);
    const res = await h.fetcher(h.url);
    const page = parsePage(res.text, 'https://ovens.example/', base);
    expect(page.title).toBe('Bread by the canal | Two Ovens');
    expect(page.description).toBe("Sourdough from Leiden, baked at five. It's warm at seven.");
    expect(page.ogTitle).toBe('Bread by the canal');
    expect(page.h1).toEqual(['Bread by the canal']);
    expect(page.headings.map((x) => x.text)).toContain('What it costs');
    expect(page.links.map((l) => [l.text, l.href, l.place])).toEqual([
      ['Menu', 'https://ovens.example/menu', 'nav'],
      ['Prices', 'https://ovens.example/prices', 'nav'],
      ['Find us', 'https://ovens.example/find-us', 'nav'],
      ['our kitchen', 'https://ovens.example/kitchen_(old)', 'main'],
    ]);
    expect(page.text).toContain('Baked every night in our kitchen');
    expect(page.words).toBeGreaterThan(90);
    expect([page.images, page.lists > 0, page.tables]).toEqual([1, true, 1]);
    // Its programs and icon are still there, so what the site is built with can still be told.
    expect(page.scripts.some((s) => s.includes('index-abc.js'))).toBe(true);
    expect(res.text).toContain('<div id="root"></div>');
    // Lovable's own badge is not the site's words.
    expect(page.text).not.toContain('Edit with');
    expect(res.copy!.had).toBe(0);
    expect(res.copy!.words).toBeGreaterThan(90);
  });

  test('only an empty page is asked for twice', async () => {
    const full = host(COPY, `<!doctype html><html><head><script src="/a.js"></script></head><body>${'<p>Nine plain words that anybody at all could read.</p>'.repeat(8)}</body></html>`);
    expect((await full.fetcher(full.url)).copy).toBeUndefined();
    expect(full.asked.length).toBe(1);
    const short = host(COPY, '<!doctype html><html><body><p>Closed today.</p></body></html>');
    await short.fetcher(short.url);
    expect(short.asked.length).toBe(1);
  });

  test('asks that want the page as it is, or something else, pass untouched', async () => {
    const h = host(COPY);
    for (const opts of [{ asIs: true }, { manual: true }, { method: 'HEAD' as const }, { headers: { Accept: 'text/plain,*/*' } }]) expect((await h.fetcher(h.url, opts)).text).toBe(SHELL);
    expect(h.asked.length).toBe(4);
  });

  test('a host with no copy is asked once, not for every page', async () => {
    const h = host(null);
    for (const path of ['', 'a', 'b', 'c']) expect((await h.fetcher(h.url + path)).text).toBe(SHELL);
    expect(h.asked.length).toBe(5);
  });

  test('robots.txt answered with the empty box, or one page without a copy, never shuts out the others', async () => {
    const asked: string[] = [];
    const give = (url: string, type: string, text: string): FetchResult => ({ ...answer(text, type), url });
    const fetcher = withCopies(async (url, opts = {}) => {
      const { pathname } = new URL(url);
      const plain = /markdown/.test(opts.headers?.Accept ?? '');
      if (plain) asked.push(pathname);
      return plain && pathname !== '/gone' ? give(url, 'text/markdown', COPY) : give(url, 'text/html', SHELL);
    });
    for (const path of ['/robots.txt', '/', '/gone', '/menu', '/v1.2/notes']) await fetcher(`https://order.example${path}`);
    expect(asked).toEqual(['/', '/gone', '/menu', '/v1.2/notes']);
  });

  test('a dropped line is not an answer: the next page asks again', async () => {
    const shell = { ...answer(SHELL, 'text/html'), url: 'https://dropped.example/' };
    let asked = 0;
    const lost = async () => (asked++, answer('', '', 0));
    await fillFromCopy(shell, lost);
    await fillFromCopy(shell, lost);
    expect(asked).toBe(2);
  });

  test('a copy with nothing in it changes nothing, and says so', async () => {
    const h = host('---\ntitle: my-app\n---\n\nLoading...\n');
    const res = await h.fetcher(h.url);
    expect(res.copy).toEqual({ words: 1, had: 0 });
    const none = host('');
    expect((await none.fetcher(none.url)).copy).toEqual({ words: 0, had: 0 });
  });

  test('nothing in a copy can become a program or break out of the page', () => {
    const html = putBack(SHELL, `---\ntitle: "</title><script>alert(1)</script>"\nmeta:\n  description: '"><img src=x onerror=alert(1)>'\n---\n# <script>alert(2)</script>\n\n[a](javascript:"><script>alert(3)</script>)\n\n\`\`\`\n</pre><script>alert(4)</script>\n\`\`\``);
    expect(html.match(/<script/g)!.length).toBe(1);
    expect(html).not.toContain('<img src=x');
  });

  test('words are counted, not tags, programs or the title', () => {
    expect(wordsUpTo('<head><title>One two</title></head><body><script>var a = "three four"</script><noscript>Turn on JavaScript</noscript><p>five <b>six</b></p><!-- seven --></body>', 99)).toBe(2);
    expect(countTo('您的数字护眼健康专家', 99)).toBe(5);
    expect(shellWords(answer(SHELL, 'text/html'))).toBe(0);
    expect(shellWords(answer(SHELL, 'text/html', 404))).toBeNull();
  });

  test('an older Lovable or Base44 app is known by its own files', () => {
    expect([copyKeeper(SHELL), copyKeeper('<script src="https://cdn.gpteng.co/x.js">'), copyKeeper('<link href="https://base44.app/x.css">'), copyKeeper('<div id="root"></div>')]).toEqual(['Lovable', 'Lovable', 'Base44', null]);
  });

  test('which kind of Lovable app it is comes from its marks, never from how many words it has', () => {
    const thin = SHELL.replace('<div id="root"></div>', '<main>Loading</main><script class="$tsr">self.$_TSR={}</script>');
    expect([lovableKind(SHELL), lovableKind(thin), lovableKind('<div id="root"></div>'), lovableKind('<div id="root"></div>', 'two-ovens.lovable.app'), lovableKind('<h1>A lovable shop</h1>')]).toEqual(['older', 'newer', null, 'older', null]);
  });

  test('our own copies come back as the page they were made from', () => {
    const html = '<html><head><title>T</title><meta name="description" content="D"></head><body><main><h1>Big [brackets] here</h1><p>One <a href="https://a.example/x">two</a> three.</p><ul><li>four</li><li>five</li></ul></main></body></html>';
    const back = parsePage(putBack(SHELL, asMarkdown(html, 'https://a.example/')), 'https://a.example/', base);
    expect(back.h1).toEqual(['Big [brackets] here']);
    expect(back.links.map((l) => l.href)).toEqual(['https://a.example/x']);
  });

  test('a copy made to be slow is not', () => {
    for (const bad of ['['.repeat(300_000), '![](('.repeat(80_000), '[a]('.repeat(80_000), '| '.repeat(200_000), '---\n'.repeat(80_000), '# '.repeat(200_000), '* '.repeat(200_000), '\\['.repeat(150_000), '> '.repeat(200_000)]) {
      const took = stopwatch();
      htmlOf(headOf(bad).rest);
      expect(took()).toBeLessThan(500);
    }
    for (const bad of ['<script'.repeat(100_000), '<title>'.repeat(100_000), '<!--'.repeat(200_000), '<'.repeat(500_000), '<svg/>'.repeat(100_000)]) {
      const took = stopwatch();
      wordsUpTo(bad, 50);
      expect(took()).toBeLessThan(500);
    }
  });
});
