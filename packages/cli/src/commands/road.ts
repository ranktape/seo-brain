import { patientFetch } from '../api';
import { bareDomain, defaultApp, readProject } from '../project';
import { bold, CliError, dim, flag, green, has, onOneLine, say, type Args } from '../ui';

/** What GET /api/road and /api/road/closer answer: free, for anybody, without a key. */
export interface Road {
  from: string;
  to: string;
  stops: Array<{ host: string; place: number | null; gives: number }> | null;
  /** nothing shorter is on the map; else it is "at most" */
  sure: boolean;
  none?: 'from' | 'to' | 'nobody' | 'lists' | 'far';
  proof?: { url: string; says: string };
  of: number;
  map: string;
}
export interface Closer {
  places: Array<{ host: string; place: number | null; beside: string[]; oneIn: number }>;
  many: number;
  beside: string[];
}

const n = (x: number) => x.toLocaleString('en-US');
const NAMES: Record<string, string> = { 'ycombinator.com': 'Hacker News', 'wikipedia.org': 'Wikipedia', 'github.com': 'GitHub' };
const nameOf = (host: string) => NAMES[host] ?? onOneLine(host);
const SHOWN = 8;

export function roadLines(r: Road, c: Closer | null): string[] {
  const [start, end] = [nameOf(r.from), onOneLine(r.to)];
  const out: string[] = [''];
  if (!r.stops) {
    out.push(`  ${bold('No road yet')} from ${start} to ${end}.`);
    out.push(dim(r.none === 'from' ? `  The map hasn't met ${start}.` : r.none === 'far' ? '  None within six links.' : r.none === 'lists' ? '  Only link lists and machines link to it. A person who writes about it makes the first road.' : `  Nobody on the map of ${Math.round(r.of / 1e6)} million websites links to it. The first link is the first road.`));
  } else {
    const far = r.stops.length - 1;
    out.push(far ? `  ${bold(`${far} ${far === 1 ? 'link' : 'links'}`)}${r.sure ? '' : ' at most'} from ${start} to ${end}` : `  ${end} is where you start.`, '');
    const wide = Math.max(...r.stops.map((s) => nameOf(s.host).length));
    r.stops.forEach((s, i) => {
      if (i === 1 && r.proof) out.push(`  ${green('│')}  ${dim(`${onOneLine(r.proof.says)}  ${onOneLine(r.proof.url)}`)}`);
      else if (i) out.push(`  ${green('│')}`);
      const last = i === far;
      out.push(`  ${last ? green('●') : '○'}  ${bold(nameOf(s.host).padEnd(wide))}${i && !last && s.place ? `  ${dim(`#${n(s.place)}`)}` : ''}`);
    });
  }
  if (c?.places.length) {
    const some = c.places.slice(0, SHOWN);
    const wide = Math.max(...some.map((p) => p.host.length));
    out.push('', `  ${bold('One link from any of these makes it 2')}`);
    for (const p of some) out.push(`  ${onOneLine(p.host).padEnd(wide)}  ${(p.oneIn < 100 ? `1 in ${n(p.oneIn)}` : '').padEnd(7)}  ${dim(`links to ${p.beside.slice(0, 2).map(onOneLine).join(' and ')}`)}`);
    if (c.many > some.length) out.push(dim(`  and ${n(c.many - some.length)} more`));
    if (some.some((p) => p.oneIn < 100)) out.push(dim('  1 in 9: of nine websites like it, one linked to a product like yours. A chance, not a promise.'));
  } else if (!r.stops || r.stops.length > 3) out.push('', dim('  Who would make it shorter? Name a website like yours: --like rival.com'));
  out.push('', dim(`  From the public map of who links to whom (Common Crawl, ${r.map}).`), '');
  return out;
}

async function ask<T>(path: string): Promise<T> {
  const res = await patientFetch(`${defaultApp()}${path}`, { headers: { Accept: 'application/json' } }).catch((e: Error) => {
    throw new CliError(`Could not reach ${defaultApp()}: ${e.message}`);
  });
  const d = (await res.json().catch(() => null)) as (T & { error?: string }) | null;
  if (!res.ok || !d) throw new CliError(d?.error ?? `${defaultApp()} answered ${res.status}. Try again in a minute.`);
  return d;
}

/**
 * ranktape road <site> [--from wikipedia.org] [--like rival.com] [--json]
 * The shortest road of links from Hacker News, or any website, to yours, and who would make it shorter. Asks RankTape's
 * free address: no account, no key.
 */
export async function roadCommand(a: Args): Promise<void> {
  const site = a._[0] ?? readProject().url;
  if (!site) throw new CliError('Which site? Run: ranktape road your-site.com');
  const q = `from=${encodeURIComponent(bareDomain(flag(a, 'from') ?? 'news.ycombinator.com'))}&to=${encodeURIComponent(bareDomain(site))}`;
  const like = (flag(a, 'like') ?? '').split(',').map((h) => h.trim()).filter(Boolean).map(bareDomain);
  const road = await ask<Road>(`/api/road?${q}`);
  // Two links is as near as somebody else's link can bring it.
  const near = !!road.stops && road.stops.length <= 3;
  const closer = near && !like.length ? null : await ask<Closer>(`/api/road/closer?${q}${like.length ? `&like=${encodeURIComponent(like.join())}` : ''}`);
  if (has(a, 'json')) return void say(JSON.stringify({ ...road, closer }));
  for (const line of roadLines(road, closer)) say(line);
}
