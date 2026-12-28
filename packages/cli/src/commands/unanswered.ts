import { existsSync, readdirSync, readFileSync, statSync, writeFileSync } from 'node:fs';
import { createInterface } from 'node:readline/promises';
import { join, relative } from 'node:path';
import {
  answerPrompt, apart, asForm, askSitePrompt, checkDraft, defaultFetcher, factsFor, filled, holeCard, LEAST_READ, makeSearcher, makeSuggester, nameInAddress, NEEDER, needPrompt, nobodySays, notesFor, OPEN_QUESTIONS, openingOf, PAGE_WRITER, PICKER, pickPrompt, pool, pour,
  meansOther, readAbout, readAnswers, READER, readNeeds, readPage, readPicks, readPrompt, readQuestions, readSeeds, SEEDER, seedPrompt, shortAddress, SITE_ASKER, together, typedAround, typedQuestions, whyNot, widestFirst,
  type Answered, type BlindPage, type BlindResult, type Fetcher, type Need, type Opening, type SitePage, type Stands, type Written,
} from '@ranktape/engine';
import { call, trackUrl } from '../api';
import { currentLink, ensureState, readFed, reportsDir, type SiteLink } from '../project';
import { findTaster, writerFor, type Taster } from '../taster';
import { bold, canAsk, CliError, dim, flag, green, has, note, onOneLine, progress, say, yellow, type Args } from '../ui';
import { openPage, taste } from './blind';
import { readSite } from './blindmap';

/** Questions at once: each has a search, ten pages and one or two answers of your own AI behind it. */
const AT_ONCE = 8;
const LOOK_AT = 12;
const READ = 9;
/** Passages of every page for a need, the second time it is looked for. */
const DEEPER = 5;
export const slug = (s: string): string => s.toLowerCase().replace(/[^\p{L}\p{N}]+/gu, '-').replace(/^-|-$/g, '').slice(0, 60) || 'site';
export const fileFor = (host: string): string => join(reportsDir(), `unanswered-${slug(host)}.json`);
export const here = (file: string): string => relative(process.cwd(), file) || file;

export interface Saved {
  site: string;
  at: string;
  /** did the questions come from a search box, or from your AI's own head? */
  typed: boolean;
  found_by: string;
  /** the site in its own words, for telling a rival from a reader */
  about?: string;
  openings: Opening[];
}

/** What people type around the site's subjects, and which of it is worth a page here. */
async function whatPeopleType(a: Args, pages: SitePage[], many: number, taster: Taster, fetcher: Fetcher, step: (s: string, d?: string) => void): Promise<{ questions: string[]; typed: boolean }> {
  const file = flag(a, 'questions');
  if (file) {
    if (!existsSync(file)) throw new CliError(`No file at ${file}. One question on each line.`);
    return { questions: apart(readFileSync(file, 'utf8').split('\n').map((l) => l.trim()).filter(Boolean), many), typed: false };
  }
  const about = flag(a, 'about');
  step(`${taster.name} works out what your next customers type about`);
  const seeds = about ? about.split(',').map((s) => s.trim()).filter(Boolean) : readSeeds(await taster.ask(SEEDER, seedPrompt(pages)));
  const suggest = makeSuggester(fetcher, { country: flag(a, 'country') });
  const asked = seeds.flatMap((s) => typedAround(s));
  let done = 0;
  const lists = await Promise.all(asked.map(async (q) => {
    const got = (await suggest(q, 'google')) ?? (await suggest(q, 'duckduckgo')) ?? [];
    step('What people really type', `${++done} of ${asked.length}`);
    return got;
  }));
  // Taken in turns from every subject, or the first subject would fill the list.
  const deep = Math.max(0, ...lists.map((l) => l.length));
  const found = typedQuestions(Array.from({ length: deep }, (_, k) => lists.flatMap((l) => (l[k] ? [l[k]] : []))).flat());
  if (found.length >= many) {
    step(`${taster.name} picks the ones worth a page of yours`);
    const picks = readPicks(await taster.ask(PICKER, pickPrompt(pages, found, many * 2)), found, many);
    if (picks.length >= 3) return { questions: apart(picks, many), typed: true };
  }
  note(yellow('  The search box gave too little to choose from, so your AI thinks up the questions itself.'));
  return { questions: apart(readQuestions(await taster.ask(SITE_ASKER, askSitePrompt(pages, many)), [], many + 2), many), typed: false };
}

