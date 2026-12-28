import type { Suggester } from './suggest';
import { saysIt, wordsOf, type SearchRow } from './traffic';
import type { Engine } from './types';
import { orElse } from './fellback';

/**
 * The keyword lab: one idea in, every way people really type it out, sorted into groups.
 *
 * It asks search boxes, the same way a browser does, what people type around an idea. That gives real phrases but not
 * monthly numbers. So "how often offered" is exactly what it says, and never passed off as search volume. Real numbers
 * appear next to a phrase only when they exist: what Google showed you (Search Console), what your AI's keyword data
 * tool reports, or Google Ads' own numbers bought for you. Each says where it came from. Nothing is estimated to fill
 * the gap.
 */

export type LabIntent = 'buy' | 'compare' | 'problem' | 'learn' | 'other';

export interface LabKeyword {
  text: string;
  engines: Engine[];
  /** how often and how early search boxes offered it, 0-100, compared with the others here. Not search volume. */
  offered: number;
  words: number;
  intent: LabIntent;
  question: boolean;
  /** your page that already says this, if any */
  page: string | null;
  // Real numbers, only when we have them:
  position?: number;
  impressions?: number;
  clicks?: number;
  volume?: number;
  difficulty?: number;
  cpc?: number;
  /** where the monthly number came from, like "Google Ads, via DataForSEO" or "your AI's keyword tool" */
  volumeSource?: string;
  /** the newest month that number covers, YYYY-MM, when the source says */
  volumeMonth?: string;
  /** Google Ads' competition for ads on this search (LOW, MEDIUM, HIGH): about ads, not how hard it is to rank */
  adsCompetition?: string;
  serp?: 'open' | 'contested' | 'closed';
}

export interface LabGroup {
  word: string;
  count: number;
}

export interface LabResult {
  seed: string;
  at: number;
  keywords: LabKeyword[];
  groups: LabGroup[];
  /** how many questions we asked the search boxes */
  asked: number;
  /** nothing answered at all, so this is not "no one searches this" */
  failed: boolean;
}

export interface KeywordMetric {
  keyword: string;
  volume?: number;
  difficulty?: number;
  cpc?: number;
  /** Google Ads' competition for ads (LOW, MEDIUM, HIGH) */
  competition?: string;
  /** where the numbers came from */
  source?: string;
  /** the newest month the volume covers, YYYY-MM */
  month?: string;
  /** when they were bought or sent (ms) */
  at?: number;
}

