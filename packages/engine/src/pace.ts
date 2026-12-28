/**
 * The publishing pace guard: how many new pages may go live today and this week, so a site grows the way a person
 * builds it and never in the burst that Google's scaled content abuse policy describes.
 *
 * Google gives no number. Its policy names "many pages generated for the primary purpose of manipulating search
 * rankings", and its helpful-content questions ask "Are you producing lots of content on many different topics in
 * hopes that some of it might perform well?". The caps below are ours (a Bet, written down so it can be argued
 * with): a week may add 10% of the pages already live, at least 3; a day may add a third of the week, at least 1.
 * Steadiness counts more than speed: one good page a week for a year beats a hundred in a day.
 */

const DAY = 24 * 60 * 60 * 1000;

export interface PaceInput {
  /** When each page that is live now first went live (its first commit, or its first day in the sitemap). */
  live: Date[];
  /** Pages about to go live now. */
  planned: number;
  now?: Date;
}

export interface PaceReport {
  verdict: 'go' | 'slow';
  /** How many of the planned pages may go live now. */
  allowed: number;
  weekCap: number;
  dayCap: number;
  addedWeek: number;
  addedToday: number;
  /** Weeks of the last 12 with at least one new page. */
  steadyWeeks: number;
  /** When the next page may go live, if none may today. */
  nextAt: Date | null;
  says: string;
  why: string;
}

export const PACE_WHY =
  'Google: "many pages generated for the primary purpose of manipulating search rankings" is scaled content abuse (spam policies), and it asks "Are you producing lots of content on many different topics in hopes that some of it might perform well?". The caps are ours, not Google\'s: 10% of the live pages a week (at least 3), a third of that a day (at least 1).';

export function paceOf(input: PaceInput): PaceReport {
  const now = (input.now ?? new Date()).getTime();
  const startOfDay = now - (now % DAY);
  const times = input.live.map((d) => d.getTime()).filter((t) => Number.isFinite(t) && t <= now);
  const before = times.filter((t) => t < now - 7 * DAY).length;
  const weekCap = Math.max(3, Math.round(before * 0.1));
  const dayCap = Math.max(1, Math.ceil(weekCap / 3));
  const addedWeek = times.filter((t) => t >= now - 7 * DAY).length;
  const addedToday = times.filter((t) => t >= startOfDay).length;
  const allowed = Math.max(0, Math.min(input.planned, weekCap - addedWeek, dayCap - addedToday));
  const weeks = new Set(times.filter((t) => t >= now - 84 * DAY).map((t) => Math.floor((now - t) / (7 * DAY))));
  // When the first page that must wait may go: after today's allowed ones are out, the week frees a slot when its
  // oldest page passes seven days; otherwise tomorrow, when the day's cap starts again.
  let nextAt: Date | null = null;
  if (input.planned > allowed) {
    const inWeek = [...times.filter((t) => t >= now - 7 * DAY), ...Array.from({ length: allowed }, () => now)].sort((a, b) => a - b);
    nextAt = inWeek.length >= weekCap ? new Date(Math.max(inWeek[inWeek.length - weekCap]! + 7 * DAY, startOfDay + DAY)) : new Date(startOfDay + DAY);
  }
  const left = input.planned - allowed;
  const says =
    input.planned === 0
      ? `${addedWeek} new page${addedWeek === 1 ? '' : 's'} this week of ${weekCap} allowed; ${addedToday} today of ${dayCap}.`
      : allowed === input.planned
        ? `All ${input.planned} can go live now (${addedWeek + allowed} of ${weekCap} this week).`
        : `${allowed} of ${input.planned} can go live now; ${left} must wait${nextAt ? ` until ${nextAt.toISOString().slice(0, 10)}` : ''}. ${addedWeek} went live this week (cap ${weekCap}), ${addedToday} today (cap ${dayCap}).`;
  return { verdict: left > 0 ? 'slow' : 'go', allowed, weekCap, dayCap, addedWeek, addedToday, steadyWeeks: weeks.size, nextAt, says, why: PACE_WHY };
}
