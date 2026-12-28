import { describe, expect, test } from 'bun:test';
import { readFileSync } from 'node:fs';
import { join } from 'node:path';
import { ownAddress } from './hosts';
import type { Fetcher } from './http';
import { runTest } from './index';

describe('the address a host gives away, and the one its owner bought', () => {
  test('a free address that names a domain of its own as the real one', () => {
    expect(ownAddress('https://two-ovens.base44.app/', 'https://www.twoovens.example/')).toBe('twoovens.example');
    expect(ownAddress('https://two-ovens.lovable.app/menu', 'https://twoovens.example/menu')).toBe('twoovens.example');
    expect(ownAddress('https://two-ovens-git-main.vercel.app/', 'https://shop.twoovens.example')).toBe('shop.twoovens.example');
  });

  test('anything else is judged as it always was', () => {
    // Its own address, none, another free one, and a real domain that points away: that last one is a true mistake.
    for (const [page, canonical] of [
      ['https://two-ovens.base44.app/', 'https://two-ovens.base44.app/'],
      ['https://two-ovens.base44.app/', '/menu'],
      ['https://two-ovens.base44.app/', ''],
      ['https://two-ovens.base44.app/', 'https://two-ovens.lovable.app/'],
      ['https://two-ovens.base44.app/', 'http://localhost:3000/'],
      ['https://two-ovens.base44.app/', 'not an address:'],
      ['https://twoovens.example/', 'https://threeovens.example/'],
      ['https://base44.app/', 'https://base44.example/'],
    ] as const)
      expect(ownAddress(page, canonical)).toBeNull();
  });
});

const WORDS = `<h1>Bread by seven</h1><p>${'We bake three loaves a night and sell them until they are gone. '.repeat(30)}</p>`;
const site = (robots: string, canonical: string): Fetcher => async (url) => {
  const { pathname } = new URL(url);
  const html = `<!doctype html><html lang="en"><head><title>Two Ovens</title><meta name="robots" content="${robots}"><link rel="canonical" href="${canonical}"></head><body>${WORDS}</body></html>`;
  const file = pathname === '/robots.txt' ? { type: 'text/plain', text: 'User-agent: *\nAllow: /' } : pathname === '/' ? { type: 'text/html', text: html } : null;
  return { status: file ? 200 : 404, url, headers: new Headers({ 'content-type': file?.type ?? 'text/html' }), text: file?.text ?? '', ms: 5, redirected: false };
};
const report = (url: string, robots: string, canonical: string) => runTest({ url, fetcher: site(robots, canonical), noSearch: true, maxPages: 3 });