const QUESTION = /^(how|what|why|when|where|who|which|can|could|does|do|is|are|should|will)\b/;
const COMPARE = /\b(vs|versus|alternatives?|compared?|comparison|better than|instead of|similar to|like)\b/;
const PROBLEM = /\b(not working|doesn'?t work|won'?t|fix|error|problem|issue|stuck|broken|missing|can'?t|cannot|disappeared|gone|keeps?)\b/;
const BUY = /\b(best|top|buy|price|pricing|cost|cheap|free|download|app|apps|software|tools?|review|reviews|for (mac|windows|iphone|android|pc|linux|chrome|students|teams|business))\b/;
const LEARN = /\b(meaning|guide|tutorial|examples?|explained|definition|shortcut|shortcuts|keys?)\b/;

export function intentOf(text: string): LabIntent {
  const t = text.toLowerCase();
  if (COMPARE.test(t)) return 'compare';
  if (PROBLEM.test(t)) return 'problem';
  if (BUY.test(t)) return 'buy';
  if (QUESTION.test(t) || LEARN.test(t)) return 'learn';
  return 'other';
}

const LETTERS = 'abcdefghijklmnopqrstuvwxyz'.split('');
const BEFORE = ['how to', 'how do i', 'what is', 'why', 'can i', 'is there a', 'best', 'free', 'which'];
const AFTER = ['vs', 'alternative', 'for', 'without', 'not working', 'app', 'software', 'online', 'free', 'review', 'price', 'near me'];
/** People who want a thing that does it for them end with these (tools.ts turns what comes back into something to build). */
const DOES_IT = ['calculator', 'generator', 'checker', 'converter', 'template'];
const WEIGHT_PER_SPOT = 0.1;

/** Everything we ask for one idea: what follows it, each next letter, what goes in front of it, and a thing that does it. */
export function labQueries(seed: string): { everywhere: string[]; googleOnly: string[] } {
  const s = seed.trim().toLowerCase();
  const everywhere = [s, ...AFTER.map((a) => `${s} ${a}`), ...BEFORE.slice(0, 3).map((b) => `${b} ${s}`)];
  const googleOnly = [...LETTERS.map((l) => `${s} ${l}`), ...BEFORE.slice(3).map((b) => `${b} ${s}`), ...DOES_IT.map((d) => `${s} ${d}`), `how to calculate ${s}`];
  return { everywhere, googleOnly };
}

export async function runKeywordLab(input: { seed: string; suggester: Suggester; engines?: Engine[]; onStep?: (done: number, of: number) => void }): Promise<{ seed: string; found: Map<string, { engines: Set<Engine>; score: number }>; asked: number; answered: number }> {
  const { seed, suggester } = input;
  const engines = input.engines ?? ['google', 'bing', 'duckduckgo'];
  const q = labQueries(seed);
  const jobs: Array<{ query: string; engine: Engine }> = [];
  for (const query of q.everywhere) for (const engine of engines) jobs.push({ query, engine });
  for (const query of q.googleOnly) jobs.push({ query, engine: engines[0] ?? 'google' });
  const found = new Map<string, { engines: Set<Engine>; score: number }>();
  let done = 0;
  let answered = 0;
  const want = wordsOf(seed);
  // suggester queues itself, one at a time.
  await Promise.all(
    jobs.map(async (job) => {
      const list = await suggester(job.query, job.engine).catch(orElse(null, `[keywords] the ${job.engine} search box`, job.query));
      done++;
      input.onStep?.(done, jobs.length);
      if (!list) return;
      answered++;
      list.forEach((raw, i) => {
        const text = raw.trim().toLowerCase().replace(/\s+/g, ' ');
        if (!text || text.length > 90) return;
        const have = new Set(wordsOf(text));
        // It has to be about the idea: most of the idea's words have to be there.
        const shared = want.filter((w) => have.has(w)).length;
        if (shared < Math.ceil(want.length * 0.6)) return;
        const hit = found.get(text) ?? { engines: new Set<Engine>(), score: 0 };
        hit.engines.add(job.engine);
        hit.score += Math.max(0.1, 1 - i * WEIGHT_PER_SPOT);
        found.set(text, hit);
      });
    }),
  );
  return { seed: seed.trim().toLowerCase(), found, asked: jobs.length, answered };
}

/** Turn what we found into the table: with your pages, what Google says, and any real numbers your AI brought. */
export function buildLab(input: {
  seed: string;
  at: number;
  found: Map<string, { engines: Set<Engine>; score: number }>;
  asked: number;
  answered: number;
  pages: Array<{ page: string; title: string }>;
  queries: SearchRow[];
  metrics: KeywordMetric[];
  serps: Array<{ query: string; verdict: 'open' | 'contested' | 'closed' }>;
  limit?: number;
}): LabResult {
  const { seed, found, pages, queries, metrics, serps } = input;
  const hi = Math.max(1, ...[...found.values()].map((f) => f.score + f.engines.size * 0.5));
  const byQuery = new Map<string, SearchRow>();
  for (const q of queries) {
    const key = q.query.toLowerCase();
    const prev = byQuery.get(key);
    if (!prev || q.position < prev.position) byQuery.set(key, q);
  }
  const metric = new Map(metrics.map((m) => [m.keyword.toLowerCase(), m]));
  const serp = new Map(serps.map((s) => [s.query.toLowerCase(), s.verdict]));
  // Anything Google already shows you for around this idea counts, even if search boxes didn't offer it.
  const want = wordsOf(seed);
  const all = new Map(found);
  for (const q of queries) {
    const key = q.query.toLowerCase();
    if (all.has(key)) continue;
    const have = new Set(wordsOf(key));
    if (want.filter((w) => have.has(w)).length >= Math.ceil(want.length * 0.6)) all.set(key, { engines: new Set(), score: 0 });
  }
  const keywords: LabKeyword[] = [...all.entries()].map(([text, f]) => {
    const g = byQuery.get(text);
    const m = metric.get(text);
    const own = pages.find((p) => p.title && saysIt(text, p.title));
    const k: LabKeyword = {
      text,
      engines: [...f.engines],
      offered: f.score ? Math.round(((f.score + f.engines.size * 0.5) / hi) * 100) : 0,
      words: text.split(' ').length,
      intent: intentOf(text),
      question: QUESTION.test(text),
      page: g?.page ?? own?.page ?? null,
    };
    if (g) Object.assign(k, { position: g.position, impressions: g.impressions, clicks: g.clicks });
    if (m?.volume !== undefined) {
      k.volume = m.volume;
      if (m.source) k.volumeSource = m.source;
      if (m.month) k.volumeMonth = m.month;
    }
    if (m?.difficulty !== undefined) k.difficulty = m.difficulty;
    if (m?.cpc !== undefined) k.cpc = m.cpc;
    if (m?.competition) k.adsCompetition = m.competition;
    const s = serp.get(text);
    if (s) k.serp = s;
    return k;
  });
  keywords.sort((a, b) => (b.volume ?? -1) - (a.volume ?? -1) || (b.impressions ?? 0) - (a.impressions ?? 0) || b.offered - a.offered || a.text.localeCompare(b.text));
  const skip = new Set(want);
  const groups = new Map<string, number>();
  for (const k of keywords) for (const w of wordsOf(k.text)) if (!skip.has(w) && w.length > 1) groups.set(w, (groups.get(w) ?? 0) + 1);
  // Words are matched without their ending, but a group is named the way people really type it: "windows", not "window".
  const typed = new Map<string, Map<string, number>>();
  for (const k of keywords) {
    for (const raw of k.text.split(/\s+/)) {
      const stem = wordsOf(raw)[0];
      if (!stem || !groups.has(stem)) continue;
      const forms = typed.get(stem) ?? new Map<string, number>();
      forms.set(raw, (forms.get(raw) ?? 0) + 1);
      typed.set(stem, forms);
    }
  }
  const nameOf = (stem: string) => [...(typed.get(stem) ?? [])].sort((a, b) => b[1] - a[1] || a[0].localeCompare(b[0]))[0]?.[0] ?? stem;
  return {
    seed,
    at: input.at,
    keywords: keywords.slice(0, input.limit ?? 400),
    groups: [...groups.entries()].filter(([, n]) => n >= 2).map(([word, count]) => ({ word: nameOf(word), count })).sort((a, b) => b.count - a.count || a.word.localeCompare(b.word)).slice(0, 30),
    asked: input.asked,
    failed: input.answered === 0,
  };
}

// ---- keywords you chose to follow ------------------------------------------------------------------

export interface TrackedKeyword {
  keyword: string;
  addedAt: number;
  /** one reading per day per source, newest last */
  history: Array<{ date: string; position: number | null; source: string; page?: string }>;
}

export const MAX_TRACKED = 200;

/** Add one reading. Reading twice on one day from one source replaces, so running it again never makes a false move. */
export function addReading(t: TrackedKeyword, r: TrackedKeyword['history'][number]): TrackedKeyword {
  const history = t.history.filter((h) => !(h.date === r.date && h.source === r.source));
  history.push(r);
  history.sort((a, b) => a.date.localeCompare(b.date));
  return { ...t, history: history.slice(-180) };
}

/** Where a tracked keyword stands, and how far it moved since the first reading from the same source. */
export function trackedSummary(t: TrackedKeyword): { keyword: string; position: number | null; change: number | null; source: string | null; lastDate: string | null; page: string | null; points: Array<{ date: string; position: number | null }> } {
  const last = t.history[t.history.length - 1];
  if (!last) return { keyword: t.keyword, position: null, change: null, source: null, lastDate: null, page: null, points: [] };
  const same = t.history.filter((h) => h.source === last.source);
  const first = same.find((h) => h.position !== null);
  const change = first && last.position !== null && first !== last ? Math.round((first.position! - last.position) * 10) / 10 : null;
  return { keyword: t.keyword, position: last.position, change, source: last.source, lastDate: last.date, page: last.page ?? null, points: same.map((h) => ({ date: h.date, position: h.position })) };
}
