import { oneLine } from './sources';
import { hostOf, pathOf, type SerpResult } from './traffic';

/**
 * Where a site stands for the searches somebody looked up, and who else is there.
 *
 * A "place" here is the order of the results one search gave when the owner's AI ran it: the first ten, as they came.
 * It is said with the name of that search, never as Google's: Google's own number, when Search Console gave one, is
 * kept beside it and never mixed in. Two looks are compared only when the same search was used both times.
 * Nothing is said about how many people a place brings.
 */

/** One look at a search: when, where the site stood, and the search that was used. */
export interface SerpLook {
  at: number;
  place: number | null;
  engine: string;
}

/** The results of a search as they were last sent in, with every look before it. */
export interface KeptSerp {
  query: string;
  results: SerpResult[];
  engine: string;
  at: number;
  looks?: SerpLook[];
}

/** How many looks at one search are kept: they are saved beside its results, which are read often. */
export const KEEP_LOOKS = 40;

/** Adds a look to the ones kept for a search. A search saved before looks were kept starts with the one it has. */
export function addLook(had: KeptSerp | undefined, hadPlace: number | null, look: SerpLook): SerpLook[] {
  const before = had?.looks ?? (had ? [{ at: had.at, place: hadPlace, engine: had.engine }] : []);
  return [...before, look].slice(-KEEP_LOOKS);
}

/**
 * How much of a page one is still there at the next look: the share of its sites found again, wherever they stand now.
 * About nine in ten stay from one day to the next (keyword.com, 24 November 2026). Under half, the page wasn't re-ordered
 * but replaced, and Google does that to robots: look again before you believe it.
 */
export function sitesKept(before: SerpResult[], now: SerpResult[]): number {
  const sites = (rs: SerpResult[]) => new Set(rs.slice(0, 10).map((r) => hostOf(r.url).toLowerCase()).filter(Boolean));
  const [was, is] = [sites(before), sites(now)];
  return was.size ? [...was].filter((h) => is.has(h)).length / was.size : 0;
}

export interface RankSpot {
  place: number;
  host: string;
  title: string;
  url: string;
  you: boolean;
  /** the name of a competitor the owner or the site test named, when this is theirs */
  competitor: string | null;
}

export interface RankRow {
  query: string;
  /** the place among the first ten results, as they came. null: not among them */
  place: number | null;
  /** the place at the look before, when the same search was used both times. Absent: nothing to compare with */
  was?: number | null;
  /** places gained since then (lost: below zero). 0 with nothing to compare */
  moved: number;
  /** the owner's page that holds the place */
  page: string | null;
  /** the search that was used, as the AI named it */
  engine: string;
  at: number;
  /** the first ten, as they came */
  top: RankSpot[];
  /** every look in the search used last, oldest first */
  looks: Array<{ at: number; place: number | null }>;
  /** the owner chose to follow this search */
  followed: boolean;
  /** Google's own average place for it, from Search Console, when that is known. Another thing than `place` */
  google: { position: number; impressions: number } | null;
}

export interface RankMet {
  host: string;
  name: string | null;
  /** in how many of the searches it is among the first ten */
  searches: number;
  /** its best place in any of them */
  best: number;
  /** in how many it stands above the owner's site, or the owner's site is not there */
  ahead: number;
}

export interface Rankings {
  headline: string;
  rows: RankRow[];
  looked: number;
  inTen: number;
  inThree: number;
  up: number;
  down: number;
  /** the other sites met in the first ten of two searches or more, and every named competitor that shows up */
  met: RankMet[];
  /** the searches that were used, most used first */
  engines: string[];
  newest: number | null;
  /** searches the owner follows that nobody has looked up yet, in the order they were followed */
  waiting: string[];
}

const sameSite = (host: string, own: string): boolean => host === own || host.endsWith(`.${own}`);
const plural = (n: number, one: string, many = `${one}s`) => `${n.toLocaleString('en-US')} ${n === 1 ? one : many}`;

/** The name of a search tool, a title or a search as plain text on one line: other people's words, passed on as facts. */
const said = (text: string, max: number): string => oneLine(text, max);