export interface PageOne {
  pages: Stands[];
  missed: string[];
  place: number | null;
  from: string;
}
/** Two pages of one site at most: a forum or a help centre may hold half of a page one, and each of its pages says something else. */
const FROM_ONE_SITE = 2;
/** The pages a search gives for a question, opened. Yours is left out and its place kept. */
export async function pageOne(question: string, host: string, taster: Taster, fetcher: Fetcher, seen?: (html: string, at: string) => void): Promise<PageOne> {
  const { search, source } = makeSearcher(fetcher, { serper: process.env.SERPER_API_KEY, brave: process.env.BRAVE_API_KEY, fed: readFed() });
  let urls = (await search?.(question))?.map((r) => r.url) ?? [];
  let from = source;
  if (!urls.length && taster.search) {
    urls = await taster.search(question);
    if (urls.length < LEAST_READ) urls = [...new Set([...urls, ...(await taster.search(question))])];
    from = `${taster.name}’s own web search`;
  }
  const hostOf = (u: string) => (URL.canParse(u) ? new URL(u).host.replace(/^www\./, '') : '');
  const place = urls.findIndex((u) => hostOf(u) === host);
  const own = nameInAddress(`https://${host}/`) || host;
  const from1 = new Map<string, number>();
  const copies = new Set<string>();
  const wanted = urls.filter((u) => {
    const site = nameInAddress(u) || hostOf(u);
    if (site === '' || site === own) return false;
    // "/en-ca/invoice-details" and "/en-de/invoice-details" are one page in two countries, and one answer.
    const copy = `${site} ${new URL(u).pathname.replace(/\/+$/, '').split('/').pop()}`;
    if (copies.has(copy)) return false;
    copies.add(copy);
    from1.set(site, (from1.get(site) ?? 0) + 1);
    return from1.get(site)! <= FROM_ONE_SITE;
  }).slice(0, LOOK_AT);
  const opened = await pool(wanted, 6, (u) => openPage(u, fetcher, seen));
  return {
    pages: opened.filter((p): p is Stands => !('why' in p)).slice(0, READ),
    missed: opened.flatMap((p) => ('why' in p ? [`${shortAddress(p.url)} (${p.why})`] : [])),
    place: place < 0 ? null : place + 1,
    from,
  };
}

/** One question: its page one, read once for every need, and a second time for the needs nobody seemed to meet. */
export async function lookAt(question: string, needs: Need[], own: SitePage[], found: Pick<PageOne, 'pages' | 'missed' | 'place'>, taster: Taster): Promise<Opening> {
  const table: Stands[] = [...found.pages, { url: '', markdown: together(own), yours: true }];
  let about: number[] | null = null;
  const read = async (which: Need[], each: number): Promise<Answered[][]> => {
    const notes = notesFor(which, table, each);
    const said = await taster.ask(READER, readPrompt(question, which, notes));
    about ??= readAbout(said, table.length);
    return readAnswers(said, which.length, notes);
  };
  const seen = await read(needs, 1);
  const others = (k: number) => seen[k]!.filter((x) => !table[x.page]!.yours).length;
  // "Nobody says it" is a big thing to say: five times as much of every page is put on the table before it is said.
  const again = needs.map((_, k) => k).filter((k) => others(k) < 2);
  if (again.length) {
    const more = await read(again.map((k) => needs[k]!), DEEPER);
    again.forEach((k, i) => seen[k]!.push(...more[i]!.filter((x) => !seen[k]!.some((y) => y.page === x.page))));
  }
  return openingOf(question, needs, seen, table, { ...found, about });
}

/** Needs only one page meets: nobody there to agree with it. */
const thin = (o: Opening): number => o.needs.filter((n) => n.by.length === 1).length;
const holes = (o: Opening): string => o.needs.map((n) => (n.by.length ? dim('●') : green('○'))).join('');

/**
 * ranktape unanswered <site> [--many 10] [--about "late fees, invoices"] [--questions file.txt] [--country IN] [--ai claude] [--no-publish] [--json]
 * The questions people type that nobody on page one has answered, the widest hole first.
 */
