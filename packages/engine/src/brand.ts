import type { Fetcher } from './http';
import { rankOf, type Searcher } from './search';
import type { Suggester } from './suggest';
import { spellRisk, spellingVariants } from './typos';
import { compactName, mentionsName, titleCaseName } from './text';
import type { BrandReport, Engine, PageFacts, SiteContext, SpellingResult, TypoDomain } from './types';

const SEP = /\s*(?:[|:–—·•]|\s-\s)\s*/;

function jsonLdName(home: PageFacts, types: string[]): string {
  for (const item of home.jsonLd) {
    if (types.includes(item.type) && typeof item.data.name === 'string') return item.data.name;
  }
  return '';
}

/** What is this site called? Your word first, then what the site says, then the address. */
export function detectBrand(ctx: SiteContext, home: PageFacts | null, host: string): string {
  if (ctx.brand) return ctx.brand;
  // A local copy has no name in its address, so go by what the page calls itself.
  if (/^(localhost|127\.|0\.0\.0\.0|\[::1\])|\.local(:\d+)?$/.test(host)) {
    const named = home?.ogSiteName || (home && jsonLdName(home, ['WebSite', 'Organization', 'Corporation', 'SoftwareApplication'])) || home?.title.split(SEP).map((t) => t.trim()).filter(Boolean).sort((a, b) => a.length - b.length)[0];
    if (named) return named;
  }
  const label = host.replace(/^www\./, '').split('.')[0] ?? host;
  const labelC = compactName(label);
  const candidates = [home?.ogSiteName, home && jsonLdName(home, ['WebSite', 'Organization', 'Corporation', 'SoftwareApplication']), ...(home?.title.split(SEP) ?? []), ...(home?.h1 ?? [])]
    .filter((c): c is string => Boolean(c))
    .map((c) => c.trim());
  const match = candidates.find((c) => compactName(c) === labelC);
  if (match) return match;
  const near = candidates.find((c) => {
    const k = compactName(c);
    return k.length >= 3 && k.length <= 24 && (labelC.includes(k) || k.includes(labelC));
  });
  if (near) return near;
  if (home?.ogSiteName) return home.ogSiteName;
  return titleCaseName(label);
}

/** Every way the site itself writes its name. */
function writtenForms(name: string, pages: PageFacts[]): string[] {
  const letters = compactName(name).split('');
  if (letters.length < 3) return [name];
  const escaped = letters.map((l) => l.replace(/[.*+?^${}()|[\]\\]/g, '\\$&'));
  // Not inside an address or an email: "clipfen.com" says nothing about how you spell your name.
  const re = new RegExp(`(?<![\\p{L}\\p{N}@/.-])${escaped.join('[ -]?')}(?![\\p{L}\\p{N}@]|\\.[a-z]{2,})`, 'giu');
  const seen = new Map<string, number>();
  // pocketbase.io: "Pocket<span>Base</span>" in the footer is one word on the screen; the space in it is ours.
  const ours = new Set(pages.flatMap((p) => p.apart ?? []).map((x) => x.replace(/^[^\p{L}\p{N}]+|[^\p{L}\p{N}]+$/gu, '')));
  for (const p of pages) {
    const haystack = [p.title, ...p.h1, p.ogSiteName, p.text.slice(0, 12_000)].join(' \n ');
    for (const m of haystack.match(re) ?? []) {
      const form = m.trim();
      // All caps in a heading is styling. It doesn't count as a second spelling.
      if (form === form.toUpperCase() && form.length > 3) continue;
      if (ours.has(form)) continue;
      seen.set(form, (seen.get(form) ?? 0) + 1);
    }
  }
  const ranked = [...seen.entries()].sort((a, b) => b[1] - a[1]);
  const total = ranked.reduce((a, [, n]) => a + n, 0);
  // Saying "ClipFen, sometimes written Clip Fen" once is good practice, not inconsistency.
  // A spelling only counts as a second spelling if it's used often enough to confuse.
  const forms = ranked.filter(([, n], i) => i === 0 || n / total >= 0.1).map(([f]) => f);
  return forms.length ? forms : [name];
}

