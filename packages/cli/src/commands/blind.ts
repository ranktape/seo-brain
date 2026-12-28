import { existsSync, mkdirSync, readFileSync, writeFileSync } from 'node:fs';
import { basename, join, relative } from 'node:path';
import {
  ASKER, askPrompt, asMarkdown, blindCard, byLuck, countUp, defaultFetcher, makeSearcher, MOST_PAGES, nameInAddress, pool, pour, readQuestions, readRewrite, readRound, rewritePrompt, ROUNDS, roundsOf, shortAddress, siteNames, TASTER, whyNot, withNewLines, WRITER,
  type BlindPage, type BlindResult, type Fetcher, type Glass, type Reason, type Rewrite, type Said,
} from '@ranktape/engine';
import { call, trackUrl } from '../api';
import { currentLink, readFed, reportsDir, type SiteLink } from '../project';
import { findTaster, type Taster } from '../taster';
import { bold, CliError, dim, flag, green, has, list, note, onOneLine, progress, say, yellow, type Args } from '../ui';

const isUrl = (s: string): boolean => /^https?:\/\//i.test(s);
const wordsIn = (s: string): number => (s.trim() ? s.trim().split(/\s+/).length : 0);
/** Fewer than this and a page had nothing to say before its scripts ran, or wasn't a page. */
const THIN = 60;
const AT_ONCE = 4;
const OTHERS = 7;

export async function openPage(url: string, fetcher: Fetcher, seen?: (html: string, at: string) => void): Promise<(BlindPage & { title?: string }) | { url: string; why: string }> {
  const r = await fetcher(url, { timeoutMs: 12_000, maxBytes: 3_000_000 });
  if (r.error || r.status >= 400 || !r.text) return { url, why: r.error ?? `answered ${r.status}` };
  if (!/html|markdown|text\/plain/i.test(r.headers.get('content-type') ?? 'text/html')) return { url, why: 'not a page' };
  const markdown = /^\s*</.test(r.text) ? asMarkdown(r.text, r.url || url) : r.text;
  seen?.(r.text, r.url || url);
  return wordsIn(markdown) < THIN ? { url, why: 'no words on it before its scripts run' } : { url: r.url || url, markdown, names: siteNames(r.text), title: titleOf(r.text) };
}

/** What a page calls itself, on one line. */
const titleOf = (html: string): string => onOneLine(/<title[^<>]{0,200}>([^<]{1,300})/i.exec(html.slice(0, 200_000))?.[1] ?? '');

/** Your page: an address or a file. */
async function yourPage(source: string, fetcher: Fetcher): Promise<BlindPage> {
  if (existsSync(source)) {
    const text = readFileSync(source, 'utf8');
    return { url: basename(source), markdown: /^\s*</.test(text) ? asMarkdown(text, 'http://localhost/') : text, names: siteNames(text), yours: true };
  }
  const url = isUrl(source) ? source : `https://${source}`;
  if (!URL.canParse(url) || !/[.:]/.test(new URL(url).host)) throw new CliError(`“${source}” is neither a file here nor an address.`);
  const page = await openPage(url, fetcher);
  if ('why' in page) {
    if (page.why.startsWith('no words')) throw new CliError(`${url} has almost no words before its scripts run. Most AI apps read a page the way it arrives, so they see it empty. That comes first: send the text with the page (ranktape test ${source} shows what is missing).`);
    throw new CliError(`Couldn't open ${url}: ${page.why}.`);
  }
  return { ...page, yours: true };
}

