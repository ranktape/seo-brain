import { describe, expect, test } from 'bun:test';
import { mkdirSync, mkdtempSync, readFileSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { dirname, join } from 'node:path';
import { planReads, writeReads } from './reads';

const T = { server: 'https://app.example', domain: 'shop.example' };

function project(files: Record<string, string>): string {
  const dir = mkdtempSync(join(tmpdir(), 'omh-reads-'));
  for (const [name, text] of Object.entries(files)) {
    mkdirSync(dirname(join(dir, name)), { recursive: true });
    writeFileSync(join(dir, name), text);
  }
  return dir;
}

describe('seeing AI reads: the file on the site', () => {
  test('a static site on Vercel gets a middleware file that skips the API, so webhooks never pass through it', () => {
    const p = planReads(project({ 'vercel.json': '{}', 'index.html': '<html></html>' }), T);
    expect(p.platform).toBe('Vercel');
    expect(p.file).toBe('middleware.js');
    expect(p.content).toContain('https://app.example/api/bot');
    expect(p.content).toContain('"shop.example"');
    expect(p.content).toContain('(?!api/');
    expect(p.content).toContain('context.waitUntil');
  });

  test('a website kept in a folder of the repo (ClipFen keeps it in site/) gets the file there', () => {
    const dir = project({ 'site/vercel.json': '{}', 'site/index.html': '<html></html>', 'scripts/deploy.js': '', 'supabase/config.toml': '' });
    const p = planReads(dir, T);
    expect(p.platform).toBe('Vercel');
    expect(p.file).toBe('site/middleware.js');
    writeReads(dir, p);
    expect(readFileSync(join(dir, 'site/middleware.js'), 'utf8')).toContain('https://app.example/api/bot');
    expect(planReads(dir, T).already).toBe(true);
    // Two websites in one repo: no guessing.
    expect(planReads(project({ 'a/vercel.json': '{}', 'b/netlify.toml': '' }), T).file).toBeUndefined();
  });

  test('it only reports bots: a real browser is sent straight on', async () => {
    const dir = project({ 'vercel.json': '{}' });
    const plan = planReads(dir, T);
    writeReads(dir, plan);
    const sent: string[] = [];
    const realFetch = globalThis.fetch;
    globalThis.fetch = (async (url: string, init: RequestInit) => {
      sent.push(`${url} ${String(init.body)}`);
      return new Response(null, { status: 202 });
    }) as typeof fetch;
    try {
      const { default: middleware, config } = await import(join(dir, 'middleware.js'));
      const page = (ua: string) => new Request('https://shop.example/pricing', { headers: { 'user-agent': ua, 'x-forwarded-for': '203.0.113.9, 10.0.0.1' } });
      const pending: Array<Promise<unknown>> = [];
      expect(middleware(page('Mozilla/5.0 (Macintosh) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/141.0.0.0 Safari/537.36'), { waitUntil: (w: Promise<unknown>) => pending.push(w) })).toBeUndefined();
      expect(sent).toEqual([]);
      middleware(page('Mozilla/5.0 AppleWebKit/537.36; compatible; ChatGPT-User/1.0; +https://openai.com/bot'), { waitUntil: (w: Promise<unknown>) => pending.push(w) });
      await Promise.all(pending);
      expect(sent).toHaveLength(1);
      expect(sent[0]).toContain('"s":"shop.example"');
      expect(sent[0]).toContain('"u":"https://shop.example/pricing"');
      expect(sent[0]).toContain('"i":"203.0.113.9"');
      const pages = new RegExp(`^${(config.matcher as string).replace('/((', '/((')}$`);
      expect(pages.test('/pricing')).toBe(true);
      expect(pages.test('/')).toBe(true);
      expect(pages.test('/api/webhooks/dodo')).toBe(false);
      expect(pages.test('/logo.png')).toBe(false);
      expect(pages.test('/robots.txt')).toBe(false);
    } finally {
      globalThis.fetch = realFetch;
    }
  });

  test('someone sent by a link that hides its name: the tag on the page is told, on every host, and nobody else is', async () => {
    const person = 'Mozilla/5.0 (Macintosh) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/141.0.0.0 Safari/537.36';
    const ask = (h: Record<string, string>) => new Request('https://shop.example/pricing', { headers: { 'user-agent': person, 'sec-fetch-dest': 'document', ...h } });
    const cases: Array<[string, Request, string | null]> = [
      ['a hidden link', ask({ 'sec-fetch-site': 'cross-site' }), 'rt-sent'],
      ['typed', ask({ 'sec-fetch-site': 'none' }), null],
      ['a link that says who it is', ask({ 'sec-fetch-site': 'cross-site', referer: 'https://www.google.com/' }), null],
      ['another page of the site', ask({ 'sec-fetch-site': 'same-origin' }), null],
      ['a picture on another website', ask({ 'sec-fetch-site': 'cross-site', 'sec-fetch-dest': 'image' }), null],
      ['an old browser', ask({}), null],
    ];
    const load = async (files: Record<string, string>) => {
      const dir = project(files);
      const plan = planReads(dir, T);
      writeReads(dir, plan);
      return import(join(dir, plan.file!));
    };
    const vercel = (await load({ 'vercel.json': '{}' })).default as (r: Request) => Response | undefined;
    const netlify = (await load({ 'netlify.toml': '' })).default as (r: Request, c: object) => Promise<Response | undefined>;
    const cloudflare = (await load({ 'wrangler.toml': 'pages_build_output_dir = "dist"' })).onRequest as (c: object) => Promise<Response>;
    // The page itself, with a header of the site's own that must stay.
    const next = async () => new Response('<h1>Pricing</h1>', { headers: { 'x-own': 'kept', 'Server-Timing': 'cache' } });
    for (const [what, request, want] of cases) {
      const v = vercel(request);
      expect([what, v?.headers.get('Server-Timing') ?? null, v?.headers.get('x-middleware-next') ?? null]).toEqual([what, want, want && '1']);
      const n = (await netlify(request, { next })) ?? (await next());
      const c = await cloudflare({ request, next, waitUntil: () => undefined });
      for (const page of [n, c]) {
        expect([what, page.headers.get('Server-Timing')]).toEqual([what, want ? `cache, ${want}` : 'cache']);
        expect(page.headers.get('x-own')).toBe('kept');
        expect(await page.text()).toBe('<h1>Pricing</h1>');
      }
    }
  });

  test('a failed report never breaks the page', async () => {
    const dir = project({ 'vercel.json': '{}' });
    writeReads(dir, planReads(dir, T));
    const realFetch = globalThis.fetch;
    globalThis.fetch = (async () => {
      throw new Error('server down');
    }) as unknown as typeof fetch;
    try {
      const { default: middleware } = await import(join(dir, 'middleware.js'));
      const page = new Request('https://shop.example/', { headers: { 'user-agent': 'GPTBot/1.2' } });
      expect(await middleware(page)).toBeUndefined();
    } finally {
      globalThis.fetch = realFetch;
    }
  });

  test('it never overwrites a middleware file the site already has: it says what to add', () => {
    const before = 'export default function middleware() {}\n';
    const dir = project({ 'vercel.json': '{}', 'middleware.ts': before });
    const p = planReads(dir, T);
    expect(p.file).toBeUndefined();
    expect(p.manual).toContain('middleware.ts already exists');
    writeReads(dir, p);
    expect(readFileSync(join(dir, 'middleware.ts'), 'utf8')).toBe(before);
  });

  test('running it twice changes nothing', () => {
    const dir = project({ 'vercel.json': '{}' });
    writeReads(dir, planReads(dir, T));
    expect(planReads(dir, T).already).toBe(true);
  });

  test('a Vercel project kept in a folder gets the file in that folder', () => {
    const p = planReads(project({ '.vercel/project.json': JSON.stringify({ settings: { rootDirectory: 'site' } }), 'site/index.html': '' }), T);
    expect(p.file).toBe('site/middleware.js');
  });

  test('Next.js: the right name for its version, and inside src when the app lives there', () => {
    expect(planReads(project({ 'package.json': JSON.stringify({ dependencies: { next: '^15.1.0' } }) }), T).file).toBe('middleware.js');
    expect(planReads(project({ 'package.json': JSON.stringify({ dependencies: { next: '^16.0.0' } }) }), T).file).toBe('proxy.js');
    expect(planReads(project({ 'package.json': JSON.stringify({ dependencies: { next: '15.0.0' } }), 'src/app/page.tsx': '' }), T).file).toBe('src/middleware.js');
  });

  test('Netlify and Cloudflare Pages get their own kind of file', () => {
    expect(planReads(project({ 'netlify.toml': '' }), T).file).toBe('netlify/edge-functions/ranktape-reads.js');
    expect(planReads(project({ 'wrangler.toml': 'pages_build_output_dir = "dist"' }), T).file).toBe('functions/_middleware.js');
  });

  test('anywhere else, it explains how instead of guessing', () => {
    const p = planReads(project({ 'index.html': '' }), T);
    expect(p.file).toBeUndefined();
    expect(p.manual).toContain('https://app.example/api/bot');
    expect(planReads(project({ 'wrangler.toml': 'main = "src/index.js"' }), T).manual).toContain('ctx.waitUntil');
  });
});