/** Where does the search box lead someone who typed this? */
function leadsTo(all: string[], typed: string, brand: string): string {
  const t = typed.toLowerCase();
  const startsTyped = all.filter((s) => s === t || s.startsWith(`${t} `));
  // Several searches begin with exactly this word: it's already the name of something.
  if (!t.includes(' ') && startsTyped.filter((s) => s !== t).length >= 2 && compactName(typed) !== brand) return typed;
  const firstWords = new Map<string, number>();
  for (const s of all) {
    const w = s.split(/\s+/)[0] ?? '';
    // Part of your own name ("clip" for "clipfen") isn't somewhere else. It's just a shorter search.
    if (w.length < 3 || /^\d/.test(w) || w === t || brand.includes(compactName(w)) || compactName(w) === brand) continue;
    firstWords.set(w, (firstWords.get(w) ?? 0) + 1);
  }
  return [...firstWords.entries()].sort((a, b) => b[1] - a[1])[0]?.[0] ?? '';
}

async function testSpelling(typed: string, how: string, likely: number, engines: Engine[], suggest: Suggester | null, search: Searcher | null, name: string, host: string): Promise<SpellingResult> {
  const brandC = compactName(name);
  const suggested: SpellingResult['suggested'] = {};
  if (suggest) {
    const answers = await Promise.all(engines.map((e) => suggest(typed, e)));
    for (const [i, e] of engines.entries()) if (answers[i]) suggested[e] = answers[i]!.slice(0, 8);
  }
  const all = Object.values(suggested).flat() as string[];
  const reachesYou = all.some((s) => mentionsName(s, name));
  const lead = leadsTo(all, typed, brandC);
  let rank: number | null = null;
  let topResult = '';
  if (search) {
    const results = await search(typed);
    if (results) {
      rank = rankOf(results, host);
      try {
        topResult = results[0] ? new URL(results[0].url).hostname.replace(/^www\./, '') : '';
      } catch {
        topResult = '';
      }
    }
  }
  return { typed, how, likely, suggested, reachesYou, leadsTo: reachesYou ? '' : lead, rank, topResult };
}

async function typoDomainsOf(host: string, variants: string[], resolve: (d: string) => Promise<boolean | null>, fetcher: Fetcher): Promise<TypoDomain[]> {
  const parts = host.replace(/^www\./, '').split('.');
  const tld = parts.slice(1).join('.') || 'com';
  const out: TypoDomain[] = [];
  const names = [...new Set(variants.map(compactName).filter((v) => v.length >= 3 && /^[a-z0-9]+$/.test(v)))].slice(0, 6);
  for (const n of names) {
    const domain = `${n}.${tld}`;
    const taken = await resolve(domain);
    let title: string | undefined;
    if (taken) {
      const res = await fetcher(`https://${domain}/`, { timeoutMs: 6000, maxBytes: 200_000 });
      const m = /<title[^>]*>([^<]{1,120})/i.exec(res.text);
      if (m) title = m[1]!.trim();
    }
    out.push({ domain, taken, title });
  }
  return out;
}

const INTENTS: Array<{ q: string; test: RegExp }> = [
  { q: 'pricing', test: /\/(pricing|plans|price)(\/|$)|\bpricing\b/i },
  { q: 'login', test: /\/(login|log-in|signin|sign-in|account)(\/|$)|\b(log ?in|sign ?in)\b/i },
  { q: 'reviews', test: /\/(reviews?|testimonials?|customers?|wall-of-love)(\/|$)|\b(reviews|testimonials)\b/i },
  { q: 'alternatives', test: /\/(alternatives?|compare|vs)(\/|$)|\balternatives?\b/i },
  { q: 'download', test: /\/(download|downloads|install|get)(\/|$)|\bdownload\b/i },
  { q: 'docs', test: /\/(docs?|documentation|help|support|guide)(\/|$)|\b(docs|documentation|help center)\b/i },
];