/** The pages that stand beside yours: named by you, from a search key, or found by your AI's own web search. */
export async function otherPages(question: string, mine: BlindPage, a: Args, taster: Taster, fetcher: Fetcher): Promise<{ pages: BlindPage[]; from: string; missed: string[] }> {
  const named = (list(a, 'against') ?? []).map((u) => (isUrl(u) ? u : `https://${u}`));
  let urls = named;
  let from = 'the pages you named';
  if (!urls.length) {
    const { search, source } = makeSearcher(fetcher, { serper: process.env.SERPER_API_KEY, brave: process.env.BRAVE_API_KEY, fed: readFed() });
    urls = (await search?.(question))?.map((r) => r.url) ?? [];
    from = source;
  }
  if (!urls.length && taster.search) {
    urls = await taster.search(question);
    // Now and then an AI answers without having searched. Once more is enough: it then knows it was asked for pages.
    if (urls.length < 3) urls = [...new Set([...urls, ...(await taster.search(question))])];
    from = `${taster.name}’s own web search`;
  }
  if (!urls.length) throw new CliError('Which pages answer the same question? Name a few: --against https://a.com/page,https://b.com/page (three or more). A free SERPER_API_KEY or BRAVE_API_KEY finds them by itself.');
  // Two pages of one site would share the picks between them, so a search gives each site one place. Yours has one already.
  const own = nameInAddress(mine.url);
  const sites = new Set(own ? [own] : []);
  const wanted = [...new Set(urls)]
    .filter((u) => {
      if (!URL.canParse(u) || u === mine.url) return false;
      if (named.length) return true;
      const site = nameInAddress(u) || new URL(u).host;
      return !sites.has(site) && Boolean(sites.add(site));
    })
    .slice(0, named.length ? MOST_PAGES - 1 : 12);
  const opened = await pool(wanted, 6, (u) => openPage(u, fetcher));
  const pages = opened.filter((p): p is BlindPage => !('why' in p)).slice(0, named.length ? MOST_PAGES - 1 : OTHERS);
  const missed = opened.flatMap((p) => ('why' in p ? [`${shortAddress(p.url)} (${p.why})`] : []));
  if (pages.length < 2) throw new CliError(`Only ${pages.length} of the ${wanted.length} other pages could be read, and a test needs two or more. ${missed.length ? `Not read: ${missed.join(', ')}. ` : ''}Name others with --against url,url.`);
  return { pages, from, missed };
}

/** One tasting: every round is a new question to the AI. An answer that names no note is asked once more, then left out. */
export async function taste(question: string, pages: BlindPage[], glasses: Glass[], rounds: number, taster: Taster, step: (s: string, detail?: string) => void, label: string, least = 5): Promise<BlindResult> {
  const dealt = roundsOf(question, glasses, rounds);
  let done = 0;
  let stopped: Error | null = null;
  const show = () => step(label, `${'●'.repeat(done)}${'○'.repeat(rounds - done)}`);
  show();
  const said = await pool(dealt, AT_ONCE, async (r): Promise<Said[] | null> => {
    if (stopped) return null;
    try {
      const got = readRound(await taster.ask(TASTER, r.prompt), r.order) ?? readRound(await taster.ask(TASTER, r.prompt), r.order);
      done++;
      show();
      return got;
    } catch (e) {
      stopped ??= e as Error;
      return null;
    }
  });
  const result = countUp(question, pages, glasses, said);
  // A few rounds lost is a smaller test, and it says so. Most of them lost is no test.
  if (result.rounds < Math.min(least, rounds)) throw stopped ?? new CliError(`${taster.name} answered without saying which notes it used, in ${rounds - result.rounds} of ${rounds} rounds. Try another one with --ai or --model.`);
  if (stopped) note(yellow(`  ${rounds - result.rounds} rounds went unanswered: ${(stopped as Error).message}`));
  return result;
}

const dots = (by: boolean[], yours: boolean): string => by.map((on) => (on ? (yours ? green('●') : '●') : dim('○'))).join('');

function printCount(r: BlindResult): void {
  const all = r.pages.map((p) => p.url);
  const wide = Math.max(...r.pages.map((p) => `${p.picked} of ${r.rounds}`.length));
  for (const p of r.pages) {
    const name = onOneLine(shortAddress(p.url, all));
    say(`  ${`${p.picked} of ${r.rounds}`.padStart(wide)}  ${dots(p.by, p.yours)}  ${`${Math.round(p.share * 100)}%`.padStart(4)}  ${p.yours ? `${bold(name)}  ${green('you')}` : name}`);
  }
  say(dim(`  ● a round it was used in   % its part of all ${r.rounds} answers`));
}

/** "1 time in 90", for a number people can picture. */
export const luckWords = (p: number): string => (p > 0.2 ? 'Luck alone does that often, so don’t count on it yet. --rounds 30 tells you more.' : `Luck alone would do that ${p < 0.001 ? 'less than once in a thousand times' : `about 1 time in ${Math.round(1 / p)}`}.`);

