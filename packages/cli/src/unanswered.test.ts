import { afterAll, afterEach, beforeAll, beforeEach, expect, test } from 'bun:test';
import { existsSync, mkdtempSync, readFileSync, rmSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import type { Fetcher } from '@ranktape/engine';
import type { Domain } from './commands/domain';
import { linksCommand } from './commands/links';
import { answerCommand, unansweredCommand } from './commands/unanswered';
import { claude, writerFor, type Runner, type Taster } from './taster';
import { parseArgs } from './ui';

const filler = 'We have been doing this for a long time and we care about every single invoice that we are asked to look at with you and yours. '.repeat(4);
const page = (title: string, body: string) => `<html><head><title>${title}</title></head><body><article><h1>${title}</h1>${body}<p>${filler}</p></article></body></html>`;
const QUESTION = 'how to put bank details on an invoice';
const SAFE = 'Is it safe to email my account number?';
let site: Record<string, string> = {};
const fresh = (): Record<string, string> => ({
  'https://mine.example/': page('Invoices by Mira', '<p>We help small shops write their first invoice.</p><a href="/late">Late invoices</a>'),
  'https://mine.example/late': page('Late invoices', '<p>Write to them on the third day.</p>'),
  'https://a.example/invoice': page('How to write an invoice', '<p>Put your bank details at the bottom of the invoice, under the total. <a href="https://source.example/">Source</a></p>'),
  'https://b.example/invoice': page('Bank details on an invoice', '<p>Put your bank details at the bottom of the invoice, next to the due date. <a href="https://c.example/">C</a></p>'),
  'https://c.example/invoice': page('Invoice basics and bank details', '<p>An invoice needs bank details and a date.</p>'),
  'https://rival.example/invoice': page('Bank details on an invoice, by InvoiceBird', '<p>InvoiceBird puts bank details on every invoice. <a href="https://source.example/">S</a></p>'),
});
const fetcher: Fetcher = async (url) => {
  if (url.startsWith('https://suggestqueries.google.com')) return { status: 200, url, headers: new Headers({ 'content-type': 'application/json' }), text: JSON.stringify(['', typed]), ms: 1 } as Awaited<ReturnType<Fetcher>>;
  const at = new URL(url).href;
  return { status: site[at] ? 200 : 404, url: at, headers: new Headers({ 'content-type': 'text/html' }), text: site[at] ?? '', ms: 1 } as Awaited<ReturnType<Fetcher>>;
};
let typed: string[] = [];

/** Stands in for the AI, by the job it is given. It finds an answer only where the words stand in its notes. */
function pretend(over: Partial<Record<'page' | 'letter' | 'about' | 'needs', string>> = {}): Taster & { asked: Array<[string, string]> } {
  const asked: Array<[string, string]> = [];
  return {
    id: 'claude', name: 'Claude', asked,
    ask: async (system, prompt) => {
      asked.push([system, prompt]);
      if (system.startsWith('You see the pages of one website. Say what subjects')) return 'invoice\nbank details';
      if (system.startsWith('You see what one website is about, and a numbered')) return '1, 2, 3';
      if (system.startsWith('People typed these')) return over.needs ?? [...prompt.matchAll(/^#(\d+)/gm)].map((m) => `#${m[1]}\n- answer | Put them at the bottom.\n- ${SAFE} | Nobody can take money with an account number.`).join('\n');
      if (system.startsWith('You check whether web pages')) {
        const notes = [...prompt.matchAll(/^\[([A-Z])\] (.*)$/gm)];
        const needs = [...prompt.split('Notes:')[0]!.matchAll(/^(\d+)\. (.*)$/gm)];
        const holds = (re: RegExp) => notes.flatMap((n) => { const m = re.exec(n[2]!); return m ? [`[${n[1]}] "${m[0]}"`] : []; }).join('; ') || 'none';
        return [`about: ${over.about ?? notes.map((n) => n[1]).join(', ')}`, ...needs.map((n) => `${n[1]}: ${holds(/safe/i.test(n[2]!) ? /nobody ever took money with it/ : /bank details at the bottom/)}`)].join('\n');
      }
      if (system.startsWith('You write one web page')) return over.page ?? `# How to put bank details on an invoice\n\nPut bank details on the invoice under the total. In nine years nobody misread it there.\n\n## ${SAFE}\n\nYes. In nine years nobody ever took money with it.\n\nMISSING: nothing`;
      if (system.startsWith('Somebody asked an AI')) {
        const notes = [...prompt.matchAll(/^\[([A-Z])\] (.*)$/gm)];
        return `It is under the total [${(notes.find((n) => /nine years/.test(n[2]!)) ?? notes[0]!)[1]}].`;
      }
      if (system.startsWith('You see what one website sells')) return /^([A-Z])\. https:\/\/rival/m.exec(prompt)?.[1] ?? 'none';
      if (system.startsWith('You write a short mail')) return over.letter ?? 'Hi,\n\nIn nine years nobody ever took money with it.\n\n(your name)';
      throw new Error(`Nobody told me this job: ${system.slice(0, 60)}`);
    },
    search: async () => ['https://a.example/invoice', 'https://mine.example/', 'https://b.example/invoice', 'https://c.example/invoice', 'https://rival.example/invoice', 'https://gone.example/'],
  };
}

let dir = '';
const home = process.env.RANKTAPE_HOME;
const from = process.cwd();
beforeAll(() => {
  dir = mkdtempSync(join(tmpdir(), 'rt-unanswered-'));
  process.env.RANKTAPE_HOME = join(dir, 'home');
  process.chdir(dir);
});
beforeEach(() => {
  rmSync(join(dir, '.ranktape'), { recursive: true, force: true });
  site = fresh();
  typed = [QUESTION, 'how to number an invoice', 'can i change an invoice after sending it', 'login'];
});
afterAll(() => {
  process.chdir(from);
  rmSync(dir, { recursive: true, force: true });
  if (home === undefined) delete process.env.RANKTAPE_HOME;
  else process.env.RANKTAPE_HOME = home;
});
afterEach(() => { process.exitCode = 0; });

async function out(run: () => Promise<void>): Promise<string> {
  const write = process.stdout.write.bind(process.stdout);
  let text = '';
  process.stdout.write = ((s: string) => ((text += s), true)) as typeof process.stdout.write;
  try {
    await run();
  } finally {
    process.stdout.write = write;
  }
  return text;
}
const look = (t: Taster, ...more: string[]) => {
  // Without the search box, which is asked politely slowly.
  writeFileSync(join(dir, 'q.txt'), typed.slice(0, 3).join('\n'));
  return out(() => unansweredCommand(parseArgs(['mine.example', '--many', '3', ...(more.includes('typed') ? [] : ['--questions', 'q.txt']), ...more.filter((m) => m !== 'typed')]), fetcher, t));
};
const answer = (t: Taster, ...more: string[]) => out(() => answerCommand(parseArgs([QUESTION, ...more]), fetcher, t));
const FORM = '.ranktape/reports/facts-how-to-put-bank-details-on-an-invoice.md';
const fillIn = () => writeFileSync(join(dir, FORM), readFileSync(join(dir, FORM), 'utf8').replace('(your answer)', 'Yes. In nine years nobody ever took money with it.'));

test('from an address to the hole: what people typed, who answers what, and what nobody says', async () => {
  const taster = pretend();
  const said = await look(taster, 'typed');
  expect(said).toContain('3 questions people type, 12 pages read');
  expect(said).toContain(`“${QUESTION}”`);
  expect(said).toContain('4 pages stand there, and 1 more couldn’t be opened. Yours is number 2.');
  expect(said).toMatch(new RegExp(`● 2 of 4 +${QUESTION}`));
  expect(said).toContain(`○ nobody   ${SAFE}`);
  expect(said).toContain('ranktape answer 1');
  expect(said).toContain("3 pages couldn't be opened");
  // What the asker needs is written down before a page is read: no page's words are in that question.
  expect(taster.asked.find(([s]) => s.startsWith('People typed'))![1]).not.toContain('bottom');
  // Nobody said it, so every page was looked at a second time.
  expect(taster.asked.filter(([s]) => s.startsWith('You check whether'))).toHaveLength(6);
  const saved = JSON.parse(readFileSync(join(dir, '.ranktape/reports/unanswered-mine-example.json'), 'utf8')) as { typed: boolean; openings: Array<{ place: number }> };
  expect([saved.typed, saved.openings[0]!.place]).toEqual([true, 2]);
  expect(readFileSync(join(dir, '.ranktape/reports/unanswered-mine-example.svg'), 'utf8')).toContain('class="hole"');
});

test('an answer deep in a page is found at the second look, and then nobody is not said', async () => {
  site['https://c.example/invoice'] = page('Invoice basics and bank details', `${'<p>Is it safe to email it? My account number, your account number: ask yourself whether to email any account number to anybody at all.</p>'.repeat(2)}<p>As for the account number, nobody ever took money with it.</p>`);
  const said = await look(pretend());
  expect(said).not.toContain('nobody   ');
  expect(said).toMatch(/●● +how to put bank details on an invoice +one page alone says 1 of 2/);
});

test('questions that mean something else to most are said to, and not offered first', async () => {
  const said = await look(pretend({ about: 'A' }));
  expect(said).toContain('means something else to most');
});

test('one page in two countries is one page', async () => {
  const taster = pretend();
  const found = await taster.search!('');
  taster.search = async () => [...found, 'https://a.example/en-de/invoice', 'https://www.a.example/en-ca/invoice/'];
  site['https://a.example/en-de/invoice'] = site['https://a.example/invoice']!;
  expect(await look(taster)).toContain('4 pages stand there');
});

test('too few pages to say “nobody”: the question is left out, with its reason', async () => {
  delete site['https://a.example/invoice'];
  await expect(look(pretend())).rejects.toThrow('only 3 of the pages there could be read');
});

test('nothing new to say: no page is written, the owner is asked instead', async () => {
  await look(pretend());
  const taster = pretend();
  const said = await answer(taster);
  expect(said).toContain('neither does anybody else. That is the page.');
  expect(said).toContain(`○ ${SAFE}`);
  expect(taster.asked).toHaveLength(0);
  expect(readFileSync(join(dir, FORM), 'utf8')).toContain('(your answer)');
  // Asked again with the form still empty: still no page, and the form isn't written over.
  writeFileSync(join(dir, FORM), `${readFileSync(join(dir, FORM), 'utf8')}\nmy own note`);
  await answer(pretend());
  expect(readFileSync(join(dir, FORM), 'utf8')).toContain('my own note');
  expect(JSON.parse(await answer(pretend(), '--json'))).toMatchObject({ needs_owner: [SAFE] });
});

test('with the owner’s fact it writes the page, tests it blind and says what it fills', async () => {
  await look(pretend());
  await answer(pretend());
  fillIn();
  const taster = pretend();
  const said = await answer(taster);
  expect(said).toContain('In nine years nobody ever took money with it.');
  expect(said).toContain('Used in 6 of 6 blind rounds');
  expect(said).toContain('It says 1 of the 1 things nobody there says.');
  expect(taster.asked.find(([s]) => s.startsWith('You write one web page'))![1]).toContain('From the owner of the website, first hand');
  expect(existsSync(join(dir, '.ranktape/reports/answer-how-to-put-bank-details-on-an-invoice.md'))).toBe(true);
});

test('a page with made-up numbers is never kept', async () => {
  await look(pretend());
  await answer(pretend());
  fillIn();
  const taster = pretend({ page: '# Bank details\n\n94% of shops do it, says Barclays.\n\nMISSING: nothing' });
  await expect(answer(taster)).rejects.toThrow('kept adding things that are in none of your facts');
  expect(taster.asked.filter(([s]) => s.startsWith('Somebody asked an AI'))).toHaveLength(0);
  expect(existsSync(join(dir, '.ranktape/reports/answer-how-to-put-bank-details-on-an-invoice.md'))).toBe(false);
});

test('in a folder connected to a dashboard the holes go there, and only for that website', async () => {
  const got: Array<{ path: string; body: { typed: boolean; openings: Array<{ question: string }> } }> = [];
  const server = Bun.serve({ port: 0, fetch: async (req) => (got.push({ path: new URL(req.url).pathname, body: (await req.json()) as (typeof got)[number]['body'] }), Response.json({ kept: 3 }, { status: 201 })) });
  Object.assign(process.env, { RANKTAPE_TOKEN: 't', RANKTAPE_SITE: 'mine.example', RANKTAPE_URL: `http://localhost:${server.port}` });
  try {
    expect(await look(pretend())).toContain('On your dashboard:');
    expect(got.map((g) => [g.path, g.body.openings.length, g.body.typed])).toEqual([['/api/sites/mine.example/unanswered', 3, false]]);
    expect(await look(pretend(), '--no-publish')).not.toContain('dashboard');
    process.env.RANKTAPE_SITE = 'other.example';
    expect(await look(pretend())).not.toContain('On your dashboard');
    expect(got).toHaveLength(1);
  } finally {
    for (const k of ['RANKTAPE_TOKEN', 'RANKTAPE_SITE', 'RANKTAPE_URL']) delete process.env[k];
    void server.stop(true);
  }
});

const MAP = async (_: string, host: string): Promise<Domain | null> => ({ 'a.example': 5_000_000, 'b.example': 900_000 })[host] ? ({ place: null, link: { host, is: 'new', then: { place: ({ 'a.example': 5_000_000, 'b.example': 900_000 })[host]! } } } as unknown as Domain) : null;
const links = (t: Taster, ...more: string[]) => out(() => linksCommand(parseArgs([QUESTION, ...more]), fetcher, t, MAP));

test('who has a reason to link: not a rival, not one that says it already, the furthest lift first', async () => {
  await look(pretend());
  await answer(pretend());
  fillIn();
  await answer(pretend());
  const said = await links(pretend(), '--page', 'https://mine.example/bank-details');
  expect(said).not.toContain('rival.example');
  expect(said.indexOf('b.example')).toBeLessThan(said.indexOf('a.example'));
  expect(said).toContain('brings you to #900,000');
  expect(said).toContain('links to 1 other websites here');
  expect(said).toContain(`leaves out: ${SAFE}`);
  expect(said).toContain('To the writer of b.example');
  expect(said).toContain('Never pay for it, never swap it');

  // The page has been changed since: it says it now, so nobody writes to them that it doesn't.
  site['https://b.example/invoice'] = page('Bank details on an invoice', '<p>Put your bank details at the bottom of the invoice. An account number is safe to email: nobody ever took money with it. <a href="https://c.example/">C</a></p>');
  expect(await links(pretend())).not.toContain('b.example/invoice');
  // A mail with a number nobody gave is not shown.
  expect(await links(pretend({ letter: 'Hi,\n\n94% of shops agree.\n\n(your name)' }))).not.toContain('94%');
});

test('the bigger model writes; when a plan has none, the small one does', async () => {
  const asked: string[] = [];
  const run: Runner = async (_, args) => {
    const model = args[args.indexOf('--model') + 1]!;
    asked.push(model);
    return { code: 0, out: JSON.stringify(model === 'sonnet' ? { is_error: true, result: 'not on your plan' } : { result: 'the page' }), err: '' };
  };
  const small = claude(run);
  expect(await (await writerFor(small, undefined, {}, run)).ask('s', 'p')).toBe('the page');
  expect(asked).toEqual(['sonnet', 'haiku']);
  // One you named is the one you get, or its own error.
  await expect((await writerFor(small, 'sonnet', {}, run)).ask('s', 'p')).rejects.toThrow('not on your plan');
});

test('without a look first, or with a wrong number, it says what to do', async () => {
  await expect(answer(pretend())).rejects.toThrow('ranktape unanswered yoursite.com');
  await look(pretend());
  await expect(out(() => answerCommand(parseArgs(['9']), fetcher, pretend()))).rejects.toThrow('1 to 3');
  await expect(out(() => unansweredCommand(parseArgs([]), fetcher, pretend()))).rejects.toThrow('Which site?');
});
