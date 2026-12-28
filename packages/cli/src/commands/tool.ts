import { existsSync, readFileSync } from 'node:fs';
import { basename } from 'node:path';
import { checkTool, defaultFetcher, TOOL_PAGES, type Fetcher, type ToolReport, type ToolTest } from '@ranktape/engine';
import { bold, CliError, dim, flag, green, has, onOneLine, red, say, yellow, type Args } from '../ui';

const looksLikeUrl = (s: string) => /^https?:\/\//i.test(s);

/** The page's HTML as it arrives, before any script runs: what a search engine meets first. */
async function readHtml(source: string, fetcher: Fetcher): Promise<{ html: string; url: string }> {
  if (looksLikeUrl(source)) {
    const r = await fetcher(source, { timeoutMs: 12_000, maxBytes: 3_000_000, asIs: true });
    if (r.error || r.status !== 200) throw new CliError(`Couldn't open ${source}: ${r.error ?? `it answered ${r.status}`}.`);
    return { html: r.text, url: r.url || source };
  }
  if (!existsSync(source)) throw new CliError(`No page at ${source}. Give its address, like https://your-site.com/late-fee-calculator, or an HTML file.`);
  return { html: readFileSync(source, 'utf8'), url: `http://localhost/${basename(source)}` };
}

function print(r: ToolReport): void {
  const line = (t: ToolTest) => {
    const mark = t.verdict === 'pass' ? green('✓') : t.verdict === 'unmeasured' ? dim('·') : t.kind === 'must' ? red('✗') : yellow('○');
    say(`  ${mark} ${t.name}  ${dim(onOneLine(t.says))}`);
  };
  say(bold(`What the tools on Google's first page have`));
  for (const t of r.tests.filter((x) => x.kind === 'must')) line(t);
  say();
  say(bold('Where most of them are weaker, and yours can be the better page'));
  for (const t of r.tests.filter((x) => x.kind === 'edge')) line(t);
  say();
  say(r.verdict === 'ready' ? green(r.summary.split('\n')[0]!) : red(r.summary.split('\n')[0]!));
  say(dim(`Counted on ${TOOL_PAGES.read} tools that stood on Google's first page. --json says why each test exists.`));
}

/**
 * ranktape tool <address|file.html> [--for "late fee calculator"] [--json]
 * One page that is meant to be a tool, held against the ones Google shows. Exit code 1 while something they all have is missing.
 */
export async function toolCommand(a: Args, fetcher: Fetcher = defaultFetcher): Promise<void> {
  const source = a._[0];
  if (!source) throw new CliError('Which page? ranktape tool <address or HTML file> [--for "late fee calculator"]');
  const { html, url } = await readHtml(source, fetcher);
  const report = checkTool({ html, url, search: flag(a, 'for') });
  if (has(a, 'json')) say(JSON.stringify({ page: source, ...report }));
  else print(report);
  if (report.verdict === 'fix') process.exitCode = 1;
}