/** Writes the new paragraph. A number or a name that isn't on the page sends it back once, and then it is refused. */
async function rewrite(question: string, mine: BlindPage, why: Reason[], took: string[], taster: Taster): Promise<Rewrite> {
  const prompt = rewritePrompt(question, mine.markdown, why, took);
  const first = readRewrite(await taster.ask(WRITER, prompt), mine.markdown);
  if (!first.invented.length) return first;
  return readRewrite(await taster.ask(WRITER, `${prompt}\n\nYour last try had things that are nowhere on the page: ${first.invented.join(', ')}. Write it again without them.`), mine.markdown);
}

/** The lines the AI was given, for a person to read: a heading said once, and no full stop before a colon. */
export function forReading(lines: string): string {
  let head = '';
  return onOneLine(lines)
    .split(' … ')
    .map((part) => {
      const said = /^([^:]{3,120}): /.exec(part)?.[1] ?? '';
      const again = said !== '' && said === head;
      head = said;
      return again ? part.slice(said.length + 2) : part.replace(/^([^:]{3,120})\.: /, '$1: ');
    })
    .join(' … ');
}

/** To the dashboard this folder is connected to, when the page is that website's. */
export async function sendOn(link: SiteLink, page: string, question: string, before: BlindResult, after: BlindResult | null, words: string, tell = true): Promise<void> {
  const count = (r: BlindResult) => ({ pages: r.pages.map((p) => ({ url: p.url, yours: p.yours, parts: p.parts, line: p.line })) });
  try {
    await call(link, 'POST', '/blind', { page, question, before: count(before), ...(after ? { after: count(after), words } : {}) });
    if (tell) note(`  On your dashboard: ${trackUrl(link, '&tab=answers')}`);
  } catch (e) {
    note(`  Kept here, but it could not be sent to your dashboard: ${(e as Error).message}`);
  }
}

const slug = (s: string): string => s.toLowerCase().replace(/[^\p{L}\p{N}]+/gu, '-').replace(/^-|-$/g, '').slice(0, 60) || 'question';

/**
 * ranktape blind <page or file> ["the question"] [--against url,url] [--rewrite | --with new.md] [--rounds 10] [--ai claude] [--model x] [--json]
 * Ten blind rounds: your lines among the lines of the pages that answer the same question, names off, shuffled. Your own
 * AI writes the answer each time, and we count whose lines it used.
 */
