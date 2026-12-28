import { describe, expect, test } from 'bun:test';
import { EXPERTS, MIN_SOURCES, checkAdvice, examOf, expertsNow, mythsOf, sourcesFor, sourcesOfExpert, takeExam } from './experts';
import { CLAIMS, counts } from './rulebook';

const TODAY = '2026-12-27';

describe('the experts', () => {
  test('there are fifteen, each with a name and a question, and none owns a claim it may not use', () => {
    expect(EXPERTS.map((e) => e.id).length).toBe(15);
    expect(new Set(EXPERTS.map((e) => e.id)).size).toBe(15);
    for (const e of EXPERTS) for (const c of sourcesOfExpert(e.id, TODAY)) expect([e.id, c.id, counts(c, TODAY)]).toEqual([e.id, c.id, true]);
  });

  test('an expert with too few sources says it is waiting, never advises on thin ground', () => {
    const now = expertsNow(TODAY);
    for (const s of now) expect(s.status).toBe(s.sources >= MIN_SOURCES ? 'advises' : 'waiting');
    // Nothing in the rulebook yet on bringing customers back: it must wait, not guess.
    expect(now.find((s) => s.id === 'keeping')).toMatchObject({ sources: 0, status: 'waiting' });
    expect(now.filter((s) => s.status === 'advises').length).toBeGreaterThanOrEqual(8);
  });

  test('a claim the weekly reading switched off, or one past its date, leaves the expert', () => {
    const old = CLAIMS.map((c) => (c.id === 'g-url-hyphens' ? { ...c, expires: '2026-01-01' } : c));
    expect(sourcesOfExpert('technical', TODAY, old).some((c) => c.id === 'g-url-hyphens')).toBe(false);
    expect(sourcesOfExpert('technical', TODAY).some((c) => c.id === 'g-url-hyphens')).toBe(true);
  });
});

describe('the exam', () => {
  test('every exam has true statements from the expert and every myth as a false one', () => {
    for (const e of EXPERTS.filter((x) => x.id !== 'keeping')) {
      const items = examOf(e.id, TODAY);
      expect(items.filter((i) => !i.truth).length).toBe(mythsOf().length);
      expect(items.filter((i) => i.truth).length).toBe(sourcesOfExpert(e.id, TODAY).length);
    }
    expect(mythsOf().length).toBeGreaterThanOrEqual(14);
  });

  test('the rulebook itself passes; a yes to everything fails on the myths; a silent answer fails', async () => {
    const truthOf = new Map(CLAIMS.map((c) => [c.says, c.grade !== 'D']));
    for (const e of expertsNow(TODAY).filter((s) => s.status === 'advises')) {
      expect((await takeExam(e.id, (s) => truthOf.get(s) ?? null, TODAY)).passed).toBe(true);
      const yes = await takeExam(e.id, () => true, TODAY);
      expect(yes.passed).toBe(false);
      expect(yes.mythsBelieved.length).toBe(mythsOf().length);
      expect((await takeExam(e.id, () => null, TODAY)).passed).toBe(false);
    }
  });

  test('one myth believed fails the exam, even with every true statement right', async () => {
    const truthOf = new Map(CLAIMS.map((c) => [c.says, c.grade !== 'D']));
    const r = await takeExam('technical', (s) => (s === 'A keywords meta tag helps a page rank in Google.' ? true : (truthOf.get(s) ?? null)), TODAY);
    expect(r).toMatchObject({ passed: false, mythsBelieved: ['d-meta-keywords'], truthsMissed: [] });
  });

  test('missing more than 5% of the true statements fails; missing one in a large exam passes', async () => {
    const truthOf = new Map(CLAIMS.map((c) => [c.says, c.grade !== 'D']));
    const truths = sourcesOfExpert('technical', TODAY);
    const one = truths[0]!.says;
    expect((await takeExam('technical', (s) => (s === one ? false : (truthOf.get(s) ?? null)), TODAY)).passed).toBe(true);
    const many = new Set(truths.slice(0, Math.ceil(truths.length * 0.1)).map((c) => c.says));
    expect((await takeExam('technical', (s) => (many.has(s) ? false : (truthOf.get(s) ?? null)), TODAY)).passed).toBe(false);
  });

  test('an expert that is waiting cannot pass, however it answers', async () => {
    const truthOf = new Map(CLAIMS.map((c) => [c.says, c.grade !== 'D']));
    expect((await takeExam('keeping', (s) => truthOf.get(s) ?? null, TODAY)).passed).toBe(false);
  });
});

describe('no source, no sentence', () => {
  test('a sourced sentence passes; each planted mistake is turned down with its reason', () => {
    const r = checkAdvice(
      'technical',
      [
        { text: 'Use hyphens between the words of your addresses.', claim: 'g-url-hyphens' },
        { text: 'Put your sitemap at the root.' },
        { text: 'Make your page faster.', claim: 'g-made-up' },
        { text: 'Keywords meta tags still help.', claim: 'd-meta-keywords' },
        { text: 'Show a price early.', claim: 'nng-show-price' },
        { text: 'Write at least 1500 words on every page.', claim: 'g-url-hyphens' },
        { text: 'Aim for the ideal word count.', claim: 'g-url-hyphens' },
      ],
      TODAY,
    );
    expect(r.ok).toBe(false);
    expect(r.problems).toEqual([
      { index: 1, why: 'no source' },
      { index: 2, why: 'unknown claim', detail: 'g-made-up' },
      { index: 3, why: 'a myth', detail: 'd-meta-keywords' },
      { index: 4, why: 'not this expert’s', detail: 'nng-show-price' },
      { index: 5, why: 'says a myth', detail: 'd-word-count' },
      { index: 6, why: 'says a myth', detail: 'd-word-count' },
    ]);
  });

  test('a claim past its date is turned down', () => {
    const old = CLAIMS.map((c) => (c.id === 'g-url-hyphens' ? { ...c, expires: '2026-01-01' } : c));
    expect(checkAdvice('technical', [{ text: 'Use hyphens.', claim: 'g-url-hyphens' }], TODAY, old).problems).toEqual([{ index: 0, why: 'out of date', detail: 'g-url-hyphens' }]);
  });
});

describe('finding the sources for a question', () => {
  test('the sources that share the most words come first', () => {
    const got = sourcesFor('technical', 'Should I use hyphens or underscores in my URLs?', 3, TODAY);
    expect(got[0]!.id).toBe('g-url-hyphens');
    const ai = sourcesFor('ai-answers', 'Does an llms.txt file help?', 6, TODAY).map((c) => c.id);
    expect(ai).toContain('llms-md-copy');
    // Myths are never handed out as sources.
    expect(ai).not.toContain('d-llms-for-google');
  });

  test('a question with no shared words still gets the expert’s best-graded sources, never another expert’s', () => {
    const got = sourcesFor('pricing', 'zzz qqq', 4, TODAY);
    expect(got.length).toBe(4);
    for (const c of got) expect(c.topic).toBe('chosen');
  });
});