export interface BrandOptions {
  name: string;
  host: string;
  pages: PageFacts[];
  suggest: Suggester | null;
  search: Searcher | null;
  searchSource: string;
  fetcher: Fetcher;
  resolve: ((domain: string) => Promise<boolean | null>) | null;
  variants?: number;
  /** what exactName() answered, when it was already asked */
  exact?: SpellingResult | null;
}

/** What search boxes do with your exact name. Asked before anything else about it: the rest of the test builds on the answer. */
export async function exactName(o: Pick<BrandOptions, 'name' | 'host' | 'suggest' | 'search'>): Promise<SpellingResult | null> {
  if (!o.suggest && !o.search) return null;
  return testSpelling(o.name.toLowerCase(), 'your exact name', 1, ['google', 'bing', 'duckduckgo'], o.suggest, o.search, o.name, o.host);
}

export async function brandReport(o: BrandOptions): Promise<BrandReport> {
  const risk = spellRisk(o.name);
  const variants = spellingVariants(o.name, 30);
  const exact = o.exact !== undefined ? o.exact : await exactName(o);

  const limit = o.variants ?? 14;
  // "Acme Invoices" written as two words is just the name: it's already tested as your exact name.
  const picked = variants.filter((v) => v.text !== o.name.toLowerCase()).slice(0, limit);
  const tested: SpellingResult[] = [];
  for (const [i, v] of picked.entries()) {
    // Rank lookups can cost money, so only the likeliest few.
    tested.push(await testSpelling(v.text, v.how, v.likely, ['google', 'duckduckgo'], o.suggest, i < 5 ? o.search : null, o.name, o.host));
  }

  const allLinks = o.pages.flatMap((p) => [p.url, ...p.links.filter((l) => l.internal).flatMap((l) => [l.href, l.text])]);
  const intents = INTENTS.map(({ q, test }) => {
    const hit = allLinks.find((l) => test.test(l));
    let page: string | undefined;
    if (hit && /^https?:/i.test(hit)) page = new URL(hit).pathname;
    return { query: `${o.name.toLowerCase()} ${q}`, covered: Boolean(hit), page };
  });

  const domainVariants = variants.filter((v) => !v.text.includes(' ') && !v.text.includes('.')).map((v) => v.text);
  const typoDomains = o.resolve ? await typoDomainsOf(o.host, domainVariants, o.resolve, o.fetcher) : [];

  let wikidata: BrandReport['wikidata'] = null;
  const wd = await o.fetcher(`https://www.wikidata.org/w/api.php?action=wbsearchentities&format=json&language=en&limit=5&search=${encodeURIComponent(o.name)}`, { timeoutMs: 8000, maxBytes: 200_000, headers: { Accept: 'application/json' } });
  if (wd.status === 200) {
    try {
      const j = JSON.parse(wd.text) as { search?: Array<{ label?: string; description?: string }> };
      const hit = (j.search ?? []).find((s) => compactName(s.label ?? '') === compactName(o.name));
      wikidata = hit ? { found: true, label: hit.label, description: hit.description } : { found: false };
    } catch {
      wikidata = null;
    }
  }

  // Worth listing only if it reads as a name someone might really use: spacing and numbers, not typos.
  const same = (a: string) => a.toLowerCase().replace(/\s+/g, ' ').trim() === o.name.toLowerCase().replace(/\s+/g, ' ').trim();
  const alts = new Set<string>();
  if (/\s/.test(o.name.trim())) alts.add(o.name.replace(/\s+/g, ''));
  for (const v of variants) if (/two words|digit/.test(v.how) && !v.text.includes('.')) alts.add(titleCaseName(v.text));
  const alternateNames = [...alts].filter((a) => !same(a)).slice(0, 3);

  return {
    name: o.name,
    writtenAs: writtenForms(o.name, o.pages),
    spellRisk: risk.risk,
    spellNotes: risk.notes,
    exact,
    variants: tested,
    intents,
    typoDomains,
    wikidata,
    alternateNames,
    rankSource: o.search ? o.searchSource : '',
  };
}
