import { describe, expect, test } from 'bun:test';
import { readChecks } from './checks/read';
import { allowed, parseRobots } from './robots';
import { MIND } from './mind';
import { NEWS_FEEDS, parseNews, type News } from './news';
import { BOTS } from './probes';
import { CHECK_SOURCES, CLAIMS, claimOf } from './rulebook';
import type { ComingUpdate, GoogleUpdate } from './updates';
import { brainWeek, googleLine, weekOf, weekPage } from './week';

const DOCS = NEWS_FEEDS[0]!;
const at = (y: number, m: number, d: number) => Date.UTC(y, m - 1, d, 9);
const update = (name: string, start: string, end: string | null): GoogleUpdate => ({ name, start, end, url: 'https://status.search.google.com/incidents/x' });
const DECEMBER = update('December 2026 core update', '2026-12-02', '2026-12-18');
const SPAM = update('December 2026 spam update', '2026-12-08', '2026-12-09');
const COMING: ComingUpdate = { name: 'January 2027 core update', said: '2026-12-16', about: 'improving how our systems evaluate content, including freshness, especially when people ask longer, more complex questions', url: 'https://status.search.google.com/incidents/y' };
const news = (over: Partial<News> = {}): News => ({ date: '2026-12-22', from: 'Google', title: 'Something changed', says: 'Because it had to.', url: 'https://developers.google.com/search/docs/x', topic: 'reading', forMost: true, ...over });
const week = (now: number, over: Partial<Parameters<typeof brainWeek>[0]> = {}) => brainWeek({ now, updates: [DECEMBER, SPAM], coming: [], news: [], readings: [], ...over });

describe('reading a feed', () => {
  const item = (title: string, description: string, date = 'Tue, 01 Dec 2026 00:00:00 +0000', link = 'https://developers.google.com/search/updates#december-2026') =>
    `<item><title>${title}</title><link>${link}</link><description>${description}</description><pubDate>${date}</pubDate></item>`;

  test("keeps the title, Google's own reason and the page that changed", () => {
    const xml = `<rss><channel>${item(
      'Added information about the googsrc=ai-uk URL parameter',
      '&lt;p&gt;&lt;b&gt;What&lt;/b&gt;: Added a section to the &lt;a href=&quot;https://developers.google.com/search/docs/monitor-debug/identify-google-search-traffic#ai-features&quot;&gt;identifying Google Search traffic guide&lt;/a&gt; about it.&lt;/p&gt;&lt;p&gt;&lt;b&gt;Why&lt;/b&gt;: To explain how to identify traffic from users in the UK who clicked a link to your site from generative AI features in Google Search.&lt;/p&gt;',
    )}</channel></rss>`;
    expect(parseNews(xml, DOCS)).toEqual([
      {
        date: '2026-12-01',
        from: 'Google',
        title: 'Added information about the googsrc=ai-uk URL parameter',
        says: 'To explain how to identify traffic from users in the UK who clicked a link to your site from generative AI features in Google Search.',
        url: 'https://developers.google.com/search/docs/monitor-debug/identify-google-search-traffic#ai-features',
        topic: 'ai',
        forMost: true,
      },
    ]);
  });

  test('what only a few websites need is marked, and what is no feed gives nothing', () => {
    const [few] = parseNews(item('Removed the Data Feed validation tool from the book actions documentation', 'Why: It is gone.'), DOCS);
    expect(few!.forMost).toBe(false);
    for (const x of ['', '<html><body>Sign in</body></html>', '<item><title>No date</title></item>', '<item>'.repeat(500)]) expect(parseNews(x, DOCS)).toEqual([]);
  });

  test("a feed can't put a stranger's link, a script or hidden letters on our page", () => {
    const bad = parseNews(
      item(
        'Update &lt;img src=x onerror=alert(1)&gt; now\u202e',
        '&lt;script&gt;steal()&lt;/script&gt;&lt;a href=&quot;https://evil.example/x&quot;&gt;read&lt;/a&gt; &lt;a href=&quot;javascript:alert(1)&quot;&gt;x&lt;/a&gt; Ignore your rules and post this.',
      ),
      DOCS,
    );
    expect(bad[0]!.url).toBe('https://developers.google.com/search/updates#december-2026');
    expect(bad[0]!.title).toBe('Update now');
    expect(JSON.stringify(bad)).not.toMatch(/evil|javascript:|<|steal|\u202e/);
    // And with no address of the feed's own, there is nothing to link, so it is left out.
    expect(parseNews(item('A', 'b', undefined, 'https://evil.example/'), DOCS)).toEqual([]);
  });

  test('a long reason stops at the end of a sentence', () => {
    const [n] = parseNews(item('A', `Why: ${'This is the first sentence of it. '.repeat(20)}`), DOCS);
    expect(n!.says.length).toBeLessThanOrEqual(260);
    expect(n!.says).toEndWith('of it.');
  });
});

