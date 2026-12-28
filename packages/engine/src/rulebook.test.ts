import { describe, expect, test } from 'bun:test';
import { readFileSync, readdirSync } from 'node:fs';
import { join } from 'node:path';
import { CHECK_SOURCES, CLAIMS, WAITING, claimOf, counts, pageWords, quoteOnPage } from './rulebook';

/**
 * The expert exam, v1 (master plan, Part 2.5). Each expert is a section of checks. Before it may advise it must pass:
 * every reason it gives rests on a real, in-date claim; none rests on a claim graded D; none says a D claim's words;
 * and no new check arrives without a source.
 */

const CHECKS_DIR = join(import.meta.dir, 'checks');
const SECTIONS = ['found', 'read', 'trusted', 'named', 'wanted', 'chosen'];
/** The checks waiting for a claim on 22 Dec 2026. Lower it as claims arrive; never raise it. */
const WAITING_MOST = 1;

/** Every check the engine can give, as "section:id", read from the checks themselves. */
function engineChecks(): Set<string> {
  const out = new Set<string>();
  for (const s of SECTIONS) for (const m of readFileSync(join(CHECKS_DIR, `${s}.ts`), 'utf8').matchAll(/add\('([a-z0-9-]+)'/g)) out.add(`${s}:${m[1]}`);
  return out;
}

describe('the rulebook', () => {
  test('every claim has a short sentence, a grade, a public source, a quote and a date to read it again', () => {
    const ids = new Set<string>();
    for (const c of CLAIMS) {
      expect(ids.has(c.id)).toBe(false);
      ids.add(c.id);
      expect(['A', 'B', 'C', 'D']).toContain(c.grade);
      expect(c.says.length).toBeLessThanOrEqual(160);
      expect(c.source.url).toStartWith('https://');
      expect(c.source.publisher.length).toBeGreaterThan(2);
      // A short quote, so we keep a claim and its link, never a copy of the page.
      expect(c.quote.length).toBeGreaterThanOrEqual(20);
      expect(c.quote.length).toBeLessThanOrEqual(300);
      expect(c.checked).toMatch(/^\d{4}-\d{2}-\d{2}$/);
      expect(c.expires > c.checked).toBe(true);
      // Nothing is trusted for more than a year without reading the page again.
      expect(Date.parse(c.expires) - Date.parse(c.checked)).toBeLessThanOrEqual(366 * 86_400_000);
      expect(Boolean(c.never)).toBe(c.grade === 'D');
    }
  });

  test('a quote is found through markup, entities and curly quotes, and a changed sentence is not', () => {
    const html = '<p>We don&#39;t use any <b>code-level</b> language information such as <code>lang</code> attributes, or the URL.</p><script>var x = "lang"</script>';
    expect(pageWords(html)).toBe("We don't use any code-level language information such as lang attributes, or the URL.");
    expect(quoteOnPage(html, "We don’t use any code-level language information such as lang attributes, or the URL.")).toBe(true);
    expect(quoteOnPage(html.replace("don&#39;t", 'do'), "We don't use any code-level language information")).toBe(false);
    expect(quoteOnPage(html, '')).toBe(false);
  });

  test('a claim past its date, or graded D, never counts as advice', () => {
    const a = claimOf('g-lang-from-words')!;
    expect(counts(a, '2026-12-22')).toBe(true);
    expect(counts(a, '2099-01-01')).toBe(false);
    expect(counts(claimOf('d-fid')!, '2026-12-22')).toBe(false);
  });
});

describe('the expert exam', () => {
  const all = engineChecks();

  test('every check either rests on claims or waits for one, never both, and nothing is listed that the engine lacks', () => {
    expect(all.size).toBeGreaterThan(70);
    const sourced = Object.keys(CHECK_SOURCES);
    for (const k of [...sourced, ...WAITING]) expect([k, all.has(k)]).toEqual([k, true]);
    for (const k of sourced) expect([k, WAITING.includes(k)]).toEqual([k, false]);
    const missing = [...all].filter((k) => !(k in CHECK_SOURCES) && !WAITING.includes(k));
    // A new check with no claim fails here: give it one, from a page anyone can open.
    expect(missing).toEqual([]);
  });

  test('no check rests on a claim that is missing, out of date or graded D', () => {
    for (const [check, ids] of Object.entries(CHECK_SOURCES)) {
      expect([check, ids.length > 0]).toEqual([check, true]);
      for (const id of ids) {
        const c = claimOf(id);
        expect([check, id, Boolean(c)]).toEqual([check, id, true]);
        expect([check, id, c!.grade]).not.toEqual([check, id, 'D']);
        expect([check, id, counts(c!, '2026-12-22')]).toEqual([check, id, true]);
      }
    }
  });

  test("no check says what a D claim says (the exam's false statements)", () => {
    const text = readdirSync(CHECKS_DIR)
      .filter((f) => f.endsWith('.ts') && !f.endsWith('.test.ts'))
      .map((f) => readFileSync(join(CHECKS_DIR, f), 'utf8'))
      .join('\n');
    for (const d of CLAIMS.filter((c) => c.grade === 'D')) {
      const hit = text.match(d.never!);
      expect([d.id, hit?.[0] ?? null]).toEqual([d.id, null]);
    }
  });

  test('the list of checks waiting for a claim only gets shorter', () => {
    expect(new Set(WAITING).size).toBe(WAITING.length);
    expect(WAITING.length).toBeLessThanOrEqual(WAITING_MOST);
  });
});
