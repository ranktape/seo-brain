import { afterEach, describe, expect, test } from 'bun:test';
import { mkdtempSync, readFileSync, rmSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { createHash } from 'node:crypto';
import { readMap, websitesWith, type Fetcher } from '@ranktape/engine';
import { BOX, tinyMap } from '../../engine/src/gapmap.testing';
import { gapsCommand, monthOf, theMap } from './commands/gaps';
import { parseArgs } from './ui';

const real = { fetch: globalThis.fetch, write: process.stdout.write, err: process.stderr.write, home: process.env.RANKTAPE_HOME };
const dirs: string[] = [];
const home = (): string => {
  const d = mkdtempSync(join(tmpdir(), 'gaps-'));
  dirs.push(d);
  process.env.RANKTAPE_HOME = d;
  return d;
};
afterEach(() => {
  globalThis.fetch = real.fetch;
  process.stdout.write = real.write;
  process.stderr.write = real.err;
  if (real.home === undefined) delete process.env.RANKTAPE_HOME;
  else process.env.RANKTAPE_HOME = real.home;
  delete process.env.RANKTAPE_MAP;
  for (const d of dirs.splice(0)) rmSync(d, { recursive: true, force: true });
});

const page = (text: string, status = 200) => ({ status, text, url: '', headers: {}, ms: 1 }) as unknown as Awaited<ReturnType<Fetcher>>;
/** Google's box, and one website that sells an invoicing app and has a page for dentists. */
let asked: string[] = [];
let answers = true;
const web: Fetcher = async (url) => {
  const u = new URL(url);
  if (u.host === 'suggestqueries.google.com') {
    const q = u.searchParams.get('q')!;
    asked.push(q);
    if (!answers) return page('<html>Sorry</html>', 429);
    return page(JSON.stringify([q, BOX[q] ?? (q === 'invoicing app' ? ['invoicing app', 'invoicing app free', 'invoicing app for mac'] : [])]));
  }
  if (u.pathname === '/') return { ...page('<html><head><title>Snapbill: invoicing app</title></head><body><h1>The invoicing app for people who hate paperwork</h1></body></html>'), url };
  if (u.pathname === '/sitemap.xml') return { ...page('<urlset><url><loc>https://snapbill.example/for/couples</loc></url><url><loc>https://snapbill.example/for/dentists</loc></url></urlset>'), url };
  return page('', 404);
};
async function run(...argv: string[]): Promise<string> {
  let out = '';
  asked = [];
  process.stdout.write = ((s: string) => ((out += s), true)) as typeof process.stdout.write;
  process.stderr.write = (() => true) as typeof process.stderr.write;
  await gapsCommand(parseArgs(argv), web, readMap(tinyMap()), 0);
  return out;
}
interface Answer {
  about: string;
  site?: string;
  open: Array<{ search: string; often: number | null; sites: number }>;
  crowded: Array<{ search: string }>;
  untyped: Array<{ search: string }>;
}

describe('ranktape gaps', () => {
  test('says what people type, how often, and how many websites have that page', async () => {
    home();
    const t = await run('invoicing', 'app');
    expect(t).toMatch(/●●· {2}best invoice app for vets +3\n/);
    expect(t).toMatch(/●●● {2}invoicing app for couples +0–2\n/);
    expect(t).toContain('Crowded: invoicing app for contractors 40+ · invoicing app for freelancers 120+');
    expect(t).toContain('2,362,232,526 web addresses (Common Crawl, December 2026). No crawl sees every page.');
    expect(t).toContain('ranktape unanswered yoursite.com --about "invoicing app for couples"');
    expect(asked).toHaveLength(30);
  });

  test('a website says what it sells and whom it has a page for by itself', async () => {
    home();
    const got = JSON.parse(await run('snapbill.example', '--json')) as Answer;
    expect([got.about, got.site]).toEqual(['invoicing app', 'snapbill.example']);
    expect(got.open.map((h) => h.search)).toEqual(['best invoice app for vets', 'free invoicing app without watermark']);
  });

  test('a list from an AI: what nobody types is told apart, and the asking stops at the first yes', async () => {
    const d = home();
    const file = join(d, 'k.md');
    writeFileSync(file, '1. "Invoicing app for couples"\n2. **invoicing app for contractors** | high intent\n- invoicing app for teens\n- invoicing app for teens\n\n');
    const got = JSON.parse(await run('--check', file, '--json')) as Answer;
    expect(got.open).toEqual([{ search: 'invoicing app for couples', often: 3, sites: 0 }]);
    expect(got.crowded.map((x) => x.search)).toEqual(['invoicing app for contractors']);
    expect(got.untyped.map((x) => x.search)).toEqual(['invoicing app for teens']);
    // One question answers the first two; the third is asked at its letter and whole.
    expect(asked).toEqual(['invoicing app for', 'invoicing app for t', 'invoicing app for teens']);
    const t = await run('--check', file);
    expect(t).toMatch(/3 keywords/);
    expect(t).toMatch(/1 {2}nobody seems to type\n/);
    expect(t).toContain('Nobody seems to type: invoicing app for teens');
  });

  test('without Google it counts websites only, and says nothing about what people type', async () => {
    home();
    const got = JSON.parse(await run('--check', 'invoicing app for vets, invoicing app for teens', '--no-google', '--json')) as Answer;
    expect(got.open.map((x) => [x.often, x.sites])).toEqual([[null, 3], [null, 0]]);
    expect(asked).toEqual([]);
    await expect(run('invoicing app', '--no-google')).rejects.toThrow(/Bring your own/);
  });

  test('a box that doesn’t answer is said to be silent: never "nobody types it"', async () => {
    home();
    answers = false;
    try {
      await expect(run('invoicing app')).rejects.toThrow(/doesn’t answer this computer/);
      await expect(run('--check', 'invoicing app for vets')).rejects.toThrow(/doesn’t answer this computer/);
    } finally {
      answers = true;
    }
  });

  test('what can’t be done is said in words that help', async () => {
    home();
    await expect(run('quantum llama')).rejects.toThrow(/Say it in fewer or other words/);
    await expect(run()).rejects.toThrow(/What do you sell\?/);
    await expect(run('invoicing app', '--many', '0')).rejects.toThrow(/1 to 200/);
    await expect(run('--check', Array.from({ length: 501 }, (_, i) => `word${i}`).join())).rejects.toThrow(/500 at a time/);
  });

  test('the picture has a ring where there is room, and a dot for every website', async () => {
    const at = join(home(), 'gaps.svg');
    await run('invoicing app', '--picture', at);
    const svg = readFileSync(at, 'utf8');
    expect(svg.match(/class="ring"/g)).toHaveLength(4);
    expect(svg.match(/class="on"/g)).toHaveLength(3 + 40 + 40);
    expect(svg).toContain('2.4 billion web addresses');
  });
});

describe('the map’s file', () => {
  const file = tinyMap();
  const want = { file: 'tiny.map', url: 'https://files.example/tiny.map', bytes: file.length, sha256: createHash('sha256').update(file).digest('hex') };

  test('is fetched once, checked, and kept', async () => {
    home();
    let times = 0;
    globalThis.fetch = (async () => (times++, new Response(file as BodyInit))) as unknown as typeof fetch;
    expect(websitesWith(await theMap(undefined, want), 'invoice app for vets')).toBe(3);
    expect((await theMap(undefined, want)).pages).toBeGreaterThan(20);
    expect(times).toBe(1);
  });
  test('a damaged one is thrown away, and nothing is kept', async () => {
    home();
    globalThis.fetch = (async () => new Response(file.subarray(0, 40) as BodyInit)) as unknown as typeof fetch;
    await expect(theMap(undefined, want)).rejects.toThrow(/damaged/);
    globalThis.fetch = (async () => new Response(file as BodyInit)) as unknown as typeof fetch;
    expect((await theMap(undefined, want)).pages).toBeGreaterThan(20);
  });
  test('your own map, from your own crawl, is used when you name it', async () => {
    const mine = join(home(), 'mine.map');
    writeFileSync(mine, file);
    process.env.RANKTAPE_MAP = mine;
    expect((await theMap(undefined, want)).pages).toBeGreaterThan(20);
  });
});

test('a crawl’s number is a month to a person', () => {
  expect(monthOf('CC-MAIN-2026-51')).toBe('December 2026');
  expect(monthOf('CC-MAIN-2025-05')).toBe('January 2025');
});