describe('the whole test on such an address', () => {
  test('never says to undo what keeps the same site off Google twice', async () => {
    const r = await report('https://two-ovens.base44.app/', 'noindex, follow', 'https://twoovens.example/');
    const at = (id: string) => r.checks.find((c) => c.id === id);
    expect(at('noindex')).toMatchObject({ status: 'pass', title: 'This free address stays out of Google, so twoovens.example is the one listed' });
    expect(at('canonical')?.status).toBe('pass');
    expect(JSON.stringify(r.fixes)).not.toMatch(/noindex|canonical/);
    expect(r.notes!.find((n) => n.id === 'home')).toMatchObject({ tone: 'gap', says: 'This is your free address. Google is told that the real one is:', seen: ['twoovens.example'] });
    expect(r.limits[0]).toBe('This is a free address that names twoovens.example as the real one. If that is yours, test it instead: it is the one people find.');
  });

  // Of the 49 domains those hidden addresses named, eight led nowhere: five didn't open, three sent us back to the free one.
  const named = (own: Partial<Awaited<ReturnType<Fetcher>>>, robots = 'noindex, follow'): { fetcher: Fetcher; asked: string[] } => {
    const asked: string[] = [];
    const free = site(robots, 'https://www.twoovens.example/');
    return {
      asked,
      fetcher: async (url, o) => {
        if (new URL(url).hostname !== 'www.twoovens.example') return free(url, o);
        asked.push(url);
        return { status: 200, url, headers: new Headers({ 'content-type': 'text/html' }), text: '<h1>Bread</h1>', ms: 5, redirected: false, ...own };
      },
    };
  };
  const noindex = async (own: Partial<Awaited<ReturnType<Fetcher>>>) => {
    const { fetcher, asked } = named(own);
    const r = await runTest({ url: 'https://two-ovens.base44.app/', fetcher, noSearch: true, maxPages: 3 });
    return { ...r.checks.find((c) => c.id === 'noindex')!, limits: r.limits.join(' '), asked: asked.length };
  };

  test('hidden for a domain that leads nowhere: Google has no address at all', async () => {
    const dead = await noindex({ status: 0, error: 'getaddrinfo ENOTFOUND' });
    expect(dead).toMatchObject({ status: 'fail', title: 'This address hides itself for twoovens.example, which doesn’t open', asked: 2 });
    expect(dead.fix!.how).toContain('Connect twoovens.example to your app again');
    expect(dead.limits).not.toContain('test it instead');
    expect((await noindex({ status: 502 })).status).toBe('fail');
    const loop = await noindex({ url: 'https://two-ovens.base44.app/' });
    expect(loop).toMatchObject({ status: 'fail', title: 'This address hides itself for twoovens.example, which sends people back here', asked: 1 });
    expect(loop.fix!.how).toContain('forwards');
  });

  // Of 112 free addresses of seven builders that named a domain, 22 named one that led nowhere. Five of those domains had no
  // owner at all: the line was made up while the site was built. Until 24 December 2026 such a page passed.
  test('open to Google, and naming a domain that leads nowhere: a fault, not "one site"', async () => {
    const canonical = async (own: Partial<Awaited<ReturnType<Fetcher>>>) => {
      const r = await runTest({ url: 'https://two-ovens.replit.app/', fetcher: named(own, 'index, follow').fetcher, noSearch: true, maxPages: 3 });
      expect(r.checks.find((c) => c.id === 'noindex')!.status).toBe('pass');
      return r.checks.find((c) => c.id === 'canonical')!;
    };
    const dead = await canonical({ status: 0, error: 'getaddrinfo ENOTFOUND' });
    expect(dead).toMatchObject({ status: 'fail', title: 'Your pages name twoovens.example as the real address, and it doesn’t open' });
    expect(dead.fix!.how).toContain('made up');
    expect(dead.fix!.code!.text).toContain('https://two-ovens.replit.app/');
    const loop = await canonical({ url: 'https://two-ovens.replit.app/' });
    expect(loop).toMatchObject({ status: 'fail', title: 'Your pages name twoovens.example as the real address, and it sends people back here' });
    expect((await canonical({ status: 200 })).title).toBe('Pages name twoovens.example as their main address');
    expect((await canonical({ status: 0, error: 'Timed out' })).status).toBe('pass');
  });

  test('a slow answer or a shut door is no proof that a domain is dead', async () => {
    for (const own of [{ status: 0, error: 'Timed out' }, { status: 403 }, { status: 503 }, { status: 200 }]) expect((await noindex(own)).status).toBe('pass');
  });

  test('a real address that hides itself is still a disaster', async () => {
    const r = await report('https://twoovens.example/', 'noindex, follow', 'https://twoovens.example/');
    expect(r.checks.find((c) => c.id === 'noindex')).toMatchObject({ status: 'fail', title: 'Your home page asks to be left out of search' });
    expect(r.limits.join(' ')).not.toContain('free address');
  });
});

test('nothing in the engine or the CLI needs a newer Node than the CLI promises', () => {
  const promised = JSON.parse(readFileSync(join(import.meta.dir, '../../cli/package.json'), 'utf8')).engines.node;
  expect(promised).toBe('>=20');
  const NEWER = /\bURL\.parse\(|Promise\.(withResolvers|try)|(Object|Map)\.groupBy|Array\.fromAsync|RegExp\.escape|\bIterator\.from|new Set\([^)]*\)\.(union|intersection|difference)\(/;
  const late: string[] = [];
  for (const from of ['..', '../../cli'])
    for (const file of new Bun.Glob('src/**/*.ts').scanSync(join(import.meta.dir, from))) if (!file.endsWith('.test.ts') && NEWER.test(readFileSync(join(import.meta.dir, from, file), 'utf8').replace(/\/\*[\s\S]*?\*\//g, ''))) late.push(file);
  expect(late).toEqual([]);
});
