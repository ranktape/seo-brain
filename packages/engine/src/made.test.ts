import { describe, expect, test } from 'bun:test';
import type { Fetcher } from './http';
import { parsePage } from './html';
import { runTest } from './index';
import { madeCheck, madeCheckGently, madeInput, madeWords, type MadeInput } from './made';

/** What still sits on every page once the menu and the footer are gone. */
const BOX = ' Start free today, no card needed. We answer every message on a working day. Trusted by small teams who would rather build.';
/** A small honest vocabulary, picked by number, so two pages never read the same by chance. */
const WORDS = 'river window market pencil garden bridge winter copper lantern village engine harbour cotton saddle marble thunder basket canyon velvet mirror orchard timber anchor ribbon meadow candle falcon ladder quartz pepper compass blanket glacier pocket island hammer silver forest button valley kettle summer walnut castle ticket spider magnet barrel feather tunnel'.split(' ');
const own = (seed: number, words: number) => {
  let x = seed * 7919 + 17;
  return Array.from({ length: words }, () => WORDS[(x = (x * 48271) % 2147483647) % WORDS.length]).join(' ');
};
const page = (path: string, title: string, text: string): MadeInput => ({ url: `https://acme.example${path}`, title, text: `${text}${BOX}` });

const CITIES = ['Delhi', 'Mumbai', 'Pune', 'Surat', 'Jaipur', 'Nagpur', 'Indore', 'Bhopal', 'Patna', 'Agra', 'Kochi', 'Rajkot'];
const plumber = (city: string) =>
  page(
    `/plumber-in-${city.toLowerCase()}`,
    `Plumber in ${city} | Acme`,
    `Need a plumber in ${city}? Our team fixes leaks, blocked drains and broken boilers on the same day you call. We bring the parts with us, we tell you the price before we start, and we clean up after ourselves. Every job comes with a year of cover. People in ${city} call us because we answer the phone at night too, and because the price on the phone is the price on the bill. Book a visit online or ring us, and somebody will be with you soon.`,
  );
const posts = (n: number) => Array.from({ length: n }, (_, i) => page(`/blog/post-${i}`, `Notes on ${own(i + 900, 3)}`, own(i + 1, 220)));

