import { existsSync, readFileSync } from 'node:fs';
import { checkDraft, defaultFetcher, parsePage, pool, type DraftReport, type Fetcher } from '@ranktape/engine';
import { bold, CliError, dim, flag, green, has, list, red, say, yellow, type Args } from '../ui';

const looksLikeUrl = (s: string) => /^https?:\/\//i.test(s);

/** The words of a live page, as a reader sees them: its main text, without menus and footers. */
async function pageText(url: string, fetcher: Fetcher): Promise<{ url: string; text: string } | { url: string; error: string }> {
  const r = await fetcher(url, { timeoutMs: 12_000, maxBytes: 3_000_000 });
  if (r.error || r.status >= 400 || !r.text) return { url, error: r.error ?? `answered ${r.status}` };
  const page = parsePage(r.text, r.url || url, { status: r.status, ms: r.ms, xRobots: '', contentType: r.headers.get('content-type') ?? 'text/html', finalUrl: r.url || url, depth: 0 });
  return { url, text: page.text };
}

/** Reads a file, or fetches a page when given an address. */
async function readSource(source: string, fetcher: Fetcher, what: string): Promise<string> {
  if (looksLikeUrl(source)) {
    const r = await fetcher(source, { timeoutMs: 12_000, maxBytes: 3_000_000 });
    if (r.error || r.status >= 400) throw new CliError(`Couldn't open ${what} ${source}: ${r.error ?? `it answered ${r.status}`}.`);
    return r.text;
  }
  if (!existsSync(source)) throw new CliError(`No ${what} at ${source}.`);
  return readFileSync(source, 'utf8');
}

function print(file: string, r: DraftReport): void {
  const mark = { pass: green('✓'), fix: red('✗'), unmeasured: dim('·') } as const;
  for (const t of r.tests) {
    say(`${mark[t.verdict]} ${bold(t.name)}  ${t.verdict === 'unmeasured' ? dim(t.says) : t.says}`);
    for (const f of t.findings.slice(0, 6)) say(`    ${dim(`${file}:${f.line}`)}  ${f.fix}`);
    if (t.findings.length > 6) say(dim(`    …and ${t.findings.length - 6} more (--json lists them all)`));
  }
  say();
  say(r.verdict === 'ready' ? green(r.summary) : red(r.summary.split('\n')[0]!));
  if (r.verdict === 'fix') say(dim('Fix the ✗ lines, then run this again. Every test says why it exists: --json shows each source.'));
}

/**
 * ranktape write <file|url> [--query "…"] [--subject X] [--rivals url,url] [--before file|url] [--json]
 * The draft check: answer first, rhythm, something new, openings, the swap test, say it shorter, a real call,
 * facts with sources, honest dates, sections that stand alone, machine phrases. Exit code 1 while anything fails.
 */
export async function writeCommand(a: Args, fetcher: Fetcher = defaultFetcher): Promise<void> {
  const source = a._[0];
  if (!source) throw new CliError('Which draft? ranktape write <file or address> [--query "how much does X cost"] [--subject Miami] [--rivals url,url] [--before old.md]');
  const text = await readSource(source, fetcher, 'draft');
  const before = flag(a, 'before') ? await readSource(flag(a, 'before')!, fetcher, 'earlier version') : undefined;
  const rivalUrls = (list(a, 'rivals') ?? []).filter(looksLikeUrl).slice(0, 10);
  const fetched = await pool(rivalUrls, 4, (u) => pageText(u, fetcher));
  const rivals = fetched.flatMap((f) => ('text' in f && f.text.trim() ? [f.text] : []));
  const missed = fetched.flatMap((f) => ('error' in f ? [`${f.url} (${f.error})`] : []));
  const report = checkDraft({ text, query: flag(a, 'query'), subject: flag(a, 'subject'), rivals: rivals.length ? rivals : undefined, before });
  if (has(a, 'json')) say(JSON.stringify({ file: source, ...report, rivals_read: rivals.length, rivals_missed: missed }));
  else {
    if (missed.length) say(yellow(`Couldn't read ${missed.length} of the pages to compare: ${missed.join(', ')}.`));
    print(source, report);
  }
  if (report.verdict === 'fix') process.exitCode = 1;
}
