import type { PageFacts } from './types';

/**
 * Pages that went out of date: "Best invoice apps 2025" read in December 2026, "as of 2024" in the middle of a page, or
 * a date on the page that is more than a year old. It only says what stands on the page. Whether the page matters is for
 * its own clicks to say: an old date on a page nobody opens is nobody's problem.
 *
 * Years that belong to the thing itself are left alone: a report about 2024, a changelog, an event, a law.
 */

export interface AgedInput {
  url: string;
  title: string;
  h1: string[];
  text: string;
  /** what the page tells search engines about itself, when it does: YYYY-MM-DD… */
  dates: string[];
}

export interface AgedPage {
  url: string;
  title: string;
  /** year: it still names an old year as if it were now. date: the newest date it shows is over a year old. */
  why: 'year' | 'date';
  /** what it says, as it stands there: "2025", "as of 2024", or a date as YYYY-MM-DD */
  says: string;
  where: 'title' | 'heading' | 'address' | 'text' | 'date';
}

export interface AgedReport {
  /** pages looked at */
  read: number;
  pages: AgedPage[];
}

const DAY = 86_400_000;
const MONTHS = ['january', 'february', 'march', 'april', 'may', 'june', 'july', 'august', 'september', 'october', 'november', 'december'];
const MONTH = '(?:jan(?:uary)?|feb(?:ruary)?|mar(?:ch)?|apr(?:il)?|may|june?|july?|aug(?:ust)?|sept?(?:ember)?|oct(?:ober)?|nov(?:ember)?|dec(?:ember)?)';

/** The year is the subject here, not a promise that the page is new. */
const ABOUT_THAT_YEAR = new RegExp(
  `\\b(annual|(?:a|the|our|my|one) year (?:in|of)|report|recap|wrapped|year in review|look(ing)? back|retrospective|change ?log|release notes?|what'?s new|press|awards?|winners?|event|conference|summit|meetup|webinar|expo|results|earnings|financials?|fy ?\\d|q[1-4]|quarter|survey|census|study|archive|history|since|founded|established|copyright|news(letter)?|act|v\\d|version|election|olympics|season|class of|batch|cohort|${MONTH})\\b|©`,
  'i',
);
/** A title that promises to be up to date. */
const PROMISES_NOW = /\b(best|top|guide|pricing|prices?|costs?|compar(e|ed|ison)|alternatives?|vs\.?|versus|how to|tips|trends?|checklist|reviews?|tools?|apps?|software|platforms?|templates?|ideas|strateg(y|ies)|examples?|rules?|rates?|salar(y|ies)|calendar|holidays?|list|ultimate|complete|tutorial|statistics|stats|benchmarks?)\b/i;
/** Pages whose age says nothing. */
const AGELESS = /privacy|terms|cookies?|legal|policy|polic(y|ies)|licen[cs]e|imprint|impressum|change-?log|releases?|press|news|archive|author|tags?|categor(y|ies)|careers?|jobs?|about|contact/i;

const yearsIn = (s: string): number[] => [...s.matchAll(/(?<![\d.,/$€£₹-])(20[12]\d)(?![\d%])/g)].map((m) => Number(m[1]));

/** The newest year that is old by now. In January nobody has had time to touch last year's pages, so they still pass. */
const oldUpTo = (now: number): number => {
  const d = new Date(now);
  return d.getUTCMonth() === 0 ? d.getUTCFullYear() - 2 : d.getUTCFullYear() - 1;
};

/** The old year a title or heading still sells as now; null when it has none, or has a newer one beside it. */
function staleYear(line: string, old: number): number | null {
  const years = yearsIn(line);
  const newest = Math.max(0, ...years);
  if (!newest || newest > old || newest < 2015 || ABOUT_THAT_YEAR.test(line)) return null;
  if (PROMISES_NOW.test(line) || new RegExp(`[([]\\s*${newest}\\s*[)\\]]|\\b(in|for|of)\\s+${newest}\\b`, 'i').test(line)) return newest;
  return null;
}