export async function unansweredCommand(a: Args, fetcher: Fetcher = defaultFetcher, given?: Taster): Promise<void> {
  const source = a._[0];
  if (!source) throw new CliError('Which site? ranktape unanswered yoursite.com');
  const many = Math.round(Number(flag(a, 'many') ?? OPEN_QUESTIONS));
  if (!(many >= 1 && many <= 20)) throw new CliError('--many can be 1 to 20 questions.');
  const t0 = Date.now();
  const taster = given ?? (await findTaster(flag(a, 'ai'), flag(a, 'model')));
  if (!taster.search && !process.env.SERPER_API_KEY && !process.env.BRAVE_API_KEY) throw new CliError(`${taster.name} can't search the web here, and this needs the pages that stand there for every question. A free SERPER_API_KEY or BRAVE_API_KEY does it, or --ai claude or codex.`);
  const p = progress();
  try {
    p.step('Reading your site');
    const { host, pages } = await readSite(/^https?:\/\//i.test(source) ? source : `https://${source}`, fetcher, p.step);
    const { questions, typed } = await whatPeopleType(a, pages, many, taster, fetcher, p.step);
    if (!questions.length) throw new CliError('Nothing to look up. Say what your customers type about: --about "late fees, unpaid invoices"');
    // Written down before any page is read. In two halves, while the first searches are already on their way.
    const half = Math.ceil(questions.length / 2);
    const needs = [questions.slice(0, half), questions.slice(half)].map((some) => (some.length ? taster.ask(NEEDER, needPrompt(some)).then((t) => ({ of: readNeeds(t, some) }), (e: Error) => ({ e })) : Promise.resolve({ of: [] as Need[][] })));
    let done = 0;
    let read = 0;
    let from = '';
    const show = () => p.step('Reading what stands there', `${done} of ${questions.length} questions, ${read} pages`);
    show();
    const all = await pool(questions, AT_ONCE, async (question, i): Promise<Opening> => {
      const failed = (why: string): Opening => ({ question, needs: [], pages: [], missed: [], place: null, about: null, open: 0, failed: why });
      const once = async (): Promise<Opening> => {
        const found = await pageOne(question, host, taster, fetcher);
        if (found.pages.length < LEAST_READ) throw new CliError(`only ${found.pages.length} of the pages there could be read`);
        const written = await needs[i < half ? 0 : 1]!;
        if ('e' in written) throw written.e;
        const wants = written.of[i % half]!;
        if (!wants.length) throw new CliError('your AI could not say what the asker needs');
        const o = await lookAt(question, wants, pages, found, taster);
        from = found.from;
        read += found.pages.length;
        const [first] = nobodySays(o);
        if (first && !meansOther(o)) p.found({ tone: 'gap', says: `“${question}”: none of ${o.pages.length} pages says`, seen: [first.ask] });
        return o;
      };
      try {
        return await once().catch((e: Error) => (note(dim(`  Again: “${question}” (${e.message})`)), once()));
      } catch (e) {
        return failed((e as Error).message);
      } finally {
        done++;
        show();
      }
    });
    p.done();
    const openings = widestFirst(all);
    const looked = openings.filter((o) => !o.failed);
    if (!looked.length) throw new CliError(`No question could be looked at. ${openings[0]!.failed}`);
    ensureState();
    const out: Saved & Record<string, unknown> = { site: host, at: new Date().toISOString(), typed, found_by: from, about: `${host}: ${onOneLine(pages[0]!.title)}. ${onOneLine(factsFor('what is this and who is it for', [], pages.slice(0, 3), 60)).slice(0, 400)}`, ai: taster.id, pages_read: read, seconds: Math.round((Date.now() - t0) / 1000), openings };
    const file = fileFor(host);
    writeFileSync(file, JSON.stringify(out, null, 2));
    const top = looked[0]!;
    const picture = file.replace(/\.json$/, '.svg');
    writeFileSync(picture, holeCard(top));
    const link = currentLink(host);
    const sent = link && !has(a, 'no-publish') && link.domain.replace(/^www\./, '') === host ? await sendOn(link, typed, looked) : null;
    if (has(a, 'json')) return void say(JSON.stringify({ ...out, picture }));

    say();
    say(`  ${bold(host)}  ${dim(`${looked.length} questions ${typed ? 'people type' : 'to look at'}, ${read} pages read`)}`);
    say();
    if (nobodySays(top).length) printOpening(top);
    else say(`  Every one of these is answered somewhere already. Ask about something else: ${bold('--about "…"')}`);
    if (looked.length > 1) {
      say();
      const wide = Math.min(58, Math.max(...looked.map((o) => o.question.length)));
      for (const [i, o] of looked.entries()) say(`  ${String(i + 1).padStart(2)}  ${holes(o)}${' '.repeat(Math.max(1, 8 - o.needs.length))}${(o.question.length > wide ? `${o.question.slice(0, wide - 1)}…` : o.question).padEnd(wide)}  ${dim(meansOther(o) ? 'means something else to most' : nobodySays(o).length ? `nobody says ${nobodySays(o).length} of ${o.needs.length}` : thin(o) ? `one page alone says ${thin(o)} of ${o.needs.length}` : 'answered')}`);
      say(dim(`  ${green('○')}${dim(' something the asker needs that no page there says')}`));
    }
    say();
    if (nobodySays(top).length) say(`  Next: ${bold('ranktape answer 1')}  ${dim('asks you what only you know, writes the page and tests it against these')}`);
    if (!typed && !flag(a, 'questions')) say(dim('  These questions are your AI’s own, not from a search box.'));
    const blind = looked.reduce((n, o) => n + o.missed.length, 0);
    if (blind) say(dim(`  ${blind} pages couldn't be opened, and an answer may stand on one of them. Which: ${here(file)}`));
    say(dim(`  Found with ${from}. The picture: ${here(picture)}`));
    if (sent) say(dim(`  ${sent}`));
    for (const o of openings.filter((x) => x.failed)) note(yellow(`  Not looked at: “${o.question}”, ${o.failed}.`));
  } finally {
    p.done();
  }
}

/** To the dashboard this folder is connected to: the questions, the pages and the words that answer. */
async function sendOn(link: SiteLink, typed: boolean, openings: Opening[]): Promise<string> {
  try {
    await call(link, 'POST', '/unanswered', { typed, openings });
    return `On your dashboard: ${trackUrl(link, '&tab=keywords')}`;
  } catch (e) {
    return `Kept here, but it could not be sent to your dashboard: ${(e as Error).message}`;
  }
}

function printOpening(o: Opening): void {
  say(`  ${bold(`“${o.question}”`)}`);
  say(dim(`  ${o.pages.length} pages stand there${o.missed.length ? `, and ${o.missed.length} more couldn’t be opened` : ''}.${o.place ? ` Yours is number ${o.place}.` : ''}`));
  const urls = o.pages.map((x) => x.url);
  for (const n of o.needs) {
    const who = n.by.length ? `${n.by.length} of ${o.pages.length}` : 'nobody';
    say(`  ${n.by.length ? dim('●') : green('○')} ${who.padEnd(8)} ${n.ask}`);
    if (n.by.length) say(dim(`             “${cut(n.by[0]!.words, 86)}” ${shortAddress(n.by[0]!.url, urls)}`));
    if (n.yours) say(`             ${green('you:')} “${cut(n.yours, 86)}”`);
  }
}
export const cut = (s: string, most: number): string => (s.length > most ? `${s.slice(0, most).replace(/\s\S*$/, '')}…` : s);

// ---- the page that fills it --------------------------------------------------------------------------------------

/** The last look, or the one for the site you name. */
export function lastLook(site?: string): Saved {
  const dir = reportsDir();
  const files = site ? [fileFor(site.replace(/^https?:\/\//, '').replace(/^www\./, '').replace(/\/.*$/, ''))] : existsSync(dir) ? readdirSync(dir).filter((f) => /^unanswered-.*\.json$/.test(f)).map((f) => join(dir, f)) : [];
  const file = files.filter((f) => existsSync(f)).sort((x, y) => statSync(y).mtimeMs - statSync(x).mtimeMs)[0];
  if (!file) throw new CliError('Look for the questions first: ranktape unanswered yoursite.com');
  try {
    return JSON.parse(readFileSync(file, 'utf8')) as Saved;
  } catch {
    throw new CliError(`${here(file)} can't be read. Look again: ranktape unanswered yoursite.com`);
  }
}
export function chosen(looked: Saved, which: string): Opening {
  const n = Number(which || 1);
  const o = Number.isInteger(n) ? looked.openings[n - 1] : looked.openings.find((x) => x.question.toLowerCase() === which.toLowerCase());
  if (!o || o.failed) throw new CliError(`Which question? 1 to ${looked.openings.filter((x) => !x.failed).length}, or its own words in quotes. They are in ${here(fileFor(looked.site))}`);
  return o;
}

export const formFor = (question: string): string => join(reportsDir(), `facts-${slug(question)}.md`);
export const draftFor = (question: string): string => join(reportsDir(), `answer-${slug(question)}.md`);
/** What the owner said: the form as far as it was filled in, or a file of their own, whole. */
export function ownersFacts(file: string): string {
  if (!existsSync(file)) return '';
  const text = readFileSync(file, 'utf8');
  return /^## /m.test(text) ? filled(text) : text.trim();
}

async function askOwner(ask: string[]): Promise<string> {
  const rl = createInterface({ input: process.stdin, output: process.stderr });
  const got: string[] = [];
  try {
    note(`\n  ${bold('Only you know this.')} ${dim('Say it as you would to a customer. Enter skips one.')}`);
    for (const q of ask) {
      const said = (await rl.question(`\n  ${q}\n  > `)).trim();
      if (said) got.push(`${q}\n\n${said}`);
    }
  } finally {
    rl.close();
  }
  return got.join('\n\n');
}

const TRIES = 3;
const TRY_ROUNDS = 5;

/**
 * ranktape answer [1 | "the question"] [--site x] [--facts file.md] [--out page.md] [--tries 3] [--json]
 * Writes the page for a hole: asks you for what no page says, writes with your facts only, and sets it blind among the
 * pages that stand there until an AI uses it more than any of them.
 */
export async function answerCommand(a: Args, fetcher: Fetcher = defaultFetcher, given?: Taster): Promise<void> {
  const looked = lastLook(flag(a, 'site'));
  const o = chosen(looked, a._.join(' ').trim());
  const tries = Math.round(Number(flag(a, 'tries') ?? TRIES));
  if (!(tries >= 1 && tries <= 6)) throw new CliError('--tries can be 1 to 6.');
  const taster = given ?? (await findTaster(flag(a, 'ai'), flag(a, 'model')));
  const writer = given ?? (await writerFor(taster, flag(a, 'writer') ?? flag(a, 'model')));
  const form = flag(a, 'facts') ?? formFor(o.question);
  if (flag(a, 'facts') && !existsSync(form)) throw new CliError(`No file at ${form}.`);
  const none = nobodySays(o);
  const ask = none.filter((n) => !n.yours).map((n) => n.ask);
  let owner = ownersFacts(form);
  if (!owner && ask.length && canAsk() && !has(a, 'json')) owner = await askOwner(ask);

  // Without one thing the others don't say, this would be their page in other words, and there is no reason to rank it.
  if (!owner && !none.some((n) => n.yours)) {
    ensureState();
    const why = none.length ? 'Your site doesn’t say these yet, and neither does anybody else. That is the page.' : 'Everything the asker needs is already said by others. What do you know about it that they don’t?';
    const questions = ask.length ? ask : [`What do you know about “${o.question}” from your own work that these pages don’t say?`];
    if (!existsSync(form)) writeFileSync(form, asForm(o.question, questions));
    if (has(a, 'json')) return void say(JSON.stringify({ question: o.question, needs_owner: questions, form, then: `ranktape answer "${o.question}"` }));
    say(`\n  ${bold(`“${o.question}”`)}\n  ${why}\n`);
    for (const q of questions) say(`  ${green('○')} ${q}`);
    say(`\n  Fill them in: ${bold(here(form))}\n  Then again:   ${bold(`ranktape answer "${o.question}"`)}\n`);
    return;
  }

  const p = progress();
  try {
    p.step('Reading your site');
    const { pages } = await readSite(`https://${looked.site}`, fetcher, p.step);
    p.step('Opening the pages that stand there');
    const rivals = (await pool(o.pages.slice(0, 8), 6, (x) => openPage(x.url, fetcher))).filter((x): x is BlindPage => !('why' in x));
    if (rivals.length < 2) throw new CliError('The pages that stood there can’t be opened now. Look again: ranktape unanswered ' + looked.site);
    const facts = factsFor(o.question, o.needs, pages);
    const known = [o.question, ...o.needs.map((n) => n.ask), owner, facts, pages.map((x) => x.title).join(' ')].join('\n');
    let best: { page: Written; count: BlindResult } | null = null;
    let wrong: string[] = [];
    let made = 0;
    const strong = (c: BlindResult) => c.you!.share >= (c.best?.share ?? 0) && c.you!.picked === c.rounds;
    const against = async (markdown: string, label: string, rounds: number) => {
      const table = [{ url: `https://${looked.site}/`, markdown, yours: true, names: pages[0]!.names }, ...rivals];
      const glasses = pour(o.question, table);
      return { glasses, count: await taste(o.question, table, glasses, rounds, taster, p.step, label, 3) };
    };
    for (let t = 1; t <= tries; t++) {
      p.step(`${writer.name} writes it`, `try ${t}`);
      const page = readPage(await writer.ask(PAGE_WRITER, answerPrompt(o, facts, owner, wrong)), known);
      if (page.invented.length) {
        wrong = [`It had things nobody told you: ${page.invented.join(', ')}. Leave them out.`];
        continue;
      }
      made++;
      const { glasses, count } = await against(page.markdown, `Blind rounds, try ${t}`, TRY_ROUNDS);
      if (!best || count.you!.share > best.count.you!.share) best = { page, count };
      if (strong(count)) break;
      const draft = checkDraft({ text: page.markdown, query: o.question });
      wrong = [
        ...whyNot(o.question, glasses[0]!.text, glasses[count.best!.page]!.text).map((r) => `${r.says} ${r.fix}`),
        ...(count.best!.line ? [`Readers kept using this line of another page. Answer the same thing from your own facts: “${count.best!.line}”`] : []),
        ...draft.tests.filter((x) => x.verdict === 'fix').slice(0, 3).map((x) => x.says),
      ];
    }
    if (!best) throw new CliError(`${taster.name} kept adding things that are in none of your facts, ${tries} times. Tell it more: ${here(form)}`);
    // The best of a few tries was partly lucky. New rounds, that chose nothing, say what it is really worth.
    const { count } = await against(best.page.markdown, 'New rounds for the best one', TRY_ROUNDS + 1);
    const holesLeft = none.map((n): Need => ({ ask: n.ask, like: '' }));
    const notes = notesFor(holesLeft, [{ url: '', markdown: best.page.markdown }], 3);
    const says = holesLeft.length ? readAnswers(await taster.ask(READER, readPrompt(o.question, holesLeft, notes)), holesLeft.length, notes).filter((x) => x.length).length : 0;
    p.done();
    ensureState();
    const file = flag(a, 'out') ?? draftFor(o.question);
    writeFileSync(file, `${best.page.markdown}\n`);
    const result = { question: o.question, page: file, tries: made, rounds: count.rounds, used: count.you!.picked, share: count.you!.share, best_other: count.best && { url: count.best.url, share: count.best.share }, holes: none.length, filled: says, missing: best.page.missing };
    if (has(a, 'json')) return void say(JSON.stringify(result));
    say(`\n  ${bold(`“${o.question}”`)}\n`);
    say(best.page.markdown.split('\n').map((l) => `  ${l}`).join('\n'));
    say();
    say(`  ${bold(`Used in ${count.you!.picked} of ${count.rounds} blind rounds`)}, ${Math.round(count.you!.share * 100)}% of the answer.${count.best ? dim(` The next best, ${shortAddress(count.best.url)}: ${Math.round(count.best.share * 100)}%.`) : ''}`);
    if (none.length) say(`  It says ${says} of the ${none.length} things nobody there says.`);
    if (best.page.missing.length) say(`  ${yellow('Still missing, and only you know it:')} ${onOneLine(best.page.missing.join('; '))}`);
    say();
    say(`  Read it as if a customer wrote it, then: ${bold(`ranktape write ${here(file)} --query "${o.question}"`)}`);
    say(`  When it is live:  ${bold(`ranktape links "${o.question}" --page https://${looked.site}/…`)}  ${dim('who has a reason to link to it')}`);
  } finally {
    p.done();
  }
}