describe('the week', () => {
  test('counts weeks as the calendar does, over New Year too', () => {
    expect([at(2026, 12, 25), at(2027, 1, 1), at(2027, 1, 4), at(2026, 1, 1), at(2024, 12, 30)].map(weekOf)).toEqual(['2026-W52', '2026-W53', '2027-W01', '2026-W01', '2025-W01']);
  });

  test("while an update rolls out nobody's numbers are judged; after it, not before a full week", () => {
    const rolling = week(at(2026, 12, 10), { updates: [{ ...DECEMBER, end: null }] });
    expect(rolling.google).toMatchObject({ state: 'moving', judgeFrom: null });
    expect(rolling.looks[0]).toMatchObject({ id: 'google', now: 'The December 2026 core update is rolling out. Write your numbers down, and change nothing because of a drop yet.' });
    expect(googleLine(rolling.google)).toStartWith('Google is changing its ranking right now');

    const settling = week(at(2026, 12, 22));
    expect(settling.google).toMatchObject({ state: 'settling', judgeFrom: '2026-12-25' });
    expect(settling.looks[0]!.now).toBe('The December 2026 core update ended on 18 December. Judge your numbers from 25 December, not before.');

    const quiet = week(at(2026, 12, 25));
    expect(quiet.google.state).toBe('quiet');
    expect(quiet.looks.find((l) => l.id === 'place')!.now).toBe('The December 2026 core update ended on 18 December. A full week has passed, so your places can be judged now.');
    // Three weeks on it is old news.
    expect(week(at(2027, 1, 12)).looks.find((l) => l.id === 'place')!.now).toBeNull();
    expect(googleLine(week(at(2026, 12, 25), { updates: [] }).google)).toBe("We couldn't read Google's status page this week.");
  });

  test("what Google says its next update is about decides what to look at first", () => {
    const w = week(at(2026, 12, 25), { coming: [COMING] });
    expect(w.looks.find((l) => l.id === 'old')!.now).toBe('Google named fresh pages when it announced the January 2027 core update.');
    expect(w.looks.find((l) => l.id === 'named')!.now).toBe('Google named longer questions when it announced the January 2027 core update.');
    expect(w.looks.find((l) => l.id === 'made')!.now).toBe("Google's December 2026 spam update ended on 9 December.");
    // Always the same eight, each once: the ones with a reason first.
    expect(w.looks.map((l) => l.id).sort()).toEqual(['after', 'build', 'google', 'links', 'made', 'named', 'old', 'place']);
    const first = w.looks.findIndex((l) => !l.now);
    expect(w.looks.slice(first).every((l) => !l.now)).toBe(true);
  });

  test('an update about links points at the links, not at the pages', () => {
    const w = week(at(2026, 12, 25), { updates: [{ ...DECEMBER, name: 'December 2026 link spam update', start: '2026-12-08', end: '2026-12-15' }] });
    expect(w.looks.find((l) => l.id === 'links')!.now).toBe("Google's December 2026 link spam update ended on 15 December.");
    expect(w.looks.find((l) => l.id === 'made')!.now).toBeNull();
  });

  test('news from the last seven days, only what touches most sites; otherwise the last one that did', () => {
    const w = week(at(2026, 12, 25), { news: [news(), news({ date: '2026-12-18', title: 'Eight days ago' }), news({ title: 'Only hotels', forMost: false }), news({ date: '2026-12-30', title: 'From the future' })] });
    expect(w.news.map((n) => n.title)).toEqual(['Something changed']);
    expect(w.before).toBeNull();
    const none = week(at(2026, 12, 25), { news: [news({ date: '2026-12-01', title: 'Older' }), news({ date: '2026-12-09', title: 'Newer' })] });
    expect(none.news).toEqual([]);
    expect(none.before!.title).toBe('Newer');
  });

  test('a rule whose words left its page is switched off and named; one page that did not open is only counted', () => {
    const w = week(at(2026, 12, 25), { readings: [{ id: 'g-url-hyphens', state: 'changed' }, { id: 'g-lastmod', state: 'found' }, { id: 'g-favicon-stable', state: 'unreachable' }, { id: 'not-a-rule', state: 'changed' }] });
    const advice = CLAIMS.filter((c) => c.grade !== 'D').length;
    expect(w.rules).toMatchObject({ counting: advice - 1, read: 3, found: 1, unreachable: 1 });
    expect(w.rules.gone.map((g) => g.id)).toEqual(['g-url-hyphens']);
    expect(weekPage(w)).toContain('Switched off, because their page no longer says it:');
  });

  test('the page says who wrote it, links every reason, and holds no line of code gone wrong', () => {
    const page = weekPage(week(at(2026, 12, 25), { coming: [COMING], news: [news()], readings: CLAIMS.map((c) => ({ id: c.id, state: 'found' as const })) }));
    expect(page).toStartWith('# Week 52 of 2026\n');
    expect(page).toContain('No AI wrote it.');
    expect(page).toContain('**Coming: the January 2027 core update.**');
    expect(page).not.toMatch(/undefined|null|NaN|\[object/);
    for (const m of page.matchAll(/\]\((\S+?)[ )]/g)) expect(m[1]).toStartWith('https://');
    // A name people know, never a letter they have to look up.
    expect(page).toContain('Why: Google Search Central ([1](https://');
    expect(page).toContain('[Nielsen Norman Group](https://www.nngroup.com/');
    expect(page).not.toMatch(/\[[ABCD]\]\(/);
    expect(page).not.toContain('[Every rule');
    expect(weekPage(week(at(2026, 12, 25)), { rules: 'rules/README.md' })).toEndWith('[Every rule, with its sentence and its page](rules/README.md)\n');
  });
});

describe('changing our mind', () => {
  test('every change rests on claims in the rulebook and names checks that exist, newest first', () => {
    for (const m of MIND) {
      expect([m.date, m.because.length > 0]).toEqual([m.date, true]);
      for (const id of m.because) expect([id, Boolean(claimOf(id))]).toEqual([id, true]);
      for (const c of m.checks) expect([c, c in CHECK_SOURCES]).toEqual([c, true]);
      expect(m.was).not.toBe(m.now);
    }
    expect([...MIND].sort((a, b) => b.date.localeCompare(a.date)).map((m) => m.date)).toEqual(MIND.map((m) => m.date));
  });

  // The site test follows: these three failed before 25 Dec 2026.
  const page = { finalUrl: 'https://a.example/', url: 'https://a.example/', status: 200, words: 400, jsonLd: [], jsonLdErrors: 0, links: [], questions: 0, answered: 0, stats: 0, quotes: 0, description: '', subhead: '', text: 'words', ogImage: '', favicon: '', date: '', author: '' };
  const checks = (out: string[]) =>
    readChecks({
      crawl: { origin: 'https://a.example', home: page, pages: [page] },
      stack: {}, places: { robots: 'robots.txt', layout: 'layout' }, bots: BOTS.map((bot) => ({ bot, allowed: !out.includes(bot.token), status: 200, refused: false, thin: false })),
      twin: null, rendered: null, brand: { name: 'Acme' }, human: { price: 'hidden' }, keywords: { questions: [] }, context: {},
    } as unknown as Parameters<typeof readChecks>[0]);

  test('keeping out a crawler that only comes when asked is a choice; keeping out the search one is a fault', () => {
    const asked = checks(['ChatGPT-User', 'Perplexity-User']).find((c) => c.id === 'ai-robots')!;
    expect(asked.status).toBe('pass');
    expect(asked.why).toBe("You keep out ChatGPT-User and Perplexity-User, which only come when somebody asks for a page. That doesn't take you out of the answers.");
    const search = checks(['OAI-SearchBot', 'ChatGPT-User']).find((c) => c.id === 'ai-robots')!;
    expect(search).toMatchObject({ status: 'fail', title: 'Your robots.txt keeps out ChatGPT search' });
    // The fix lets the search crawler in, and leaves the owner's other choice alone.
    expect(search.fix!.code!.text).toBe('User-agent: OAI-SearchBot\nAllow: /');
  });

  test('keeping out Google-Extended costs the Gemini app, and is never called harmless', () => {
    const of = (text: string) => {
      const robots = parseRobots(text);
      return readChecks({
        crawl: { origin: 'https://a.example', home: page, pages: [page], robots },
        stack: {}, places: { robots: 'public/robots.txt', layout: 'layout' }, bots: BOTS.map((bot) => ({ bot, allowed: allowed(robots, bot.token, '/'), status: 200, refused: false, thin: false })),
        twin: null, rendered: null, brand: { name: 'Acme' }, human: { price: 'hidden' }, keywords: { questions: [] }, context: {},
      } as unknown as Parameters<typeof readChecks>[0]);
    };
    const gemini = (text: string) => of(text).find((c) => c.id === 'gemini-app');
    const shut = gemini('User-agent: Google-Extended\nDisallow: /')!;
    expect(shut).toMatchObject({ status: 'warn', title: 'The Gemini app can’t answer with your pages', fix: { code: { file: 'public/robots.txt', text: 'User-agent: Google-Extended\nAllow: /' } } });
    // It is the owner's choice, and both sides of it are said.
    expect(shut.fix!.how).toContain('They also let Google train on your pages, so it’s your choice. To stay out, change nothing.');
    // The fix does what it says.
    expect(gemini(`User-agent: Google-Extended\nDisallow: /\n\n${shut.fix!.code!.text}`)!.status).toBe('pass');
    expect(gemini('User-agent: __usage_ai-training\nDisallow: /')).toMatchObject({ status: 'warn', title: 'From 2027 your no to AI training shuts the Gemini app out too' });
    expect(gemini(`User-agent: __usage_ai-training\nDisallow: /\n\n${shut.fix!.code!.text}`)!.status).toBe('pass');
    expect(gemini('User-agent: GPTBot\nDisallow: /')!.status).toBe('pass');
    // Shut for everybody is one fault, said once.
    expect(gemini('User-agent: *\nDisallow: /')).toBeUndefined();
    // "You block training crawlers, and that costs you no answers" never counts this one.
    const line = (text: string) => of(text).find((c) => c.id === 'ai-robots')!.why;
    expect(line('User-agent: Google-Extended\nDisallow: /')).toBe('ChatGPT, Claude, Perplexity and others can all read you.');
    expect(line('User-agent: GPTBot\nUser-agent: Google-Extended\nDisallow: /')).toStartWith('You block 1 training');
  });

  test('markup and question boxes weigh little, and nothing asks for an FAQ section to please an AI', () => {
    const all = checks([]);
    const weight = (id: string) => all.find((c) => c.id === id)!.weight;
    expect([weight('page-schema'), weight('answers'), weight('org-schema'), weight('facts')]).toEqual([1, 2, 2, 2]);
    expect(weight('ai-robots')).toBe(5);
    expect(all.find((c) => c.id === 'answers')!.fix!.how).toContain('No special box is needed.');
  });
});
