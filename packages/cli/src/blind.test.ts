import { afterAll, afterEach, beforeAll, expect, test } from 'bun:test';
import { mkdtempSync, readFileSync, rmSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import type { Fetcher } from '@ranktape/engine';
import { blindCommand, forReading, luckWords } from './commands/blind';
import { mapCommand } from './commands/blindmap';
import { claude, codex, findTaster, gemini, linksIn, ollama, ollamaModel, openai, type Runner, type Taster } from './taster';
import { parseArgs } from './ui';

const filler = 'We have been doing this for a long time and we care about every single day that we are asked to be there with you and yours. '.repeat(4);
const SITES: Record<string, string> = {
  'https://mine.example/': `<main><h1>Moments by Mira</h1><p>A seamless experience for your wedding. Our packages start at $2,400 for eight hours.</p><h2>Our story</h2><p>${filler}</p></main>`,
  'https://knot.example/cost': `<main><h1>Wedding photographer cost</h1><p>Most couples pay $2,900 for a wedding photographer for eight hours.</p><p>${filler}</p></main>`,
  'https://zola.example/cost': `<main><h1>What it costs</h1><p>A wedding photographer costs from $1,500 to $6,000 in the US.</p><p>${filler}</p></main>`,
  'https://empty.example/': '<main><div id="root"></div></main>',
};
const fetcher: Fetcher = async (url) => ({ status: SITES[url] ? 200 : 404, url, headers: new Headers({ 'content-type': 'text/html' }), text: SITES[url] ?? '', ms: 1 }) as Awaited<ReturnType<Fetcher>>;

/** Uses the notes that hold a dollar sign, as an AI asked about a cost would; `takes` says which words win. */
function pretend(takes: RegExp, paragraph = ''): Taster & { asked: string[] } {
  const asked: string[] = [];
  return {
    id: 'claude',
    name: 'Claude',
    asked,
    ask: async (system, prompt) => {
      asked.push(prompt);
      if (system.startsWith('You edit')) return paragraph;
      if (system.startsWith('You read a web page')) return 'how much does a wedding photographer cost\nwedding photographer for a small wedding';
      const notes = [...prompt.matchAll(/^\[([A-Z])\] (.*)$/gm)];
      return notes.filter((n) => takes.test(n[2]!)).map((n) => `A wedding photographer costs that much [${n[1]}].`).join(' ') || `Nobody says [${notes[0]![1]}].`;
    },
    search: async () => ['https://knot.example/cost', 'https://www.knot.example/cost.md', 'https://zola.example/cost', 'https://mine.example/', 'https://gone.example/'],
  };
}

let dir = '';
const home = process.env.RANKTAPE_HOME;
const from = process.cwd();
beforeAll(() => {
  dir = mkdtempSync(join(tmpdir(), 'rt-blind-'));
  // Never the links of whoever runs the tests.
  process.env.RANKTAPE_HOME = join(dir, 'home');
  process.chdir(dir);
});
afterAll(() => {
  process.chdir(from);
  rmSync(dir, { recursive: true, force: true });
  if (home === undefined) delete process.env.RANKTAPE_HOME;
  else process.env.RANKTAPE_HOME = home;
});
afterEach(() => { process.exitCode = 0; });

async function run(argv: string[], taster: Taster): Promise<string> {
  const write = process.stdout.write.bind(process.stdout);
  let out = '';
  process.stdout.write = ((s: string) => ((out += s), true)) as typeof process.stdout.write;
  try {
    await blindCommand(parseArgs(argv), fetcher, taster);
  } finally {
    process.stdout.write = write;
  }
  return out;
}

test('nothing but an address: it finds the question and the pages, counts, and says why yours was left', async () => {
  const taster = pretend(/pay \$/);
  const out = await run(['mine.example/'], taster);
  expect(out).toContain('“how much does a wedding photographer cost”');
  expect(out).toMatch(/10 of 10 {2}●{10} {2}100% {2}knot\.example/);
  expect(out).toMatch(/ 0 of 10 {2}○{10} {4}0% {2}mine\.example {2}you/);
  expect(out).toContain('Most couples pay $2,900 for a wedding photographer for eight hours.”');
  expect(out).toContain('“seamless”');
  expect(out).toContain('ranktape blind mine.example/ "how much does a wedding photographer cost" --rewrite');
  // The AI was never told whose lines are whose, and your own site didn't come in twice.
  for (const p of taster.asked.slice(1)) {
    expect(p).not.toMatch(/mine|knot|zola|\.example/i);
    expect(p.match(/^\[[A-Z]\]/gm)).toHaveLength(3);
  }
});

test('the rewrite: before and after, how likely luck is, what only the owner knows, and a picture', async () => {
  const good = 'A wedding photographer costs from $2,400 for eight hours with us.\nMISSING: how long until the photos arrive';
  const out = await run(['https://mine.example/', 'how much does a wedding photographer cost', '--rewrite'], pretend(/costs? from|pay \$/, good));
  expect(out).toContain('0 of 10 → 10 of 10');
  expect(out).toContain('Luck alone would do that less than once in a thousand times.');
  expect(out).toContain('A wedding photographer costs from $2,400 for eight hours with us.');
  expect(out).toContain('how long until the photos arrive');
  const svg = readFileSync(join(dir, /The picture: (.*\.svg)/.exec(out)![1]!), 'utf8');
  expect(svg).toContain('yours, before');
  expect(svg.match(/class="you"/g)).toHaveLength(10);
});

test('a rewrite with a number that is not on the page is thrown away, and never tested', async () => {
  const taster = pretend(/costs? from|pay \$/, 'A wedding photographer costs from $999, and 500 couples agree.\nMISSING: nothing');
  const out = await run(['https://mine.example/', 'how much does a wedding photographer cost', '--rewrite', '--json'], taster);
  const r = JSON.parse(out) as { after: unknown; rewrite: { invented: string[] } };
  expect(r.after).toBeNull();
  expect(r.rewrite.invented).toEqual(['999', '500']);
  // Sent back once, with what was wrong.
  expect(taster.asked.filter((p) => p.includes('nowhere on the page'))).toHaveLength(1);
});

test('your own new words, from a file', async () => {
  writeFileSync(join(dir, 'new.md'), 'A wedding photographer costs from $2,400 for eight hours.');
  const out = await run(['https://mine.example/', 'how much does a wedding photographer cost', '--with', 'new.md', '--against', 'knot.example/cost,https://zola.example/cost'], pretend(/costs? from/));
  expect(out).toContain('0 of 10 → 10 of 10');
});

test('a page that is empty before its scripts run says so, and nothing is asked', async () => {
  const taster = pretend(/x/);
  await expect(run(['https://empty.example/', 'any question'], taster)).rejects.toThrow('almost no words before its scripts run');
  expect(taster.asked).toHaveLength(0);
});

test('an AI that stops working is heard, not counted as a loss', async () => {
  const broken: Taster = { ...pretend(/x/), ask: async () => { throw new Error('You have used your limit'); } };
  await expect(run(['https://mine.example/', 'any question here'], broken)).rejects.toThrow('You have used your limit');
});

test('in a folder connected to a dashboard the count goes there, and only for that website', async () => {
  const got: Array<{ path: string; body: { page: string; words?: string; before: { pages: Array<{ yours: boolean; parts: number[] }> }; after?: unknown } }> = [];
  const server = Bun.serve({ port: 0, fetch: async (req) => (got.push({ path: new URL(req.url).pathname, body: (await req.json()) as (typeof got)[number]['body'] }), Response.json({}, { status: 201 })) });
  Object.assign(process.env, { RANKTAPE_TOKEN: 't', RANKTAPE_SITE: 'mine.example', RANKTAPE_URL: `http://localhost:${server.port}` });
  try {
    const good = 'A wedding photographer costs from $2,400 for eight hours with us.\nMISSING: nothing';
    await run(['https://mine.example/', 'how much does a wedding photographer cost', '--rewrite'], pretend(/costs? from|pay \$/, good));
    expect(got).toHaveLength(1);
    expect(got[0]!.path).toBe('/api/sites/mine.example/blind');
    expect(got[0]!.body).toMatchObject({ page: 'https://mine.example/', words: 'A wedding photographer costs from $2,400 for eight hours with us.' });
    expect(got[0]!.body.before.pages.find((p) => p.yours)!.parts).toEqual(Array(10).fill(0));
    await run(['https://mine.example/', 'how much does a wedding photographer cost', '--no-publish'], pretend(/costs? from/));
    await run(['https://knot.example/cost', 'how much does a wedding photographer cost'], pretend(/costs? from/));
    expect(got).toHaveLength(1);
  } finally {
    for (const k of ['RANKTAPE_TOKEN', 'RANKTAPE_SITE', 'RANKTAPE_URL']) delete process.env[k];
    await server.stop(true);
  }
});

test('the lines, for a person to read', () => {
  expect(forReading('Get found.: One thing. … Get found.: Another. … Prices: $5')).toBe('Get found: One thing. … Another. … Prices: $5');
});

test('how likely luck is, in words', () => {
  expect(luckWords(0.35)).toContain('don’t count on it yet');
  expect(luckWords(0.0115)).toBe('Luck alone would do that about 1 time in 87.');
});

test('each AI is asked its own way, from an empty folder, with the page on standard input and never in the command', async () => {
  const seen: Array<{ cmd: string; args: string[]; input: string; cwd: string }> = [];
  const runner: Runner = async (cmd, args, input, cwd) => {
    seen.push({ cmd, args, input, cwd });
    if (cmd === 'codex') writeFileSync(args[args.indexOf('-o') + 1]!, 'from codex');
    return { code: 0, out: cmd === 'claude' ? '{"is_error":false,"result":"from claude"}' : cmd === 'gemini' ? 'Loaded.\n{"response":"from gemini"}' : '', err: '' };
  };
  const words = 'the page; $(rm -rf /)';
  expect(await claude(runner).ask('sys', words)).toBe('from claude');
  expect(await codex(runner).ask('sys', words)).toBe('from codex');
  expect(await gemini(runner).ask('sys', words)).toBe('from gemini');
  for (const s of seen) {
    expect(s.args.join(' ')).not.toContain('rm -rf');
    expect(s.input).toContain(words);
    expect(s.cwd).toContain('ranktape-blind-');
  }
  // No tools for the one that reads strangers' words.
  expect(seen[0]!.args[seen[0]!.args.indexOf('--tools') + 1]).toBe('');
  expect(seen[1]!.args).toContain('read-only');
  expect(seen[1]!.args).toContain('--ignore-user-config');
  expect(seen[1]!.args).toContain('web_search="disabled"');
  // The search is another question, and the only one that may look at the web.
  expect(await codex(runner).search!('wedding photographer cost')).toEqual([]);
  expect(seen[3]!.args).toContain('web_search="live"');
});

test('an AI that says no is quoted', async () => {
  const no: Runner = async () => ({ code: 1, out: '{"is_error":true,"result":"Not logged in. Run /login"}', err: '' });
  await expect(claude(no).ask('s', 'p')).rejects.toThrow('Claude Code said: Not logged in. Run /login');
  const signIn: Runner = async () => ({ code: 41, out: '', err: 'Loading.\n{\n  "session_id": "x",\n  "error": { "type": "Error", "message": "Please set an Auth method", "code": 41 }\n}\n' });
  await expect(gemini(signIn).ask('s', 'p')).rejects.toThrow('Gemini CLI said: Please set an Auth method');
  const gone: Runner = async () => ({ code: 127, out: '', err: 'spawn codex ENOENT' });
  await expect(codex(gone).ask('s', 'p')).rejects.toThrow('spawn codex ENOENT');
});

test('Ollama and OpenAI answer over HTTP; thinking out loud is left out', async () => {
  expect(await ollama('qwen', undefined, async () => ({ message: { content: '<think>hm [A]</think>It is $5 [B].' } })).ask('s', 'p')).toBe('It is $5 [B].');
  let sent: unknown;
  expect(await openai('k', 'm', 'https://x.example/v1/', async (url, body) => ((sent = { url, body }), { choices: [{ message: { content: 'yes' } }] })).ask('s', 'p')).toBe('yes');
  expect(sent).toMatchObject({ url: 'https://x.example/v1/chat/completions', body: { model: 'm' } });
});

test('a name nobody knows, and links in an answer', async () => {
  await expect(findTaster('grok')).rejects.toThrow('Not “grok”');
  expect(linksIn('1. https://a.com/x.\n2. [b](https://b.com/y)\nhttps://a.com/x')).toEqual(['https://a.com/x', 'https://b.com/y']);
});

test('Ollama that is off, or has no model, is told apart, and nobody is left guessing', async () => {
  const server = Bun.serve({ port: 0, fetch: (r) => Response.json({ models: new URL(r.url).pathname === '/full/api/tags' ? [{ name: 'gemma3:4b' }] : [] }) });
  const at = `http://127.0.0.1:${server.port}`;
  expect(await ollamaModel(`${at}/full`)).toEqual({ model: 'gemma3:4b' });
  expect(await ollamaModel(at)).toEqual({ why: 'Ollama runs, but has no model yet: ollama pull gemma3' });
  await server.stop(true);
  expect(((await ollamaModel(at)) as { why: string }).why).toContain("doesn't answer on this computer");
});

test('the whole site: its questions, the page for each, who is used, and what to do first', async () => {
  const words = (n: number) => 'We have been doing this for a long time and we care about every single day that we are asked to be there. '.repeat(n);
  const site: Record<string, string> = {
    'https://shop.example/': `<html><head><title>Mira Weddings</title><meta property="og:site_name" content="Mira Weddings"></head><body><nav><a href="/prices">Prices</a><a href="/privacy">Privacy</a><a href="/hidden">Hidden</a></nav><main><h1>Moments by Mira</h1><p>${words(4)}</p></main></body></html>`,
    'https://shop.example/prices': `<html><head><title>What a wedding photographer costs</title></head><body><main><h1>Prices</h1><p>Eight hours with a wedding photographer cost $1,900.</p><p>${words(4)}</p></main></body></html>`,
    'https://shop.example/privacy': `<html><head><title>Privacy</title></head><body><main><h1>Privacy</h1><p>${words(4)}</p></main></body></html>`,
    'https://shop.example/hidden': `<html><head><title>Hidden</title><meta name="robots" content="noindex"></head><body><main><h1>Hidden</h1><p>${words(4)}</p></main></body></html>`,
  };
  const both: Fetcher = async (url, o) => {
    const at = new URL(url).href;
    return at.startsWith('https://shop.example') ? ({ status: site[at] ? 200 : 404, url: at, headers: new Headers({ 'content-type': 'text/html' }), text: site[at] ?? '', ms: 1 } as Awaited<ReturnType<Fetcher>>) : fetcher(url, o);
  };
  const taster = pretend(/\$1,900/);
  const plain = taster.ask;
  let list = '';
  taster.ask = async (system, prompt) => {
    if (system.startsWith('You see the pages of one website and say')) return ((list = prompt), 'how much does a wedding photographer cost\ncost of a wedding photographer\nis mira weddings any good\nhow to choose a wedding photographer\nwedding drone rules in the uk');
    if (system.startsWith('You see the pages of one website, each')) return '1: /prices\n2: /\n3: none';
    return plain(system, prompt);
  };
  const map = async (...more: string[]) => {
    const write = process.stdout.write.bind(process.stdout);
    let out = '';
    process.stdout.write = ((s: string) => ((out += s), true)) as typeof process.stdout.write;
    try {
      await mapCommand(parseArgs(['shop.example', '--map', ...more]), both, taster);
    } finally {
      process.stdout.write = write;
    }
    return out;
  };
  const out = await map();
  // What strangers don't look for stays out: the small print, and a page that asks not to be found.
  expect(list).toContain('What a wedding photographer costs');
  expect(list).not.toMatch(/Privacy|Hidden/);
  expect(out).toMatch(/●●● {2}how much does a wedding photographer cost +100% {2}\/prices\n/);
  // The pretend AI names the first note when it likes none, and yours stood first once.
  expect(out).toMatch(/○○● {2}how to choose a wedding photographer +33% {2}\/\n/);
  expect(out).toMatch(/– {4}wedding drone rules in the uk +no page of yours answers it/);
  expect(out).not.toContain('cost of a wedding photographer');
  expect(out).toContain('An AI used it every time for 1 of 3 questions, and 1 has no page yet.');
  expect(out).toContain('ranktape blind https://shop.example/ "how to choose a wedding photographer" --rewrite');
  expect(out).toContain('A page for “wedding drone rules in the uk”');
  const saved = JSON.parse(readFileSync(join(dir, '.ranktape/reports/blind-map-shop-example.json'), 'utf8')) as { rows: unknown[]; next: { rewrite: string } };
  expect([saved.rows.length, saved.next.rewrite]).toEqual([3, 'how to choose a wedding photographer']);

  // Again, after the prices moved to the home page: the same questions, and what it was last time.
  site['https://shop.example/'] = site['https://shop.example/']!.replace('</h1>', '</h1><p>Eight hours with a wedding photographer cost $1,900. How to choose one: ask for a whole wedding, not the best pictures.</p>');
  list = '';
  const again = await map();
  expect(list).toBe('');
  expect(again).toContain('An AI used it every time for 2 of 3 questions, and 1 has no page yet.');
  expect(again).toMatch(/Last time, on \d+ \w+: used every time for 1 of 3 questions/);
  expect(await map('--fresh')).not.toContain('Last time');
  expect(list).not.toBe('');
  // A search that breaks once is tried again; one that keeps breaking is a gap, and the map says so.
  const search = taster.search!;
  let broken = 1;
  taster.search = async (q) => (broken-- > 0 ? Promise.reject(new Error('told to slow down')) : search(q));
  expect(await map('--fresh')).toContain('for 2 of 3 questions, and 1 has no page yet.');
  taster.search = async (q) => (q.startsWith('how to choose') ? Promise.reject(new Error('told to slow down')) : search(q));
  const gap = await map('--fresh');
  expect(gap).toContain('for 1 of 2 questions, and 1 has no page yet (1 could not be tested).');
  expect(gap).toMatch(/\? {4}how to choose a wedding photographer .*not tested: told to slow down/);
  taster.search = search;
  writeFileSync(join(dir, '.ranktape/reports/blind-map-shop-example.json'), '{"at": "2026-');
  expect(await map()).not.toContain('Last time');
});

test('an AI that forgot to search is asked once more', async () => {
  const taster = pretend(/pay \$/);
  const found = taster.search!;
  let times = 0;
  taster.search = async (q) => (++times === 1 ? [] : found(q));
  expect(await run(['mine.example/', 'wedding photographer cost'], taster)).toMatch(/10 of 10 .* knot\.example/);
  taster.search = async () => (times++, []);
  await expect(run(['mine.example/', 'wedding photographer cost'], taster)).rejects.toThrow('Name a few: --against');
  expect(times).toBe(4);
});