export async function blindCommand(a: Args, fetcher: Fetcher = defaultFetcher, given?: Taster): Promise<void> {
  const source = a._[0];
  if (!source) throw new CliError('Which page? ranktape blind yoursite.com/pricing "how much does a wedding photographer cost"  [--against url,url] [--rewrite]');
  const rounds = Math.round(Number(flag(a, 'rounds') ?? ROUNDS));
  if (!(rounds >= 5 && rounds <= 50)) throw new CliError('--rounds can be 5 to 50.');
  const newWords = flag(a, 'with');
  if (newWords && !existsSync(newWords)) throw new CliError(`No file at ${newWords}.`);
  const t0 = Date.now();
  const taster = given ?? (await findTaster(flag(a, 'ai'), flag(a, 'model')));
  const p = progress();
  try {
    p.step('Opening your page');
    const mine = await yourPage(source, fetcher);
    // `--rewrite "the question"` puts the question behind the flag.
    let question = onOneLine(a._.slice(1).join(' ') || flag(a, 'rewrite') || '');
    let others: string[] = [];
    if (!question) {
      p.step(`${taster.name} reads it to find what its next customer asks`);
      [question = '', ...others] = readQuestions(await taster.ask(ASKER, askPrompt(mine.markdown)), [nameInAddress(mine.url), ...(mine.names ?? [])]);
      if (!question) throw new CliError('Which question should this page win? Put it behind the address, in quotes.');
    }
    p.step('Finding the pages that answer the same question');
    const { pages: rivals, from, missed } = await otherPages(question, mine, a, taster, fetcher);
    const pages = [mine, ...rivals];
    const glasses = pour(question, pages);
    const before = await taste(question, pages, glasses, rounds, taster, p.step, 'Blind rounds');
    const best = before.best!;
    const behind = before.you!.share < best.share;
    const why = behind ? whyNot(question, glasses[0]!.text, glasses[best.page]!.text) : [];

    let made: Rewrite | null = null;
    if (newWords) made = { text: readFileSync(newWords, 'utf8').trim(), missing: [], invented: [] };
    else if (has(a, 'rewrite')) {
      p.step(`${taster.name} writes it again, with facts from your page only`);
      made = await rewrite(question, mine, why, before.pages.filter((x) => !x.yours && x.line).slice(0, 4).map((x) => x.line), taster);
    }
    let after: BlindResult | null = null;
    if (made && !made.invented.length) {
      const next = [withNewLines(mine, made.text), ...rivals];
      after = await taste(question, next, pour(question, next), rounds, taster, p.step, 'The same rounds with the new words');
    }
    p.done();

    const luck = after ? byLuck(before.you!.parts, after.you!.parts) : null;
    const out = {
      question, taster: taster.id, at: new Date().toISOString(), found_by: from, not_read: missed, before, after, luck, why,
      rewrite: made, lines: glasses.map((g) => ({ url: pages[g.page]!.url, text: g.text })), other_questions: others, seconds: Math.round((Date.now() - t0) / 1000),
    };
    const dir = reportsDir();
    mkdirSync(dir, { recursive: true });
    const file = join(dir, `blind-${slug(nameInAddress(mine.url) || mine.url)}-${slug(question)}`);
    writeFileSync(`${file}.json`, JSON.stringify(out, null, 2));
    writeFileSync(`${file}.svg`, blindCard(before, after));
    const link = isUrl(mine.url) ? currentLink(new URL(mine.url).hostname) : null;
    if (link && !has(a, 'no-publish') && new URL(mine.url).hostname.replace(/^www\./, '') === link.domain.replace(/^www\./, '')) await sendOn(link, mine.url, question, before, after, made?.text ?? '');
    if (has(a, 'json')) return void say(JSON.stringify({ ...out, picture: `${file}.svg` }));

    say();
    say(`  ${bold(`“${question}”`)}`);
    say(dim(`  ${before.rounds} rounds, no names, a new order each time. ${taster.name} wrote the answer and we counted whose lines it used.`));
    say();
    printCount(before);
    say();
    const all = before.pages.map((x) => x.url);
    if (best.line && best.picked > 0) {
      say(`  ${bold('What it kept using')}  ${dim(`${onOneLine(shortAddress(best.url, all))}, ${best.lineIn} of ${before.rounds}`)}`);
      say(`  “${onOneLine(best.line)}”`);
      say();
    }
    if (behind) {
      say(`  ${bold('What it saw of yours')}`);
      const words = forReading(glasses[0]!.text);
      say(`  “${words.length > 320 ? `${words.slice(0, 320).replace(/\s\S*$/, '')}…` : words}”`);
      for (const r of why) say(`  ${yellow('→')} ${r.says} ${dim(r.fix)}`);
      say();
    }
    if (made?.invented.length) say(`  ${yellow('The new paragraph was thrown away.')} It had things that are nowhere on your page: ${made.invented.join(', ')}. Add the facts to your page first, or write it yourself and test it with --with new.md.`);
    if (after) {
      say(`  ${bold('The same rounds with the new words')}`);
      printCount(after);
      say();
      const up = after.you!.share - before.you!.share;
      const part = (c: BlindResult) => `${Math.round(c.you!.share * 100)}%`;
      say(`  ${bold(`${before.you!.picked} of ${before.rounds} → ${after.you!.picked} of ${after.rounds}`)}, and ${part(before)} → ${part(after)} of the answer.  ${up > 0 ? luckWords(luck!) : 'No better, so keep what you have.'}`);
      if (!newWords && up > 0) {
        say();
        say(`  ${made!.text}`);
      }
    }
    if (made?.missing.length) say(`\n  ${bold('Only you know this, and readers want it')}  ${made.missing.join('; ')}`);
    say();
    if (!made && behind) say(`  Next: ${bold(`ranktape blind ${source} "${question}" --rewrite`)}`);
    if (others.length) say(dim(`  Other things people ask that this page could win: ${others.map((q) => `“${q}”`).join(', ')}`));
    say(dim(`  The picture: ${relative(process.cwd(), `${file}.svg`)}`));
    say(dim('  This says whether your words win once an AI has them in front of it. Whether it finds your page is ranking: ranktape test.'));
  } finally {
    p.done();
  }
}
