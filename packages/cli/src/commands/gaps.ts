import { createHash } from 'node:crypto';
import { existsSync, mkdirSync, readFileSync, renameSync, writeFileSync } from 'node:fs';
import { join, relative } from 'node:path';
import { askTyped, categoryGuesses, checkTyped, compactName, confirmCategory, customerIn, defaultFetcher, gapCard, gapsOf, LATEST_MAP, makeSuggester, openMap, orElse, parsePage, readSitemaps, saidCount, type Fetcher, type Gap, type Gaps, type Often, type Suggester, type Typed, type WebMap } from '@ranktape/engine';
import { bareDomain, ensureState, fromEnv, homeDir, readProject, reportsDir } from '../project';
import { slug } from './unanswered';
import { bold, CliError, dim, flag, green, has, list, onOneLine, progress, say, type Args } from '../ui';

/** One file, fetched once and kept: the map is read here, so what you sell is told to nobody. */
export async function theMap(step: (s: string, detail?: string) => void = () => {}, want: typeof LATEST_MAP = LATEST_MAP): Promise<WebMap> {
  const own = fromEnv('MAP');
  const file = own ?? join(homeDir(), 'maps', want.file);
  if (!existsSync(file)) {
    if (own) throw new CliError(`No map at ${own}.`);
    const res = await fetch(want.url, { redirect: 'follow' }).catch((e: Error) => {
      throw new CliError(`The map couldn't be fetched from ${new URL(want.url).host}: ${e.message}. It is needed once.`);
    });
    if (!res.ok || !res.body) throw new CliError(`The map couldn't be fetched: ${new URL(want.url).host} answered ${res.status}. Try again in a minute.`);
    const parts: Uint8Array[] = [];
    let got = 0;
    for await (const part of res.body as unknown as AsyncIterable<Uint8Array>) {
      parts.push(part);
      got += part.length;
      step('Fetching the map, once', `${(got / 1e6).toFixed(0)} of ${(want.bytes / 1e6).toFixed(0)} MB`);
    }
    const all = Buffer.concat(parts);
    if (createHash('sha256').update(all).digest('hex') !== want.sha256) throw new CliError('The map arrived damaged. Run it again.');
    mkdirSync(join(homeDir(), 'maps'), { recursive: true });
    // Written beside and moved into place, so a stopped download is never taken for a map.
    writeFileSync(`${file}.part`, all);
    renameSync(`${file}.part`, file);
  }
  try {
    return openMap(file);
  } catch (e) {
    throw new CliError(`${file} can't be read (${(e as Error).message}). Delete it and run this again.`);
  }
}

/** What a website sells, in the words people type, and the customers it has pages for already. */
export async function whatItSells(site: string, fetcher: Fetcher, suggest: Suggester | null): Promise<{ thing: string; has: string[] }> {
  const res = await fetcher(site);
  if (res.status !== 200) throw new CliError(`${bareDomain(site)} answered ${res.status || 'nothing'}. Say what you sell instead: ranktape gaps "invoicing app"`);
  const origin = new URL(res.url || site).origin;
  const home = parsePage(res.text, site, { status: res.status, ms: 0, xRobots: '', contentType: 'text/html', finalUrl: res.url || site, depth: 0 });
  const guesses = categoryGuesses(home, [], compactName(new URL(origin).hostname.replace(/^www\./, '').split('.')[0]!));
  const [thing, map] = await Promise.all([confirmCategory(guesses, suggest), readSitemaps(origin, null, fetcher).catch(orElse(null, '[gaps] its list of pages', origin))]);
  if (!thing) throw new CliError(`${bareDomain(site)} doesn't say what it is in words people type. Say it yourself: ranktape gaps "invoicing app"`);
  return { thing, has: [...new Set((map?.urls ?? []).flatMap((u) => customerIn(u) ?? []))] };
}

