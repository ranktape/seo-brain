import { SECTIONS, SECTION_ORDER, type Check, type Fix, type PlanStep, type Report, type SectionId, type SectionScore } from './types';

const VALUE = { pass: 1, warn: 0.5, fail: 0 } as const;

/**
 * The score is plain arithmetic, on purpose: see docs/scoring.md.
 * Each check has a weight inside its section. Pass counts in full, warn counts half, fail counts zero.
 * Anything we couldn't measure is left out, so a missing key can't change your score.
 */
export function scoreSections(checks: Check[]): SectionScore[] {
  return SECTION_ORDER.map((id) => {
    const inSection = checks.filter((c) => c.section === id);
    const counted = inSection.filter((c) => (c.status === 'pass' || c.status === 'warn' || c.status === 'fail') && c.weight > 0);
    const total = counted.reduce((a, c) => a + c.weight, 0);
    const got = counted.reduce((a, c) => a + c.weight * VALUE[c.status as keyof typeof VALUE], 0);
    return {
      id,
      title: SECTIONS[id].title,
      question: SECTIONS[id].question,
      score: total ? Math.round((got / total) * 100) : null,
      passed: inSection.filter((c) => c.status === 'pass').length,
      warned: inSection.filter((c) => c.status === 'warn').length,
      failed: inSection.filter((c) => c.status === 'fail').length,
      unknown: inSection.filter((c) => c.status === 'unknown').length,
    };
  });
}

export function overallScore(sections: SectionScore[]): number {
  const measured = sections.filter((s) => s.score !== null);
  const weight = measured.reduce((a, s) => a + SECTIONS[s.id].weight, 0);
  if (!weight) return 0;
  return Math.round(measured.reduce((a, s) => a + (s.score ?? 0) * SECTIONS[s.id].weight, 0) / weight);
}

const SPEED = { today: 0, days: 1, weeks: 2 } as const;
const EFFORT = { minutes: 0, hours: 1, days: 2 } as const;

/** Best first: failures, then biggest effect, then quickest to do. */
export function rankFixes(checks: Check[]): Report['fixes'] {
  const withFix = checks.filter((c): c is Check & { fix: Fix } => Boolean(c.fix) && (c.status === 'fail' || c.status === 'warn'));
  const value = (c: Check & { fix: Fix }) => {
    const severity = c.status === 'fail' ? 2 : 1;
    return severity * c.fix.impact * 10 + c.weight * 2 - EFFORT[c.fix.effort] * 4 - SPEED[c.fix.speed] * 3 + (SECTIONS[c.section as SectionId].weight > 15 ? 1 : 0);
  };
  // Two checks can lead to the same fix: show it once, where it ranks highest.
  const seen = new Set<string>();
  return [...withFix]
    .sort((a, b) => value(b) - value(a))
    .filter((c) => !seen.has(c.fix.what) && Boolean(seen.add(c.fix.what)))
    .map((c) => ({ ...c.fix, id: c.id, section: c.section, title: c.title }));
}

const MEASURE: Partial<Record<SectionId, string>> = {
  found: 'RankTape Grow shows how many of your pages Google has. Allow a few days to a few weeks.',
  read: 'RankTape AI shows every visit from ChatGPT, Claude, Perplexity and others, and which crawlers came by.',
  named: 'Run `ranktape brand` again in a few weeks. Search boxes change slowly: they follow real searches.',
  wanted: 'Watch RankTape Grow for searches and clicks to the new pages. Expect weeks, not days.',
  chosen: 'Watch visits and sign-ups on the new pages in RankTape.',
  trusted: 'Watch the leave rate and buy rate on the page in RankTape Live.',
};

/** What to do, in order, and how you'll know it worked. No promises. */
export function buildPlan(fixes: Report['fixes']): PlanStep[] {
  const today = fixes.filter((f) => f.effort === 'minutes' && f.impact >= 2 && f.speed !== 'weeks').slice(0, 5);
  const used = new Set(today.map((f) => f.id));
  const week = fixes.filter((f) => !used.has(f.id) && f.effort !== 'days' && f.impact >= 2).slice(0, 5);
  for (const f of week) used.add(f.id);
  const month = fixes.filter((f) => !used.has(f.id) && f.impact >= 2).slice(0, 5);
  const step = (when: PlanStep['when']) => (f: Report['fixes'][number]): PlanStep => ({ when, what: f.what, why: f.title, measure: MEASURE[f.section] ?? 'Run the test again.', who: f.who });
  return [...today.map(step('today')), ...week.map(step('this week')), ...month.map(step('this month'))];
}
