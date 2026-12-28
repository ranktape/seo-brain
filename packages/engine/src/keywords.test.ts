import { describe, expect, test } from 'bun:test';
import { alsoIs, categoryGuesses } from './category';
import { parsePage } from './html';
import { keywordReport } from './keywords';

const AT = 'https://x.test/';
const page = (title: string, description = '', body = '', h1 = '') =>
  parsePage(`<html><head><title>${title}</title><meta name="description" content="${description}"></head><body><nav><a href="/demo">Live demo</a></nav><h1>${h1}</h1>${body}</body></html>`, AT, { status: 200, ms: 1, xRobots: '', contentType: 'text/html', finalUrl: AT, depth: 0 });

/** Search boxes that finish each seed with these endings, so a test says what people type and nothing else. */
const boxes = (endings: string[]) => async (q: string) => (/^(best|free|how|what)\b|\b(for|vs|alternative)$/.test(q) ? [] : endings.map((e) => `${q}${e}`));

async function advice(brand: string, home: ReturnType<typeof page>, endings = ['', ' free']) {
  const guesses = categoryGuesses(home, [home], brand);
  const category = guesses.find((g) => !g.lead)?.text ?? '';
  const report = await keywordReport({ context: {}, home, pages: [home], brand, category, also: alsoIs(guesses, category), suggest: boxes(endings) });
  return { category, seeds: report.seeds, texts: report.keywords.map((k) => k.text) };
}

describe('what a site is searched for', () => {
  test('a row of things before one word is as many products', async () => {
    const a = await advice('ranktape', page('RankTape: SEO, AI search and analytics tool for AI-built sites'));
    expect(a.category).toBe('analytics tool');
    expect(a.seeds.slice().sort()).toEqual(['ai search tool', 'analytics tool', 'seo tool']);
    expect(a.texts).toContain('seo tool free');
    // Doing words are not products, and a phone is not one either.
    expect(categoryGuesses(page('Line: plan, build, and review software'), [], 'line').map((g) => g.text)).toEqual([]);
    expect(categoryGuesses(page('Clip: Mac, Windows and clipboard app'), [], 'clip').map((g) => g.text)).toEqual(['clipboard app']);
  });

  test('its menu, its offer and its praise are not what anybody looks for', async () => {
    const a = await advice('tapey', page('Tapey: website analytics', 'Website analytics with a live demo of the whole product. Privacy-friendly Google numbers, and you’ll migrate in a day.', '', 'See the live demo'));
    expect(a.seeds).toEqual(['website analytics']);
  });

  test('who it is for is not what it is', async () => {
    const a = await advice('billo', page('Billo: invoice app for freelance designers', 'The invoice app for freelance designers.'));
    expect(a.seeds).toEqual(['invoice app']);
  });

  test('a search for people it never speaks of is not its search; a rival it never heard of is', async () => {
    const a = await advice('billo', page('Billo: invoice app', 'An invoice app for plumbers.'), [' for sports betting', ' for plumbers', ' vs zorbly', ' ganesh komma zentrale']);
    expect(a.texts.slice().sort()).toEqual(['invoice app for plumbers', 'invoice app vs zorbly']);
  });

  test('a name that only ends in s keeps it', () => {
    const first = (title: string) => categoryGuesses(page(title), [], 'zz')[0]?.text;
    expect(first('Zz: Headless CMS for teams')).toBe('headless cms');
    expect(first('Zz: School LMS platform')).toBe('school lms platform');
    expect(first('Zz: Postgres database for apps')).toBe('postgres database');
    expect(first('Zz: Invoices app')).toBe('invoice app');
  });
});