/** "Last updated: March 3, 2025" → "2025-03-03". A month alone is its first day. */
function shownDate(text: string): string | null {
  const m = new RegExp(`\\b(?:last\\s+)?(?:updated|modified|reviewed|edited)\\b(?:\\s+(?:on|at))?\\s*[:–—-]?\\s*(.{0,40})`, 'i').exec(text);
  if (!m) return null;
  const near = m[1]!;
  const iso = /^\W*(20\d\d)-(\d\d)-(\d\d)/.exec(near);
  if (iso) return `${iso[1]}-${iso[2]}-${iso[3]}`;
  const words = new RegExp(`^\\W*(?:(\\d{1,2})(?:st|nd|rd|th)?\\s+)?(${MONTH})\\.?\\s*(?:(\\d{1,2})(?:st|nd|rd|th)?,?\\s+)?(20\\d\\d)`, 'i').exec(near);
  if (!words) return null;
  const month = MONTHS.findIndex((x) => x.startsWith(words[2]!.toLowerCase().slice(0, 3))) + 1;
  const day = Number(words[1] ?? words[3] ?? 1);
  return `${words[4]}-${String(month).padStart(2, '0')}-${String(Math.min(31, Math.max(1, day))).padStart(2, '0')}`;
}

const pathOf = (url: string): string => {
  try {
    return decodeURIComponent(new URL(url).pathname);
  } catch {
    return url;
  }
};

export function agedPages(input: AgedInput[], now = Date.now()): AgedReport {
  const old = oldUpTo(now);
  const pages: AgedPage[] = [];
  const seen = new Set<string>();
  for (const p of input) {
    if (seen.has(p.url)) continue;
    seen.add(p.url);
    const path = pathOf(p.url);
    const add = (why: AgedPage['why'], says: string, where: AgedPage['where']) => pages.push({ url: p.url, title: p.title.slice(0, 200), why, says, where });
    if (AGELESS.test(path)) continue;

    const title = staleYear(p.title, old);
    if (title) {
      add('year', String(title), 'title');
      continue;
    }
    const heading = p.h1.map((h) => staleYear(h, old)).find(Boolean);
    if (heading) {
      add('year', String(heading), 'heading');
      continue;
    }
    // A year inside the last part of the address ("best-apps-2024"), when the page itself names no newer one. A folder
    // that is a year ("/2024/03/") is where it was filed.
    const slug = path.split('/').filter(Boolean).at(-1)?.replace(/[-_]+/g, ' ') ?? '';
    const named = Math.max(0, ...yearsIn(p.title), ...p.h1.flatMap(yearsIn));
    const inSlug = /^\d{4}$/.test(slug) || named > old ? null : staleYear(slug, old);
    if (inSlug) {
      add('year', String(inSlug), 'address');
      continue;
    }
    const asOf = [...p.text.slice(0, 60_000).matchAll(new RegExp(`\\bas of (?:(?:early|late|mid)[- ])?(?:${MONTH}\\s+)?(20[12]\\d)\\b`, 'gi'))];
    const newestAsOf = asOf.sort((a, b) => Number(b[1]) - Number(a[1]))[0];
    if (newestAsOf && Number(newestAsOf[1]) <= old) {
      add('year', newestAsOf[0].toLowerCase(), 'text');
      continue;
    }

    const known = [...p.dates.map((d) => d.slice(0, 10)), shownDate(p.text) ?? ''].filter((d) => /^20\d\d-\d\d-\d\d$/.test(d) && Date.parse(d) <= now + DAY).sort();
    const newest = known.at(-1);
    if (newest && now - Date.parse(newest) > 365 * DAY) add('date', newest, 'date');
  }
  return { read: seen.size, pages };
}

/** The pages of a crawl whose age is worth asking about: they open, and Google may list them. */
export function agedInput(pages: PageFacts[]): AgedInput[] {
  return pages
    .filter((p) => p.status === 200 && !p.unseen && !/noindex/i.test(`${p.robots} ${p.xRobots}`))
    .map((p) => ({
      url: p.finalUrl || p.url,
      title: p.title,
      h1: p.h1,
      text: p.own ?? p.text,
      dates: p.jsonLd.flatMap((i) => [i.data.dateModified, i.data.datePublished]).filter((d): d is string => typeof d === 'string'),
    }));
}