describe('pages that are one page with a word swapped', () => {
  test('finds them, names what they share, and what each puts in the gap', () => {
    const r = madeCheck([...posts(20), ...CITIES.map(plumber)]);
    expect(r.groups.length).toBe(1);
    const g = r.groups[0]!;
    expect(g.shared).toBe('Plumber in ___ | Acme');
    expect(g.pages.map((p) => p.swap).sort()).toEqual([...CITIES].sort());
    expect(g.same).toBeGreaterThan(0.75);
    expect(r).toMatchObject({ read: 32, copies: 12, verdict: 'mass' });
  });

  test('a site of real posts has none, and the box that sits on every page is not held against them', () => {
    const r = madeCheck(posts(30));
    expect(r).toMatchObject({ read: 30, copies: 0, groups: [], verdict: 'fine' });
    // Short pages with a shared part twice as long as their own words are still not copies of each other.
    const long = ` ${own(77, 120)}`;
    const short = Array.from({ length: 12 }, (_, i) => page(`/p${i}`, `Page ${i}`, `${own(i + 40, 60)}${long}`));
    expect(madeCheck(short).verdict).toBe('fine');
  });

  test('the menu and the footer are left out by their tags, so a long footer never makes copies', () => {
    const html = (i: number) => `<html><head><title>Page ${i}</title></head><body><header><a href="/">Acme</a></header><nav>${own(1, 60)}</nav><main><h1>Page ${i}</h1><p>${own(i + 40, 70)}</p></main><footer>${own(77, 400)}</footer></body></html>`;
    const read = (h: string, i: number, extra: { robots?: string; canonical?: string } = {}) => ({ ...parsePage(h, `https://acme.example/p${i}`, { status: 200, ms: 1, xRobots: '', contentType: 'text/html', finalUrl: `https://acme.example/p${i}`, depth: 1, ownWords: true }), ...extra });
    const pages = Array.from({ length: 12 }, (_, i) => read(html(i), i));
    expect(pages[0]!.own!.split(' ').length).toBeLessThan(80);
    expect(pages[0]!.own).not.toContain('Acme');
    expect(madeCheck(madeInput(pages)).verdict).toBe('fine');
    // Without the tags' help the same pages look alike: this is what leaving them out is for.
    expect(madeCheck(pages.map((p) => ({ url: p.url, title: p.title, text: p.text }))).verdict).toBe('mass');
    // Hidden pages, and copies that already name their main page, are nobody's problem.
    expect(madeInput([read(html(1), 1, { robots: 'noindex' }), read(html(2), 2, { canonical: 'https://acme.example/p1' }), read(html(3), 3, { canonical: 'https://www.acme.example/p3/' })]).map((p) => p.url)).toEqual(['https://acme.example/p3']);
  });

  test('a site that is nearly all copies is seen as copies, not as one big menu', () => {
    const r = madeCheck([...posts(2), ...CITIES.map(plumber)]);
    expect(r).toMatchObject({ copies: 12, verdict: 'mass' });
    // And one with nothing else on it.
    expect(madeCheck(CITIES.map(plumber))).toMatchObject({ copies: 12, verdict: 'mass' });
  });

  test('two alike pages are not a crowd, and three on a big site are worth a look, not an alarm', () => {
    expect(madeCheck([...posts(20), ...CITIES.slice(0, 2).map(plumber)]).verdict).toBe('fine');
    expect(madeCheck([...posts(20), ...CITIES.slice(0, 3).map(plumber)])).toMatchObject({ copies: 3, verdict: 'look' });
  });

  test('saying the city in every sentence hides nothing', () => {
    const towns = ['New Delhi', 'Mumbai', 'Pune', 'Surat', 'Jaipur', 'Navi Mumbai'];
    const roofer = (t: string) => page(`/roofs/${t.toLowerCase().replace(/ /g, '-')}`, `Roof repair ${t}`, `Roof repair in ${t} by roofers from ${t}. Our ${t} team climbs up the same day. Ask anyone in ${t} about ${t} rain and ${t} roofs. In ${t} we fix tiles. In ${t} we fix gutters. In ${t} we clean moss. Call our ${t} office, we know ${t}. Prices for ${t} start low, and ${t} families get a year of cover on every roof.`);
    const r = madeCheck([...posts(12), ...towns.map(roofer)]);
    expect(r).toMatchObject({ copies: 6, verdict: 'look' });
    expect(r.groups[0]!.same).toBeGreaterThan(0.95);
    expect(r.groups[0]!.shared).toBe('Roof repair ___');
  });

  test('pages of one kind with their own words are left alone, however alike their titles are', () => {
    const guide = (t: string, i: number) => page(`/guide/${t.toLowerCase()}`, `A guide to ${t}`, `A guide to ${t}. ${own(i + 300, 160)} We walked ${t} twice.`);
    expect(madeCheck(CITIES.map(guide)).verdict).toBe('fine');
  });

  test('the gentle way gives the same answer, and lets others go first', async () => {
    const site = [...posts(120), ...CITIES.map(plumber)];
    let went = 0;
    const others = setInterval(() => void went++, 1);
    const gentle = await madeCheckGently(site, 1);
    clearInterval(others);
    expect(gentle).toEqual(madeCheck(site));
    expect(went).toBeGreaterThan(1);
  });

  test('two kinds of copies stay two groups, the bigger one first', () => {
    const rent = (city: string) => page(`/rent-${city.toLowerCase()}`, `Vans to rent in ${city}`, `${own(500, 120)} Vans near ${city} are ready today. ${own(501, 60)}`);
    const r = madeCheck([...posts(20), ...CITIES.slice(0, 4).map(rent), ...CITIES.map(plumber)]);
    expect(r.groups.map((g) => [g.shared, g.pages.length])).toEqual([['Plumber in ___ | Acme', 12], ['Vans to rent in ___', 4]]);
  });

  test('pages with almost nothing of their own are counted as thin, never as copies', () => {
    const r = madeCheck([...posts(10), page('/a', 'A', 'Coming soon'), page('/b', 'B', 'Coming soon'), page('/c', 'C', 'Coming soon')]);
    expect(r).toMatchObject({ read: 10, thin: 3, verdict: 'fine' });
    expect(madeCheck(posts(2)).verdict).toBe('too few');
  });

  test('titles that give nothing away are named by their address', () => {
    const r = madeCheck([...posts(20), ...CITIES.slice(0, 4).map((c) => ({ ...plumber(c), title: 'Acme' }))]);
    expect(r.groups[0]!.pages.map((p) => p.swap)).toEqual(['plumber in delhi', 'plumber in mumbai', 'plumber in pune', 'plumber in surat']);
  });

  test('other alphabets count as words', () => {
    const hi = (c: string) => page(`/hi/${c}`, `${c} में प्लंबर`, `${c} में प्लंबर चाहिए? हमारी टीम उसी दिन आती है। हम रिसाव, बंद नाली और टूटे बॉयलर ठीक करते हैं। काम शुरू करने से पहले हम दाम बताते हैं, और बिल वही रहता है जो फोन पर कहा था। हर काम के साथ एक साल की गारंटी मिलती है। रात में भी हम फोन उठाते हैं, इसलिए लोग हमें बुलाते हैं।`);
    expect(madeCheck([...posts(20), ...['दिल्ली', 'मुंबई', 'पुणे'].map(hi)]).copies).toBe(3);
  });

  test('two thousand pages take seconds, not minutes, and the words are said in plain English', () => {
    const many = [...posts(1_000), ...Array.from({ length: 1_000 }, (_, i) => plumber(`Town${i}`))];
    const from = performance.now();
    const r = madeCheck(many);
    expect(performance.now() - from).toBeLessThan(6_000);
    expect(r.copies).toBe(1_000);
    expect(madeWords(r)[0]).toBe('1000 of 2000 pages are copies with a word swapped. Google calls pages like these scaled content or doorways, and takes them out of its results.');
    expect(madeWords(madeCheck(posts(12)))).toEqual(['No copies. 12 pages compared, and each says something of its own.']);
  });
});