const n = (x: number) => x.toLocaleString('en-US');
const MONTHS = ['January', 'February', 'March', 'April', 'May', 'June', 'July', 'August', 'September', 'October', 'November', 'December'];
/** "CC-MAIN-2026-51" is the 51st week of 2026. */
export const monthOf = (crawl: string): string => {
  const [, year, week] = /(\d{4})-(\d{2})$/.exec(crawl) ?? [];
  if (!year) return crawl;
  // The 4th of January is always in week 1; back to that week's Monday.
  const day = new Date(Date.UTC(Number(year), 0, 4 + (Number(week) - 1) * 7));
  day.setUTCDate(day.getUTCDate() - ((day.getUTCDay() + 6) % 7));
  return `${MONTHS[day.getUTCMonth()]} ${day.getUTCFullYear()}`;
};

const QUIET = 'Google’s box doesn’t answer this computer right now. Wait a few minutes and run it again.';
const heard = <T>(x: T | null): T => {
  if (x === null) throw new CliError(QUIET);
  return x;
};

const DOTS = (often: Often): string => (often === null ? dim(' ? ') : `${green('●'.repeat(often))}${dim('·'.repeat(3 - often))}`);

/** The answer as lines. `checked`: how many keywords were brought in, when they were; else they came from the box. */
export function gapLines(title: string, g: Gaps, map: Pick<WebMap, 'read' | 'crawl'>, many: number, checked = 0): string[] {
  const shown = g.open.slice(0, many);
  const wide = Math.min(56, Math.max(24, ...shown.map((x) => x.search.length)));
  const row = (x: Gap) => `  ${DOTS(x.often)}  ${onOneLine(x.search).slice(0, wide).padEnd(wide)}  ${saidCount(x.sites).padStart(16)}`;
  const some = (list: Gap[], most: number, say: (x: Gap) => string) => `${list.slice(0, most).map(say).join(dim(' · '))}${list.length > most ? dim(` · ${n(list.length - most)} more`) : ''}`;
  const out = ['', `  ${bold(onOneLine(title))}`, ''];
  if (checked) {
    const part = (x: number, what: string) => `  ${String(x).padStart(4)}  ${what}`;
    out.push(part(g.open.length, green('people type it, and few have made the page')), part(g.crowded.length, 'people type it, and many have made the page'), ...(g.unknown.length ? [part(g.unknown.length, 'are too long or too rare to count')] : []), part(g.untyped.length, dim('nobody seems to type')), '');
  }
  if (shown.length) out.push(`  ${dim('typed')}${' '.repeat(wide)}${dim('websites with it')}`, ...shown.map(row));
  else out.push('  No gap here: whatever people type, many have made.');
  if (g.open.length > shown.length) out.push(dim(`       ${n(g.open.length - shown.length)} more: --many ${Math.min(200, g.open.length)}`));
  out.push('');
  if (g.crowded.length) out.push(`  ${dim('Crowded:')} ${some(g.crowded, 5, (x) => `${onOneLine(x.search)} ${dim(saidCount(x.sites))}`)}`, '');
  if (checked && g.untyped.length) out.push(`  ${dim('Nobody seems to type:')} ${some(g.untyped, 5, (x) => onOneLine(x.search))}`, '');
  out.push(dim(`  ●●● Google names it before you type a letter · ●● at its first letter · ● later`));
  out.push(dim(`  Counted in ${n(map.read)} web addresses (Common Crawl, ${monthOf(map.crawl)}). No crawl sees every page.`));
  return out;
}

