/**
 * Domain Performance (DP): how many people a domain brings by itself, on a scale anybody can check.
 *
 *   DP = 10 × log10(people who came by themselves in 28 days)
 *
 * 10 people are DP 10, 100 are 20, 1,000 are 30, a million are 60, and 100 would be everybody on Earth and a few more.
 * Three points more is twice as many people, for a new website as for the biggest: it is the scale loudness is measured on.
 *
 * It counts what a domain does. A score made of links counts what others did for it, and the two are far apart: of the
 * websites that show their numbers in public, one with 16 links brought 2,061 people in 28 days and one with 127 brought 333
 * (27 December 2026). People who came through an ad are left out, so it can't be bought. It is counted, never guessed: for a
 * website nobody counts, there is no DP to give.
 */

/** The four ways people come without being paid for. */
export type Way = 'search' | 'ai' | 'links' | 'name';
export const WAYS: Way[] = ['search', 'ai', 'links', 'name'];
/** What each is called on a screen. */
export const WAY_NAMES: Record<Way, string> = { search: 'Search', ai: 'AI', links: 'Links and posts', name: 'By name' };
export type People = Record<Way, number>;

/** How many days one DP looks back over. */
export const DP_DAYS = 28;

/** To a tenth, and never the odd "-0". */
const one = (n: number): number => Math.round(n * 10) / 10 + 0;

/** Unrounded. Nobody and one person are both 0: there is no scale below one. */
export const dpExactly = (people: number): number => (people > 1 ? Math.min(100, 10 * Math.log10(people)) : 0);
/** DP to a tenth, as it is shown. */
export const dpOf = (people: number): number => one(dpExactly(people));
/** How many people a DP is. */
export const peopleAt = (dp: number): number => Math.round(10 ** (dp / 10));
export const inAll = (p: People): number => WAYS.reduce((sum, w) => sum + p[w], 0);

/** The next round mark ahead: DP 30 at 1,000 people for somebody at 26. */
export function nextMark(people: number): { dp: number; people: number } {
  const dp = Math.min(100, (Math.floor(dpExactly(people) / 10 + 1e-9) + 1) * 10);
  return { dp, people: peopleAt(dp) };
}

export interface Grown {
  /** DP points between the two, to a tenth */
  points: number;
  /** what each way in gave or took. They add up to `points`, with nothing left over. */
  parts: Array<{ way: Way; before: number; now: number; points: number }>;
  /** more than the ups and downs chance alone makes with so few people */
  sure: boolean;
}

/**
 * How far DP moved, and which way in moved it.
 *
 * Logarithms don't add up: twice as many from search and twice as many from AI isn't 3 + 3. So the points are shared out by
 * the logarithmic mean of the two totals, the one weight with which the parts add up exactly, whichever is taken first
 * (the LMDI method, Ang 2004). A way that lost people takes points away, also in a month that grew.
 */
export function grown(before: People, now: People): Grown {
  const a = Math.max(1, inAll(before));
  const b = Math.max(1, inAll(now));
  // Between the two as they are shown, so 28.1 and 31.2 on a screen are never "3 points".
  const points = one(dpOf(b) - dpOf(a));
  // As the two totals come together, points per person becomes 10 ÷ (ln 10 × people).
  const perPerson = a === b ? 10 / (Math.LN10 * a) : (dpExactly(b) - dpExactly(a)) / (b - a);
  const parts = WAYS.map((way) => ({ way, before: before[way], now: now[way], points: (now[way] - before[way]) * perPerson }));
  return { points, parts: rounded(parts, points), sure: Math.abs(inAll(now) - inAll(before)) > 2 * Math.sqrt(inAll(now) + inAll(before)) };
}

/**
 * The same number a week apart. The two 28 days share three weeks, so only the newest week and the one that fell out at the end
 * can make a difference: about half of all the people in them, and chance is measured on those.
 */
export function weekOf(before: number, now: number): { from: number; points: number; sure: boolean } {
  return { from: dpOf(before), points: one(dpOf(now) - dpOf(before)), sure: Math.abs(now - before) > Math.sqrt(now + before) };
}

/** Each part to a tenth, and still adding up to the whole: what rounding leaves over goes to those it cut most. */
function rounded<P extends { points: number }>(parts: P[], whole: number): P[] {
  const tenths = parts.map((p) => Math.floor(p.points * 10 + 1e-9));
  let left = Math.round(whole * 10) - tenths.reduce((s, t) => s + t, 0);
  const most = parts.map((p, i) => ({ i, cut: p.points * 10 - tenths[i]! })).sort((x, y) => y.cut - x.cut);
  for (let k = 0; left !== 0 && k < 100; k++) {
    const step = Math.sign(left);
    const at = step > 0 ? most[k % most.length]! : most[most.length - 1 - (k % most.length)]!;
    tenths[at.i]! += step;
    left -= step;
  }
  return parts.map((p, i) => ({ ...p, points: tenths[i]! / 10 + 0 }));
}

/** Points as the change in people they are: "4 times as many", "41% more", "half as many". */
export function inPeople(points: number): string {
  const x = 10 ** (Math.abs(points) / 10);
  if (points >= 0) {
    if (x >= 9.5) return `${Math.round(x)} times as many`;
    if (x >= 2.75) return `${Math.round(x * 2) / 2} times as many`;
    if (x >= 2.25) return 'more than twice as many';
    if (x >= 1.85) return 'twice as many';
    return `${Math.round((x - 1) * 100)}% more`;
  }
  return `${Math.round((1 - 1 / x) * 100)}% fewer`;
}

/** What the app says about a website it counts (GET /api/sites/:site/grow/performance), for its screen, the command line and an AI. */
export interface Performance {
  dp: number;
  /** who came by themselves in the last 28 days */
  people: number;
  ways: People;
  /** how many of the 28 days have been counted so far: a new website has fewer */
  days: number;
  next: { dp: number; people: number };
  /** against as many days just before, always whole weeks; null until two weeks are counted */
  grown: (Grown & { days: number; from: number; before: number }) | null;
  /**
   * How far it moved in a week: DP a week ago (`from`), and the points since. While there aren't two whole 28 days a week apart,
   * the last `days` against as many before them. Null until two weeks are counted. `sure`: more than chance alone makes.
   */
  week: { days: number; from: number; points: number; sure: boolean } | null;
  /** a point a week, oldest first, the last one now. Only whole 28 days: a website's first weeks fill up, and that isn't growth. */
  line: Array<{ at: number; dp: number; people: number }>;
}

/** The one line under the number: who came, and how that compares. */
export function inWords(v: Pick<Performance, 'people' | 'days' | 'grown'>): string {
  const who = `${v.people.toLocaleString('en-US')} ${v.people === 1 ? 'person' : 'people'}`;
  if (!v.days) return 'Your first visitor starts it.';
  if (!v.people) return 'Nobody came by themselves in 28 days.';
  if (!v.grown) return `${who} in ${v.days === 1 ? 'the first day' : `${v.days} days`}. Growth shows after two weeks.`;
  if (!v.grown.sure || !v.grown.points) return `${who} in ${v.days} days. No clear change yet.`;
  // A young website is compared over the weeks it has, not over the whole 28 days.
  const than = v.grown.days === v.days ? '' : ` in ${v.grown.days === 7 ? 'a week' : `${v.grown.days / 7} weeks`}`;
  return `${who} in ${v.days} days, ${inPeople(v.grown.points)}${than}`;
}