describe('in the whole test', () => {
  const body = (city: string) => `<h1>Plumber in ${city}</h1><p>We fix taps, pipes and boilers in ${city} seven days a week, and we come within the hour. Every plumber we send is trained, insured and checked by us before the first job. You pay after the work is done and you are happy with it, never before. Call us at any time and a person answers, not a machine.</p>`;
  const cities = ['Delhi', 'Mumbai', 'Pune', 'Surat', 'Jaipur', 'Kochi', 'Indore', 'Nagpur', 'Bhopal', 'Agra', 'Vadodara'];
  const own: Record<string, [string, string]> = {
    '/': ['Acme Plumbing', `<h1>Acme Plumbing</h1><p>Plumbers who answer the phone. We are six people from Surat who started with one van, and we now look after four thousand homes and forty schools across eleven cities.</p>${cities.map((c) => `<a href="/${c.toLowerCase()}">${c}</a>`).join(' ')} <a href="/prices">Prices</a> <a href="/best-taps">Taps</a>`],
    '/prices': ['What it costs | Acme Plumbing', '<h1>What it costs</h1><p>A visit is 299 rupees and the first half hour is inside that price. A new tap with fitting starts at 900. A boiler check is 1,200 and takes about an hour. Nights cost half as much again, and we say so before we come. There is no charge if we cannot fix it.</p>'],
    '/best-taps': ['Best kitchen taps 2023 | Acme Plumbing', '<h1>Best kitchen taps</h1><p>We fitted these eleven taps in our own kitchens for a year and wrote down which ones dripped. The Jaquar held up best, the cheapest one broke in March, and two of them were a pain to clean behind. Here is what we would buy again, and what we would leave in the shop.</p>'],
  };
  const page = (title: string, html: string) => `<!doctype html><html lang="en"><head><title>${title}</title><meta name="viewport" content="width=device-width"></head><body><nav><a href="/">Home</a></nav>${html}<footer>Acme Plumbing, Surat</footer></body></html>`;
  const site = (towns: string[]): Fetcher => async (url) => {
    const path = new URL(url).pathname;
    const town = towns.find((c) => path === `/${c.toLowerCase()}`);
    const found = town ? page(`Plumber in ${town} | Acme Plumbing`, body(town)) : own[path] ? page(...own[path]) : null;
    return { status: found ? 200 : 404, url, headers: new Headers({ 'content-type': 'text/html' }), text: found ?? '<a href="/">Not here</a>', ms: 5, redirected: false };
  };
  const checkOf = async (towns: string[], id: string) => {
    const r = await runTest({ url: 'https://acme-plumbing.example/', fetcher: site(towns), noSearch: true, maxPages: 30 });
    return { check: r.checks.find((c) => c.id === id), report: r };
  };

  test('eleven town pages with the name swapped fail it, with the gap and what stood in it', async () => {
    const { check, report } = await checkOf(cities, 'copies');
    expect(report.made).toMatchObject({ copies: 11, verdict: 'mass' });
    expect(check).toMatchObject({ section: 'found', status: 'fail', title: '11 of 14 pages are one page with a word swapped' });
    // In the order the pages were opened, so the names are looked at apart from it.
    expect(check!.evidence![0]!.saw).toMatch(/^11 pages: "Plumber in ___ \| Acme Plumbing"\nIn the gap: (\w+, ){5}\w+ and 5 more$/);
    expect(report.made!.groups[0]!.pages.map((p) => p.swap).sort()).toEqual([...cities].sort());
    expect(check!.sources).toEqual(['g-no-mass-ai-pages', 'g-no-doorways']);
    expect(report.fixes.some((f) => f.id === 'copies')).toBe(true);
  });

  test('an old year in a title is said, with the title as it stands', async () => {
    const { check, report } = await checkOf(cities, 'old-year');
    expect(report.aged!.pages).toEqual([{ url: 'https://acme-plumbing.example/best-taps', title: 'Best kitchen taps 2023 | Acme Plumbing', why: 'year', says: '2023', where: 'title' }]);
    expect(check).toMatchObject({ section: 'trusted', status: 'warn', title: '1 page still says an old year', evidence: [{ url: 'https://acme-plumbing.example/best-taps', saw: 'Title: Best kitchen taps 2023 | Acme Plumbing' }] });
  });

  test('two towns are no crowd: nothing is said against them', async () => {
    const { check, report } = await checkOf(['Delhi', 'Mumbai'], 'copies');
    expect(report.made!.verdict).toBe('fine');
    expect(check).toMatchObject({ status: 'pass' });
  });
});