/** Keywords from a file, from another program (-), or written right there with commas. */
function keywordsIn(said: string): string[] {
  const text = said === '-' ? readFileSync(0, 'utf8') : existsSync(said) ? readFileSync(said, 'utf8') : said.replace(/,/g, '\n');
  // A list as an AI writes it: numbers, dashes and quotes around the words, a table's other columns after them.
  const all = text.split('\n').map((l) => l.replace(/^\s*(?:[-*•]|\d+[.)])\s+/, '').split(/[\t|]|","/)[0]!.replace(/["“”`*]/g, '').trim().toLowerCase());
  return [...new Set(all.filter((l) => /[a-z]/.test(l) && l.length <= 100))];
}
const AT_MOST = 500;

/**
 * ranktape gaps "what you sell" | yoursite.com          what people type about it, and how many websites have made that page
 * ranktape gaps --check keywords.txt | - | "a, b, c"    the same two questions for keywords you have already
 *   [--many 15] [--has "dentists, vets"] [--picture] [--country IN] [--no-google] [--json]
 */
export async function gapsCommand(a: Args, fetcher: Fetcher = defaultFetcher, map?: WebMap, pace?: number): Promise<void> {
  const check = flag(a, 'check') ?? (has(a, 'check') ? '-' : null);
  const said = a._.join(' ').trim() || (check ? '' : readProject().category || readProject().url || '');
  if (!said && !check) throw new CliError('What do you sell? ranktape gaps "meal planner", or ranktape gaps yoursite.com');
  const many = Math.round(Number(flag(a, 'many') ?? 15));
  if (!(many >= 1 && many <= 200)) throw new CliError('--many can be 1 to 200.');
  const google = !has(a, 'no-google');
  if (!google && !check) throw new CliError('Without Google there is nothing to start from. Bring your own: ranktape gaps --check keywords.txt --no-google');
  const suggest = google ? makeSuggester(fetcher, { country: flag(a, 'country') ?? 'US', delayMs: pace }) : null;
  const p = progress();
  try {
    const isSite = !check && !/\s/.test(said) && /\.[a-z]{2,}/i.test(said);
    let title: string;
    let typed: Typed[];
    let own: string[] = [];
    if (check) {
      const list = keywordsIn(check);
      if (!list.length) throw new CliError('No keywords there. One on each line: ranktape gaps --check keywords.txt');
      if (list.length > AT_MOST) throw new CliError(`${n(list.length)} keywords. ${AT_MOST} at a time: Google’s box is asked gently.`);
      title = `${n(list.length)} ${list.length === 1 ? 'keyword' : 'keywords'}`;
      typed = suggest ? heard(await checkTyped(list, suggest, (q, at, of) => p.step('Does anybody type it?', `${at} of ${of}  ${q}`))) : list.map((search) => ({ search, often: null }));
    } else {
      if (isSite) p.step('Reading what you sell');
      const mine = isSite ? await whatItSells(/^https?:/.test(said) ? said : `https://${said}`, fetcher, suggest) : { thing: said.toLowerCase(), has: [] };
      title = mine.thing;
      own = mine.has;
      typed = heard(await askTyped(mine.thing, suggest!, (q, at, of) => p.step('Asking Google what people type', `${at} of ${of}  ${q}…`)));
      if (!typed.length) throw new CliError(`Google names nothing after “${mine.thing}”. Say it in fewer or other words, as a customer would type it.`);
    }
    const m = map ?? (await theMap(p.step));
    const gaps = gapsOf(m, typed, { has: [...own, ...(list(a, 'has') ?? [])], fold: !check });
    p.done();
    let picture = '';
    if (has(a, 'picture') && gaps.open.length) {
      ensureState();
      picture = flag(a, 'picture') ?? join(reportsDir(), `gaps-${slug(title)}.svg`);
      writeFileSync(picture, gapCard(title, gaps.open, gaps.crowded, m.read));
    }
    if (has(a, 'json')) return void say(JSON.stringify({ about: title, site: isSite ? bareDomain(said) : undefined, ...gaps, read: m.read, crawl: m.crawl, picture: picture || undefined }));
    for (const line of gapLines(title, gaps, m, many, check ? typed.length : 0)) say(line);
    if (picture) say(`\n  Picture: ${bold(relative(process.cwd(), picture) || picture)}`);
    const best = gaps.open[0];
    if (best) say(`\n  Next, what those pages leave out: ${bold(`ranktape unanswered ${isSite ? bareDomain(said) : 'yoursite.com'} --about "${best.search}"`)}\n`);
  } finally {
    p.done();
  }
}
