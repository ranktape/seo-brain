import { describe, expect, test } from 'bun:test';
import type { Fetcher } from './http';
import { runTest } from './index';
import { withCopies } from './plaincopy';
import type { Report } from './types';

/** An app that draws itself in the browser: every address answers with the same empty box, as they do on Lovable and Base44. */
const box = (made: string) => `<!doctype html><html lang="en"><head><title>Two Ovens</title>${made}<script type="module" src="/assets/index-1.js"></script></head><body><div id="root"></div></body></html>`;
const LOVABLE = '<meta name="author" content="Lovable">';
const BASE44 = '<link rel="stylesheet" href="https://base44.app/logos/x.css">';
const said = (title: string, words: string) => `---\ntitle: "${title}"\nmeta:\n  author: Lovable\n---\n\n[Menu](/menu) [Contact](/contact)\n\n${words}`;
const HOME = `# Sourdough bread, delivered in Leiden by seven\n\nTwo Ovens is a bakery for people in Leiden who want warm bread before work. A loaf costs €6.\n\n[Order your bread](/order)\n\n## What do you bake?\n\nThree loaves a day: wheat, rye and spelt. We bake 120 loaves every night and sell them until they are gone.\n\n"The best bread in the city." Anna, Leiden\n\nWrite to us at hello@ovens.example or call.\n\n[Privacy](/privacy) [Terms](/terms)`;

function site(made: string, copies: Record<string, string>): { fetcher: Fetcher; asked: Array<{ path: string; robot: string; plain: boolean }> } {
  const asked: Array<{ path: string; robot: string; plain: boolean }> = [];
  const give = (url: string, status: number, type: string, text: string) => ({ status, url, headers: new Headers({ 'content-type': type }), text, ms: 5, redirected: false });
  const fetcher: Fetcher = async (url, o = {}) => {
    const { pathname: path, host } = new URL(url);
    const plain = /markdown/.test(o.headers?.Accept ?? '');
    asked.push({ path, robot: o.headers?.['User-Agent'] ?? '', plain });
    if (!host.endsWith('ovens.example')) return give(url, 404, 'text/html', '');
    if (path === '/robots.txt') return give(url, 200, 'text/plain', 'User-agent: *\nAllow: /');
    if (plain && copies[path]) return give(url, 200, 'text/markdown; charset=utf-8', copies[path]);
    return give(url, 200, 'text/html; charset=utf-8', box(made));
  };
  return { fetcher: withCopies(fetcher), asked };
}
let n = 0;
const run = (made: string, copies: Record<string, string> = {}) => {
  const s = site(made, copies);
  return runTest({ url: `https://shop${++n}.ovens.example/`, fetcher: s.fetcher, noSearch: true, maxPages: 5 }).then((r) => ({ r, asked: s.asked }));
};
const check = (r: Report, id: string) => r.checks.find((c) => c.id === id);

