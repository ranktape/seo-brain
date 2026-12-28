import { execFileSync } from 'node:child_process';
import { defaultFetcher, isPageFile, paceOf, readSitemaps, tell, type Fetcher, type PaceReport } from '@ranktape/engine';
import { bold, CliError, dim, flag, green, has, red, say, yellow, type Args } from '../ui';

export { isPageFile };

const git = (args: string[], cwd: string) => execFileSync('git', args, { cwd, encoding: 'utf8', stdio: ['ignore', 'pipe', 'ignore'], maxBuffer: 64 * 1024 * 1024 });

/** When each page file was first committed, from this folder's git history. Null when this isn't a git folder. */
export function liveFromGit(cwd: string): { live: Date[]; files: number } | null {
  let out: string;
  try {
    out = git(['log', '--diff-filter=A', '--format=@%aI', '--name-only', '--no-renames'], cwd);
  } catch (e) {
    // Not a git folder (or no commits yet) is a normal answer: the command then asks for --site.
    tell('[pace] reading git history', cwd, e);
    return null;
  }
  const first = new Map<string, Date>();
  let when: Date | null = null;
  for (const line of out.split('\n')) {
    if (line.startsWith('@')) when = new Date(line.slice(1));
    else if (line.trim() && when && isPageFile(line.trim())) first.set(line.trim(), when); // log runs newest first: the last date seen is the oldest
  }
  return { live: [...first.values()], files: first.size };
}

/** Page files that are new in the working folder: not yet committed, or added and staged. */
export function plannedFromGit(cwd: string): string[] {
  try {
    return git(['status', '--porcelain', '--untracked-files=all'], cwd)
      .split('\n')
      .filter((l) => /^(\?\?|A[ M]) /.test(l))
      .map((l) => l.slice(3).trim())
      .filter(isPageFile);
  } catch (e) {
    tell('[pace] listing new files with git', cwd, e);
    return [];
  }
}

function print(r: PaceReport, source: string): void {
  say(`${r.verdict === 'go' ? green('✓') : red('✗')} ${bold(r.says)}`);
  say(dim(`  From ${source}. ${r.steadyWeeks} of the last 12 weeks had a new page: steady beats fast.`));
  say(dim(`  ${r.why}`));
}

/**
 * ranktape pace [new pages…] [--site https://…] [--json]
 * How many new pages may go live now. Reads when each page first went live from this folder's git history (or the
 * sitemap with --site), counts the new page files waiting here, and says how many may go today and when the rest may.
 */
export async function paceCommand(a: Args, fetcher: Fetcher = defaultFetcher, cwd = process.cwd()): Promise<void> {
  const site = flag(a, 'site');
  let live: Date[];
  let source: string;
  if (site) {
    const origin = new URL(/^https?:\/\//.test(site) ? site : `https://${site}`).origin;
    const maps = await readSitemaps(origin, null, fetcher);
    if (!maps.found) throw new CliError(`No sitemap found on ${origin}, so there are no dates to count. Run this in the site's folder instead.`);
    live = [...maps.lastmods.values()].map((d) => new Date(d)).filter((d) => !Number.isNaN(d.getTime()));
    source = `${origin}'s sitemap (${maps.urls.length} pages, ${live.length} with a date; a date there is the last change, so this counts high)`;
  } else {
    const fromGit = liveFromGit(cwd);
    if (!fromGit) throw new CliError("This folder isn't a git repository. Run it in the site's folder, or give --site https://your-site.com");
    live = fromGit.live;
    source = `this folder's git history (${fromGit.files} page files)`;
  }
  const planned = a._.length ? a._ : site ? [] : plannedFromGit(cwd);
  const r = paceOf({ live, planned: planned.length });
  if (has(a, 'json')) say(JSON.stringify({ ...r, planned, source }));
  else {
    if (!planned.length) say(yellow('No new pages waiting here. Name them to check: ranktape pace content/new-post.md'));
    print(r, source);
  }
  if (r.verdict === 'slow') process.exitCode = 1;
}