export function buildRankings(input: {
  serps: KeptSerp[];
  domain: string;
  competitors: Array<{ name: string; host: string }>;
  followed: string[];
  /** Google's average place for a search (the search in small letters), from Search Console */
  google?: Record<string, { position: number; impressions: number }>;
}): Rankings {
  const own = input.domain.replace(/^www\./, '').toLowerCase();
  const competitorOf = (host: string): string | null => input.competitors.find((c) => sameSite(host, c.host.replace(/^www\./, '').toLowerCase()))?.name ?? null;
  const keyOf = (q: string) => q.toLowerCase().replace(/\s+/g, ' ').trim();
  const followed = new Set(input.followed.map(keyOf));
  const looked = new Set<string>();
  const met = new Map<string, RankMet>();
  const engines = new Map<string, number>();
  const rows: RankRow[] = [];

  for (const s of input.serps) {
    const query = said(s.query, 200);
    if (!query || !s.results.length) continue;
    const top: RankSpot[] = [];
    const seen = new Set<string>();
    s.results.slice(0, 10).forEach((r, i) => {
      const host = hostOf(r.url).toLowerCase();
      if (!host) return;
      const you = sameSite(host, own);
      top.push({ place: i + 1, host, title: said(r.title ?? '', 160), url: r.url, you, competitor: you ? null : competitorOf(host) });
    });
    const mine = top.find((t) => t.you) ?? null;
    const place = mine?.place ?? null;
    // A site with two results in one search is met once there, at its best place.
    for (const t of top) {
      if (t.you || seen.has(t.host)) continue;
      seen.add(t.host);
      const m = met.get(t.host) ?? { host: t.host, name: t.competitor, searches: 0, best: t.place, ahead: 0 };
      m.searches++;
      m.best = Math.min(m.best, t.place);
      if (place === null || t.place < place) m.ahead++;
      met.set(t.host, m);
    }
    const engine = said(s.engine, 60) || 'a web search';
    engines.set(engine, (engines.get(engine) ?? 0) + 1);
    // Only looks made with the search used last are comparable with it.
    const all = s.looks?.length ? s.looks : [{ at: s.at, place, engine: s.engine }];
    const same = all.filter((l) => l.engine.toLowerCase() === s.engine.toLowerCase()).sort((a, b) => a.at - b.at);
    const before = same.length >= 2 ? same[same.length - 2]! : null;
    const key = keyOf(s.query);
    looked.add(key);
    rows.push({
      query,
      place,
      ...(before ? { was: before.place } : {}),
      moved: before ? (before.place ?? 11) - (place ?? 11) : 0,
      page: mine ? pathOf(mine.url) : null,
      engine,
      at: s.at,
      top,
      looks: same.map((l) => ({ at: l.at, place: l.place })),
      followed: followed.has(key),
      google: input.google?.[key] ?? null,
    });
  }

  // The ones the site is in come first, best place first; then the ones it is not in, the newest look first.
  rows.sort((a, b) => (a.place ?? 99) - (b.place ?? 99) || b.at - a.at || a.query.localeCompare(b.query));
  const inTen = rows.filter((r) => r.place !== null).length;
  const usedMost = [...engines.entries()].sort((a, b) => b[1] - a[1]).map(([e]) => e);
  const where = usedMost.length === 1 ? ` in ${usedMost[0]}` : '';
  return {
    headline: !rows.length ? 'No search has been looked up yet.' : `In the first ten for ${inTen} of ${plural(rows.length, 'search', 'searches')}${where}.`,
    rows,
    looked: rows.length,
    inTen,
    inThree: rows.filter((r) => r.place !== null && r.place <= 3).length,
    up: rows.filter((r) => r.moved > 0).length,
    down: rows.filter((r) => r.moved < 0).length,
    // Met "most" takes more than one search. A competitor somebody named is said wherever it shows up.
    met: [...met.values()]
      .filter((m) => m.searches >= 2 || m.name)
      .sort((a, b) => b.searches - a.searches || a.best - b.best || a.host.localeCompare(b.host))
      .slice(0, 12),
    engines: usedMost,
    newest: rows.reduce<number | null>((a, r) => (a === null || r.at > a ? r.at : a), null),
    waiting: [...new Map(input.followed.map((f) => [keyOf(f), said(f, 200)] as const)).entries()].filter(([k, text]) => text && !looked.has(k)).map(([, text]) => text),
  };
}
