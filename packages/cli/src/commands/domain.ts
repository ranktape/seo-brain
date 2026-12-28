import { patientFetch } from '../api';
import { bareDomain, defaultApp, readProject } from '../project';
import { bar, bold, CliError, dim, flag, green, has, onOneLine, say, type Args } from '../ui';

/** What GET /api/strength answers: free, for anybody, without a key. */
export interface Domain {
  host: string;
  /** its place among `of` websites; null when nobody the map knows links to it */
  place: number | null;
  /** 0 to 100: each ten times fewer websites ahead is about 12 points */
  strength: number | null;
  of: number;
  links: number;
  map: string;
  /** a free address (mine.vercel.app): the map knows only its host */
  on?: string;
  from: Array<{ host: string; part: number }>;
  rest: { part: number; many: number };
  usual: number | null;
  link?: { host: string; is: 'new' | 'there' | 'hides' | 'unknown'; part?: number; then?: { place: number } };
}

const n = (x: number) => x.toLocaleString('en-US');
const at = (place: number) => bold(`#${n(place)}`);
const percent = (part: number) => (part < 1 ? '<1%' : `${Math.round(part)}%`);
const WIDE = 64;

/** 10M, 1M, 100k … under the bar, each where a website with that place would end. */
function marks(of: number): string {
  let line = '';
  for (let ten = 10 ** Math.floor(Math.log10(of) - 0.3); ten >= 10; ten /= 10) {
    const x = Math.round(WIDE * (1 - Math.log10(ten) / Math.log10(of)));
    line = `${line.padEnd(x)}╵${ten >= 1e6 ? `${ten / 1e6}M` : ten >= 1e3 ? `${ten / 1e3}k` : ten}`;
  }
  return line;
}

export function domainLines(d: Domain): string[] {
  const all = `${Math.round(d.of / 1e6)} million websites`;
  const out: string[] = [''];
  if (d.place === null) {
    out.push(`  ${bold(d.host)} has no place yet.`);
    out.push(dim(`  ${d.on ? `It is a free address. The map knows whole domains only, so links to it count for ${d.on}.` : `Nobody links to it, as far as the map of ${all} knows.`}`));
  } else {
    out.push(`  ${at(d.place)} of ${all}  ${dim(d.host)}`, '');
    out.push(`  ${bar(d.strength, WIDE)}`, dim(`  ${marks(d.of)}`), '');
    out.push(`  ${d.links === 1 ? '1 website links' : `${n(d.links)} websites link`} to it.${d.usual ? dim(` Half of the websites that stand about there have ${n(d.usual)} or more.`) : ''}`);
  }
  if (d.from.length) {
    out.push('', `  ${bold('Who makes it strong')}`);
    const wide = Math.min(34, Math.max(...d.from.map((f) => f.host.length)));
    const most = Math.max(...d.from.map((f) => f.part));
    for (const f of d.from) out.push(`  ${onOneLine(f.host).slice(0, wide).padEnd(wide)}  ${percent(f.part).padStart(4)}  ${'█'.repeat(Math.max(1, Math.round((f.part / most) * 24)))}`);
    if (d.rest.many) out.push(dim(`  ${`${n(d.rest.many)} more`.padEnd(wide)}  ${percent(d.rest.part).padStart(4)}`));
  }
  const l = d.link;
  if (l) {
    out.push('');
    if (l.is === 'new' && l.then) out.push(`  ${green('+')} With one link from ${bold(l.host)}: ${at(l.then.place)}`);
    else if (l.is === 'there') out.push(`  ${green('✓')} ${bold(l.host)} links to it already: ${percent(l.part ?? 0)} of its strength.${l.then ? ` Without it: ${at(l.then.place)}` : ''}`);
    else if (l.is === 'hides') out.push(`  ${bold(l.host)} hides its links from the map, so nobody can say what one is worth. It can still send you people.`);
    else out.push(`  The map hasn't met ${bold(l.host)}, so nobody can say what its link is worth.`);
  }
  out.push('', dim(`  From the public map of who links to whom (Common Crawl, ${d.map}), worked out like PageRank. It isn't Ahrefs' DR, and Google uses no such number.`), '');
  return out;
}

/**
 * ranktape domain <site> [--from github.com] [--json]
 * A website's place among all of them, who makes it strong, and what one more link would do. Asks RankTape's free address:
 * no account, no key.
 */
export async function domainCommand(a: Args): Promise<void> {
  const site = a._[0] ?? readProject().url;
  if (!site) throw new CliError('Which site? Run: ranktape domain your-site.com');
  const from = flag(a, 'from');
  const url = `${defaultApp()}/api/strength?site=${encodeURIComponent(bareDomain(site))}${from ? `&from=${encodeURIComponent(bareDomain(from))}` : ''}`;
  const res = await patientFetch(url, { headers: { Accept: 'application/json' } }).catch((e: Error) => {
    throw new CliError(`Could not reach ${defaultApp()}: ${e.message}`);
  });
  const d = (await res.json().catch(() => null)) as (Domain & { error?: string }) | null;
  if (!res.ok || !d) throw new CliError(d?.error ?? `${defaultApp()} answered ${res.status}. Try again in a minute.`);
  if (has(a, 'json')) return void say(JSON.stringify(d));
  for (const line of domainLines(d)) say(line);
}