describe('a page that arrives empty', () => {
  test('an older Lovable app is judged on its own words, and told exactly what is left to fix', async () => {
    const { r } = await run(LOVABLE, { '/': said('Two Ovens: bread in Leiden', HOME), '/menu': said('Our menu | Two Ovens', '# The menu\n\nWheat, rye and spelt.'), '/contact': said('Contact | Two Ovens', '# Contact\n\nhello@ovens.example') });
    expect(check(r, 'h1')?.status).toBe('pass');
    expect(check(r, 'price-public')?.status).toBe('pass');
    expect(check(r, 'contact')?.status).toBe('pass');
    // Every address of such an app sends the same title. The real ones are in the copies.
    expect(check(r, 'titles')?.status).not.toBe('fail');
    expect(r.pages.map((p) => p.title)).toContain('Our menu | Two Ovens');
    const js = check(r, 'no-js')!;
    expect([js.status, js.title]).toEqual(['warn', expect.stringMatching(/^Your page arrives empty, with a copy of \d+ words behind it$/)]);
    expect(js.fix!.how).toContain('Migrate to TanStack Start');
    // The same move makes missing pages answer "not found", so it is one job on the list, not two.
    expect(check(r, 'soft-404')).toMatchObject({ status: 'fail', fix: { what: js.fix!.what } });
    expect(r.fixes.filter((f) => f.what === js.fix!.what).length).toBe(1);
    expect(check(r, 'twin')?.status).toBe('pass');
    expect(r.notes!.find((x) => x.id === 'home')!.seen).toEqual(['Sourdough bread, delivered in Leiden by seven']);
    expect(r.limits.join(' ')).not.toContain('arrived empty');
    // A copy leaves these out, so not finding them says nothing.
    for (const id of ['org-schema', 'canonical']) expect(check(r, id)).toMatchObject({ status: 'unknown', title: expect.stringMatching(/^Not checked: /) });
  });

  test('a newer Lovable app is never told to become one', async () => {
    const { r } = await run(`${LOVABLE}<script class="$tsr">self.$_TSR={}</script>`, { '/': said('Two Ovens', HOME) });
    expect(check(r, 'no-js')?.status).toBe('warn');
    expect(JSON.stringify(r.fixes)).not.toContain('Migrate');
  });

  test('a copy with next to nothing in it is the finding, and the rest is not made up', async () => {
    const { r } = await run(LOVABLE, { '/': said('Two Ovens', 'Loading your bakery') });
    expect(check(r, 'no-js')).toMatchObject({ status: 'fail', title: 'Even the copy made for AI readers has only 5 words' });
    expect(check(r, 'one-button')).toMatchObject({ status: 'unknown', title: 'Not checked: your main button' });
  });

  test('what we never saw is not said to be missing, nor to be good', async () => {
    const { r } = await run(BASE44);
    const accused = r.checks.filter((c) => c.status === 'fail' || c.status === 'warn').map((c) => c.id);
    for (const id of ['h1', 'one-button', 'contact', 'price-public', 'proof', 'people', 'five-seconds', 'reading', 'facts', 'definition']) expect(accused).not.toContain(id);
    expect(check(r, 'empty-words')?.status).toBe('unknown');
    // One title for every address is how such an app arrives, not what its pages are called.
    expect(check(r, 'titles')?.status).toBe('pass');
    expect(check(r, 'no-js')).toMatchObject({ status: 'unknown', title: 'We can’t see the copy of your page that Base44 keeps' });
    expect(r.fixes.some((f) => /button|price|contact/i.test(f.title))).toBe(false);
    expect(r.limits.join(' ')).toMatch(/Your home page arrived empty.*\d+ checks about them were left out/);
  });

  test('a summary Base44 hides in the page is not taken for the page', async () => {
    const summary = `<div id="root"><div data-seo-source="builder" id="seo-snapshot" style="position:absolute;width:1px"><main><h1>Two Ovens</h1><p>${'Bread for people in Leiden, baked at night. '.repeat(12)}</p></main></div></div>`;
    const fetcher: Fetcher = async (url) => ({ status: 200, url, headers: new Headers({ 'content-type': 'text/html' }), text: box(BASE44).replace('<div id="root"></div>', summary), ms: 5, redirected: false });
    const r = await runTest({ url: 'https://summary.example/', fetcher, noSearch: true, maxPages: 1 });
    expect(check(r, 'one-button')?.status).toBe('unknown');
    expect(r.notes!.find((x) => x.id === 'home')!.says).toContain('arrived empty');
  });

  test('a short page that is really short is judged as it is', async () => {
    const fetcher: Fetcher = async (url) => ({ status: new URL(url).pathname === '/' ? 200 : 404, url, headers: new Headers({ 'content-type': 'text/html' }), text: '<html><head><title>Two Ovens</title><script src="/count.js"></script></head><body><h1>Opening soon</h1></body></html>', ms: 5, redirected: false });
    const r = await runTest({ url: 'https://soon.example/', fetcher, noSearch: true, maxPages: 1 });
    expect(check(r, 'one-button')?.status).toBe('fail');
  });

  test('an app with no known copy is still told that machines get nothing', async () => {
    const { r } = await run('');
    expect(check(r, 'no-js')).toMatchObject({ status: 'fail', title: 'Your home page has only 0 words without JavaScript' });
    // A tip since 28 Dec 2026, never a fault: it rests on one lab study.
    expect(check(r, 'facts')?.status).toBe('info');
    expect(check(r, 'contact')?.status).toBe('unknown');
  });

  test('when we ask as each robot, we look at what that robot is given, not at the copy', async () => {
    const { asked } = await run(LOVABLE, { '/': said('Two Ovens', HOME) });
    expect(asked.filter((a) => /GPTBot|ClaudeBot/.test(a.robot)).length).toBeGreaterThan(1);
    expect(asked.filter((a) => /GPTBot|ClaudeBot/.test(a.robot) && a.plain).length).toBe(0);
  });

  test('a builder’s own title is not what the site is', async () => {
    const { r } = await run(LOVABLE, { '/': said('Lovable App', '# Olive oil from Crete\n\nWe press it in November.\n\n'.concat('Our olive oil comes from one family farm near Chania. '.repeat(8))) });
    expect(r.context.category ?? '').not.toContain('lovable');
  });
});

test('a full page in Chinese is not called empty', async () => {
  const words = '我们每天早上七点把新鲜的面包送到您家门口。每条面包六欧元。'.repeat(12);
  const fetcher: Fetcher = async (url) => ({ status: new URL(url).pathname === '/' ? 200 : 404, url, headers: new Headers({ 'content-type': 'text/html' }), text: `<html lang="zh"><head><title>面包店</title><script src="/a.js"></script></head><body><h1>新鲜面包</h1><p>${words}</p></body></html>`, ms: 5, redirected: false });
  const r = await runTest({ url: 'https://bread.example/', fetcher, noSearch: true, maxPages: 2 });
  expect(check(r, 'no-js')?.status).toBe('pass');
});
