import { SECTION_ORDER, type Report, type SectionId, type Status } from './types';

export interface CheckChange {
  id: string;
  section: SectionId;
  title: string;
  from: Status;
  to: Status;
}

export interface Comparison {
  from: { id: string; at: string; score: number };
  to: { id: string; at: string; score: number };
  days: number;
  scoreDelta: number;
  sections: Array<{ id: SectionId; from: number | null; to: number | null; delta: number | null }>;
  fixed: CheckChange[];
  worse: CheckChange[];
  newlyMeasured: CheckChange[];
  /** real searches that had no page before, and do now */
  pagesAdded: Array<{ keyword: string; page: string }>;
  /** spellings that used to lead elsewhere, and now lead to you */
  spellingsWon: string[];
  spellingsLost: string[];
  rankChanges: Array<{ query: string; from: number | null; to: number | null }>;
  pagesNow: number;
  pagesBefore: number;
  /** an honest note on how much this comparison can tell you */
  note: string;
}

/**
 * Did this reading get into the site at all? A home page that would not open, or a firewall at the door, says nothing
 * about the pages behind it: its score is not a score, and nothing on the site got better or worse.
 */
export const gotIn = (r: Pick<Report, 'checks'>): boolean => !r.checks.some((c) => c.id === 'reachable' && c.status !== 'pass');

const ORDER: Record<Status, number> = { fail: 0, warn: 1, pass: 2, info: 3, unknown: 3 };

/** What changed between two tests. Every line comes straight from the two reports. */
export function compareReports(before: Report, after: Report): Comparison {
  const prev = new Map(before.checks.map((c) => [c.id, c]));
  const fixed: CheckChange[] = [];
  const worse: CheckChange[] = [];
  const newlyMeasured: CheckChange[] = [];
  for (const c of after.checks) {
    const p = prev.get(c.id);
    if (!p || p.status === c.status) continue;
    const change: CheckChange = { id: c.id, section: c.section, title: c.title, from: p.status, to: c.status };
    if (p.status === 'unknown' || p.status === 'info') newlyMeasured.push(change);
    else if (c.status === 'unknown' || c.status === 'info') continue;
    else if (ORDER[c.status] > ORDER[p.status]) fixed.push(change);
    else if (ORDER[c.status] < ORDER[p.status]) worse.push(change);
  }
  const sections = SECTION_ORDER.map((id) => {
    const a = before.sections.find((s) => s.id === id)?.score ?? null;
    const b = after.sections.find((s) => s.id === id)?.score ?? null;
    return { id, from: a, to: b, delta: a !== null && b !== null ? b - a : null };
  });
  const prevKw = new Map(before.keywords.keywords.map((k) => [k.text, k]));
  const pagesAdded = after.keywords.keywords.filter((k) => k.page && prevKw.has(k.text) && !prevKw.get(k.text)!.page).map((k) => ({ keyword: k.text, page: k.page }));
  const prevSpell = new Map(before.brand.variants.map((v) => [v.typed, v]));
  const spellingsWon = after.brand.variants.filter((v) => v.reachesYou && prevSpell.get(v.typed) && !prevSpell.get(v.typed)!.reachesYou).map((v) => v.typed);
  const spellingsLost = after.brand.variants.filter((v) => !v.reachesYou && prevSpell.get(v.typed)?.reachesYou).map((v) => v.typed);
  const prevRank = new Map([before.brand.exact, ...before.brand.variants].filter((v) => v).map((v) => [v!.typed, v!.rank]));
  const rankChanges = [after.brand.exact, ...after.brand.variants]
    .filter((v) => v && prevRank.has(v.typed) && prevRank.get(v.typed) !== v.rank)
    .map((v) => ({ query: v!.typed, from: prevRank.get(v!.typed) ?? null, to: v!.rank }));
  const days = Math.max(0, (Date.parse(after.finishedAt) - Date.parse(before.finishedAt)) / 86_400_000);
  const note = days < 3
    ? 'Your site changed, and this test can see that today. Search engines take days to weeks to react, so traffic comparisons mean little yet.'
    : days < 21
      ? 'Google and AI tools are still catching up. Early movement is a good sign, but give it a few more weeks before drawing conclusions.'
      : 'Enough time has passed for most changes to take effect. Look at this next to real visits in RankTape.';
  return {
    from: { id: before.id, at: before.finishedAt, score: before.score },
    to: { id: after.id, at: after.finishedAt, score: after.score },
    days: Number(days.toFixed(1)),
    scoreDelta: after.score - before.score,
    sections,
    fixed,
    worse,
    newlyMeasured,
    pagesAdded,
    spellingsWon,
    spellingsLost,
    rankChanges,
    pagesBefore: before.pages.length,
    pagesNow: after.pages.length,
    note,
  };
}
