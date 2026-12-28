import { existsSync, mkdirSync, readFileSync, writeFileSync } from 'node:fs';
import { join, relative } from 'node:path';
import {
  apart, askSitePrompt, asMarkdown, crawl, defaultFetcher, isAside, MAP_QUESTIONS, MAP_ROUNDS, mapCard, MATCHER, movedSince, matchPrompt, nameInAddress, nextOnMap, pageFor, pool, pour, readMatches, readQuestions, rowOf, shortAddress, SITE_ASKER, siteNames, summed,
  type BlindResult, type Fetcher, type MapRow, type SitePage,
} from '@ranktape/engine';
import { currentLink, reportsDir } from '../project';
import { findTaster, type Taster } from '../taster';
import { bold, CliError, dim, flag, green, has, note, onOneLine, progress, say, yellow, type Args } from '../ui';
import { otherPages, sendOn, taste } from './blind';

const MOST_READ = 60;
/** Questions at once. Each has a search and three short answers behind it, and the AI is yours: a crowd gets told to slow down. */
const AT_ONCE = 3;

/** The site's own pages that a stranger could land on, with their words. */
export async function readSite(url: string, fetcher: Fetcher, step: (s: string, d?: string) => void): Promise<{ host: string; pages: SitePage[]; asked: number }> {
  const html = new Map<string, string>();
  const keeping: Fetcher = async (u, o) => {
    const r = await fetcher(u, o);
    if (r.status === 200 && /html/i.test(r.headers.get('content-type') ?? 'text/html')) for (const at of [u, r.url || u]) html.set(new URL(at).href, r.text);
    return r;
  };
  const c = await crawl({ url, fetcher: keeping, maxPages: MOST_READ, onPages: (now) => step('Reading your site', `${now.pages.length} pages`) });
  if (!c.home) throw new CliError(`Couldn't open ${url}: ${c.homeError || `it answered ${c.homeStatus}`}.`);
  const pages = c.pages
    .filter((p) => p.status === 200 && !/noindex/i.test(p.robots) && !isAside(new URL(p.finalUrl).pathname) && html.has(new URL(p.finalUrl).href))
    .map((p): SitePage => ({ url: p.finalUrl, title: onOneLine(p.title || p.h1[0] || ''), markdown: asMarkdown(html.get(new URL(p.finalUrl).href)!, p.finalUrl), names: siteNames(html.get(new URL(p.finalUrl).href)!), yours: true }))
    .filter((p) => p.markdown.trim().split(/\s+/).length >= 60);
  if (!pages.length) throw new CliError(`No page of ${c.host} has words before its scripts run. Most AI apps read a page the way it arrives, so they see it empty. That comes first: ranktape test ${c.host}`);
  return { host: c.host.replace(/^www\./, ''), pages, asked: c.pages.length };
}

interface Earlier {
  at: string;
  rows: MapRow[];
}
/** The map made here before, or null. A file somebody cut in half is no map. */
function earlier(file: string): Earlier | null {
  if (!existsSync(file)) return null;
  try {
    const was = JSON.parse(readFileSync(file, 'utf8')) as Partial<Earlier>;
    return typeof was.at === 'string' && Array.isArray(was.rows) && was.rows.every((r) => typeof r?.question === 'string') ? (was as Earlier) : null;
  } catch {
    return null;
  }
}

/** Yours, one on each line; the same as last time, so that two maps can be compared; or the ones your AI works out from the pages. */
async function questionsFor(a: Args, host: string, pages: SitePage[], many: number, was: Earlier | null, taster: Taster): Promise<string[]> {
  const file = flag(a, 'questions');
  if (!file && was && flag(a, 'many') === undefined) return was.rows.map((r) => r.question);
  if (file && !existsSync(file)) throw new CliError(`No file at ${file}. One question on each line.`);
  const found = file
    ? apart(readFileSync(file, 'utf8').split('\n').map((l) => l.trim()).filter(Boolean), many)
    : apart(readQuestions(await taster.ask(SITE_ASKER, askSitePrompt(pages, many)), [nameInAddress(`https://${host}/`), ...new Set(pages.flatMap((x) => x.names ?? []))], many + 2), many);
  if (!found.length) throw new CliError('Which questions should your site win? Put them in a file, one on each line, and add --questions file.txt');
  return found;
}

