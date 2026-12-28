import { crawl, defaultFetcher, madeCheck, madeInput, madeWords, type Fetcher } from '@ranktape/engine';
import { readProject } from '../project';
import { bold, CliError, dim, flag, green, has, note, onOneLine, red, say, yellow, type Args } from '../ui';

const MOST = 1_000;

/**
 * ranktape made <site> [--pages 200] [--json]
 * Pages that are one page with a word swapped. Google calls them scaled content or doorways, whoever made them.
 * Exits with an error when a big part of the site is copies, so a script stops by itself.
 */
export async function madeCommand(a: Args, fetcher: Fetcher = defaultFetcher): Promise<void> {
  const site = a._[0] ?? readProject().url;
  if (!site) throw new CliError('Which site? Run: ranktape made your-site.com');
  const asked = Number(flag(a, 'pages') ?? 200);
  if (!Number.isFinite(asked) || asked < 3) throw new CliError('--pages needs a number from 3 up.');
  const c = await crawl({ url: site, fetcher, maxPages: Math.min(MOST, Math.round(asked)), ownWords: true });
  if (!c.home) throw new CliError(`${site} didn't open${c.homeError ? `: ${c.homeError}` : ` (it answered ${c.homeStatus})`}. Nothing was compared.`);
  const r = madeCheck(madeInput(c.pages));
  if (has(a, 'json')) say(JSON.stringify({ site: c.origin, opened: c.pages.length, ...r }));
  else {
    const [first, ...rest] = madeWords(r).map(onOneLine);
    const mark = r.verdict === 'mass' ? red('✗') : r.verdict === 'fine' ? green('✓') : yellow('●');
    say(`${mark} ${bold(first!)}`);
    for (const line of rest) say(`  ${line}`);
    if (r.thin) say(dim(`  ${r.thin} more ${r.thin === 1 ? 'page has' : 'pages have'} too few words of their own to compare.`));
  }
  if (c.pages.length >= asked) note(dim(`  Stopped at ${c.pages.length} pages. --pages ${Math.min(MOST, asked * 5)} reads more.`));
  if (r.verdict === 'mass') process.exitCode = 1;
}
