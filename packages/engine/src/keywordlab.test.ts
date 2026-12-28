import { describe, expect, test } from 'bun:test';
import { addReading, buildLab, intentOf, labQueries, runKeywordLab, trackedSummary, type TrackedKeyword } from './keywordlab';
import type { Suggester } from './suggest';

describe('the keyword lab', () => {
  test('it asks around the idea, in front, behind and letter by letter', () => {
    const q = labQueries('Clipboard Manager');
    expect(q.everywhere).toContain('clipboard manager');
    expect(q.everywhere).toContain('clipboard manager vs');
    expect(q.everywhere).toContain('how to clipboard manager');
    expect(q.googleOnly).toContain('clipboard manager a');
    expect(q.googleOnly).toContain('clipboard manager z');
    expect(q.googleOnly).toContain('which clipboard manager');
    // And the thing that does it for them, which is what a small site can build (tools.ts).
    expect(labQueries('Late fees').googleOnly).toEqual(expect.arrayContaining(['late fees calculator', 'late fees template', 'how to calculate late fees']));
  });

  test('it tells kinds of search apart', () => {
    expect(intentOf('ditto alternative')).toBe('compare');
    expect(intentOf('clipboard history not working')).toBe('problem');
    expect(intentOf('best clipboard manager for mac')).toBe('buy');
    expect(intentOf('what is a clipboard')).toBe('learn');
    expect(intentOf('clipboard')).toBe('other');
  });

  const boxes: Suggester = async (q, engine) => {
    if (q === 'clipboard manager') return engine === 'google' ? ['clipboard manager', 'clipboard manager windows', 'clipboard manager mac', 'pizza near me'] : ['clipboard manager windows'];
    if (q === 'clipboard manager vs') return ['clipboard manager vs ditto'];
    if (q === 'how to clipboard manager') return ['how to use a clipboard manager'];
    if (q === 'clipboard manager n') return null;
    return [];
  };

  test('it keeps what is about the idea and drops the rest', async () => {
    const r = await runKeywordLab({ seed: 'clipboard manager', suggester: boxes });
    expect([...r.found.keys()].sort()).toEqual(['clipboard manager', 'clipboard manager mac', 'clipboard manager vs ditto', 'clipboard manager windows', 'how to use a clipboard manager']);
    expect(r.found.get('clipboard manager windows')!.engines.size).toBe(3);
    expect(r.answered).toBeLessThan(r.asked);
  });

  test('offered and real numbers are kept apart, and real ones appear only when real', async () => {
    const r = await runKeywordLab({ seed: 'clipboard manager', suggester: boxes });
    const lab = buildLab({
      seed: r.seed,
      at: 1,
      found: r.found,
      asked: r.asked,
      answered: r.answered,
      pages: [{ page: '/best-clipboard-manager-for-mac', title: 'Best Clipboard Manager for Mac' }],
      queries: [
        { query: 'clipboard manager windows', page: 'https://clipten.com/best-clipboard-manager-for-windows', clicks: 0, impressions: 19, position: 26.3 },
        { query: 'clipboard manager software', page: 'https://clipten.com/best-clipboard-manager-for-windows', clicks: 0, impressions: 5, position: 81 },
      ],
      metrics: [{ keyword: 'clipboard manager mac', volume: 1300, difficulty: 22 }],
      serps: [{ query: 'clipboard manager vs ditto', verdict: 'open' }],
    });
    const k = (t: string) => lab.keywords.find((x) => x.text === t)!;
    expect(lab.failed).toBe(false);
    expect(lab.keywords[0]!.text).toBe('clipboard manager mac'); // a real volume sorts first
    expect(k('clipboard manager mac')).toMatchObject({ volume: 1300, difficulty: 22, page: '/best-clipboard-manager-for-mac' });
    expect(k('clipboard manager windows')).toMatchObject({ position: 26.3, impressions: 19 });
    expect(k('clipboard manager windows').volume).toBeUndefined();
    expect(k('clipboard manager vs ditto')).toMatchObject({ serp: 'open', intent: 'compare' });
    // Google shows you for it even though no search box offered it: it counts, and it has no "offered" score
    expect(k('clipboard manager software')).toMatchObject({ offered: 0, impressions: 5 });
    expect(k('how to use a clipboard manager').question).toBe(true);
  });

  test('groups are the words around the idea, not the idea', async () => {
    const found = new Map(['clipboard manager mac', 'free clipboard manager mac', 'clipboard manager windows', 'free clipboard manager'].map((t) => [t, { engines: new Set(['google' as const]), score: 1 }]));
    const lab = buildLab({ seed: 'clipboard manager', at: 1, found, asked: 1, answered: 1, pages: [], queries: [], metrics: [], serps: [] });
    expect(lab.groups).toEqual([{ word: 'free', count: 2 }, { word: 'mac', count: 2 }]);
  });

  test('a group is named the way people type it, not by its stem', () => {
    const found = new Map(['clipboard manager windows', 'clipboard manager windows 10', 'clipboard manager window', 'clipboard manager macos', 'best clipboard manager macos'].map((t) => [t, { engines: new Set(['google' as const]), score: 1 }]));
    const lab = buildLab({ seed: 'clipboard manager', at: 1, found, asked: 1, answered: 1, pages: [], queries: [], metrics: [], serps: [] });
    expect(lab.groups).toEqual([{ word: 'windows', count: 3 }, { word: 'macos', count: 2 }]);
  });

  test('if the search boxes all failed it says so, instead of "nobody searches this"', () => {
    const lab = buildLab({ seed: 'x', at: 1, found: new Map(), asked: 40, answered: 0, pages: [], queries: [], metrics: [], serps: [] });
    expect(lab.failed).toBe(true);
    expect(lab.keywords).toEqual([]);
  });
});

describe('keywords you follow', () => {
  const start: TrackedKeyword = { keyword: 'clipboard history mac', addedAt: 1, history: [] };

  test('a keyword with no reading yet says nothing', () => {
    expect(trackedSummary(start)).toMatchObject({ position: null, change: null, source: null });
  });

  test('it shows the move since the first reading, from the same source', () => {
    let t = addReading(start, { date: '2026-10-20', position: 28.4, source: 'google' });
    t = addReading(t, { date: '2026-10-25', position: 5, source: 'your AI search' });
    t = addReading(t, { date: '2026-11-03', position: 15.3, source: 'google', page: '/clipboard-history-mac' });
    expect(trackedSummary(t)).toMatchObject({ position: 15.3, change: 13.1, source: 'google', page: '/clipboard-history-mac' });
    expect(trackedSummary(t).points).toHaveLength(2);
  });

  test('reading twice on one day replaces, so nothing false moves', () => {
    let t = addReading(start, { date: '2026-11-03', position: 20, source: 'google' });
    t = addReading(t, { date: '2026-11-03', position: 18, source: 'google' });
    expect(t.history).toHaveLength(1);
    expect(trackedSummary(t).change).toBeNull();
  });

  test('not found in the results is a real reading, not a zero', () => {
    const t = addReading(start, { date: '2026-11-03', position: null, source: 'your AI search' });
    expect(trackedSummary(t)).toMatchObject({ position: null, lastDate: '2026-11-03' });
  });
});