/**
 * ranktape blind <site> --map [--questions file.txt] [--many 8] [--fresh] [--ai claude] [--json]
 * The whole site at once: the questions its next customers ask, the page that answers each, and whether an AI uses it.
 */
export async function mapCommand(a: Args, fetcher: Fetcher = defaultFetcher, given?: Taster): Promise<void> {
  const source = a._[0] ?? flag(a, 'map');
  if (!source) throw new CliError('Which site? ranktape blind yoursite.com --map');
  const many = Math.round(Number(flag(a, 'many') ?? MAP_QUESTIONS));
  if (!(many >= 3 && many <= 20)) throw new CliError('--many can be 3 to 20 questions.');
  const t0 = Date.now();
  const taster = given ?? (await findTaster(flag(a, 'ai'), flag(a, 'model')));
  if (!taster.search && !process.env.SERPER_API_KEY && !process.env.BRAVE_API_KEY) throw new CliError(`${taster.name} can't search the web here, and a map needs the other pages for every question. A free SERPER_API_KEY or BRAVE_API_KEY finds them, or use Claude Code or Codex.`);
  const p = progress();
  try {
    p.step('Reading your site');
    const { host, pages } = await readSite(/^https?:\/\//i.test(source) ? source : `https://${source}`, fetcher, p.step);
    const dir = reportsDir();
    const file = join(dir, `blind-map-${host.replace(/[^a-z0-9]+/gi, '-')}`);
    const was = has(a, 'fresh') ? null : earlier(`${file}.json`);
    p.step(was ? 'The same questions as last time' : `${taster.name} works out what your next customers ask`);
    const questions = await questionsFor(a, host, pages, many, was, taster);
    // Yours stands for each question where it stood last time, among the same pages: otherwise two maps say how the dice fell.
    const stood = questions.map((q) => was?.rows.find((r) => r.question === q));
    const known = stood.map((r) => (r?.page ? pages.findIndex((p) => p.url === r.page) : -1));
    const matched = known.every((k) => k >= 0) ? known : readMatches(await taster.ask(MATCHER, matchPrompt(questions, pages)), questions.length, pages);
    let done = 0;
    const show = () => p.step('Blind rounds', `${done} of ${questions.length} questions`);
    show();
    const quiet = () => undefined;
    const results: Array<BlindResult | null> = questions.map(() => null);
    const rows = await pool(questions, AT_ONCE, async (question, i): Promise<MapRow> => {
      const k = known[i]! >= 0 ? known[i]! : matched[i] === undefined ? pageFor(question, pages) : matched[i]!;
      const same = stood[i]?.against;
      try {
        if (k === null) return rowOf(question, null, null);
        const mine = pages[k]!;
        const once = async (): Promise<MapRow> => {
          const { pages: rivals } = await otherPages(question, mine, same?.length ? { ...a, flags: { ...a.flags, against: same.join(',') } } : a, taster, fetcher);
          const table = [mine, ...rivals];
          results[i] = await taste(question, table, pour(question, table), MAP_ROUNDS, taster, quiet, '', 2);
          return rowOf(question, mine.url, results[i]!);
        };
        // Eight questions in a minute: a search that came back with too little, or an AI told to slow down, gets one more try.
        return await once().catch((e: Error) => (note(dim(`  Again: “${question}” (${e.message})`)), once()));
      } catch (e) {
        // One question without an answer is a gap in the map, and it says which and why.
        return rowOf(question, k === null ? null : pages[k]!.url, null, (e as Error).message);
      } finally {
        done++;
        show();
      }
    });
    p.done();
    const failed = rows.filter((r) => r.failed);
    if (failed.length === rows.length) throw new CliError(`No question could be tested. ${failed[0]!.failed}`);

    const next = nextOnMap(rows);
    // Only the same questions make two maps one story.
    const before = was && was.rows.map((r) => r.question).join('\n') === questions.join('\n') ? was : null;
    mkdirSync(dir, { recursive: true });
    const out = { site: host, taster: taster.id, at: new Date().toISOString(), rounds: MAP_ROUNDS, pages_read: pages.length, said: summed(rows), last_time: before && { at: before.at, said: summed(before.rows), ...movedSince(before.rows, rows) }, rows, next: { rewrite: next.rewrite?.question ?? null, write: next.write?.question ?? null }, seconds: Math.round((Date.now() - t0) / 1000) };
    writeFileSync(`${file}.json`, JSON.stringify(out, null, 2));
    writeFileSync(`${file}.svg`, mapCard(host, rows.filter((r) => !r.failed)));
    const link = currentLink(host);
    if (link && !has(a, 'no-publish') && link.domain.replace(/^www\./, '') === host) {
      const tested = results.flatMap((r, i) => (r ? [{ r, page: rows[i]!.page!, question: questions[i]! }] : []));
      for (const [i, t] of tested.entries()) await sendOn(link, t.page, t.question, t.r, null, '', i === tested.length - 1);
    }
    if (has(a, 'json')) return void say(JSON.stringify({ ...out, picture: `${file}.svg` }));

    say();
    say(`  ${bold(host)}  ${dim(`${questions.length} questions your next customers ask, ${MAP_ROUNDS} blind rounds each, by ${taster.name}`)}`);
    say();
    const wide = Math.min(56, Math.max(...rows.map((r) => r.question.length)));
    for (const r of rows) {
      const question = r.question.length > wide ? `${r.question.slice(0, wide - 1)}…` : r.question.padEnd(wide);
      const dots = r.failed ? yellow('?  ') : r.page ? r.by.map((on) => (on ? green('●') : dim('○'))).join('') : dim('–  ');
      const where = r.failed ? dim(`not tested: ${onOneLine(r.failed).slice(0, 90)}`) : r.page ? `${`${Math.round(r.share * 100)}%`.padStart(4)}  ${new URL(r.page).pathname}` : dim('      no page of yours answers it');
      say(`  ${dots}  ${question}  ${where}`);
    }
    say(dim('  ● an answer that used your words   % your part of the answers'));
    say();
    say(`  ${summed(rows)}.`);
    if (before) {
      const { by, luck } = movedSince(before.rows, rows);
      const how = luck > 0.1 ? 'What moved since can be luck.' : by > 0 ? 'More than luck: your part of the answers went up.' : 'More than luck: your part of the answers went down.';
      say(`  Last time, on ${new Date(before.at).toLocaleDateString('en-GB', { day: 'numeric', month: 'long' })}: ${summed(before.rows).replace(/^An AI used it/, 'used')}. ${bold(how)} ${dim('New questions: --fresh')}`);
    }
    say();
    if (next.rewrite) {
      const { question, page, best } = next.rewrite;
      say(`  ${bold('First')}  Better words for a page you have${best ? dim(`, where ${shortAddress(best.url)} is used most`) : ''}`);
      say(`         ${bold(`ranktape blind ${page} "${question}" --rewrite`)}`);
    }
    if (next.write) say(`  ${bold(next.rewrite ? 'Then ' : 'First')}  A page for “${next.write.question}”. Write it, then: ${bold(`ranktape blind draft.md "${next.write.question}"`)}`);
    if (!next.rewrite && !next.write) say(`  ${green('Nothing to win here with other words.')} What is left is being found: ${bold(`ranktape test ${host}`)}`);
    say();
    say(dim(`  The picture: ${relative(process.cwd(), `${file}.svg`)}`));
    if (!link) say(dim('  These results stay on this computer. With a RankTape account they are on your dashboard too: ranktape connect'));
    say(dim('  Three rounds say where to look. Ten say whether a new text is better.'));
    if (failed.length) note(yellow(`  ${failed.length} of ${rows.length} questions could not be tested.`));
  } finally {
    p.done();
  }
}
