import { breath, BROWSER_UA, pool, type Fetcher, type FetchResult } from './http';
import { isHtml, parsePage } from './html';
import { hasLegal, reachable } from './human';
import { iconOf, leftoversIn, type Leftover } from './leftovers';
import { hidesFromGoogle, pageHides } from './listing';
import { neverDrawn, type CopySeen } from './plaincopy';
import { parseRobots, type Robots } from './robots';
import { PRIVATE_PAGE, meantToBeFound, surelyDead } from './sure';
import type { PageFacts, ProgressEvent } from './types';

export interface SitemapInfo {
  found: boolean;
  sources: string[];
  urls: string[];
  lastmods: Map<string, string>;
  errors: string[];
  compressed: boolean;
}

export interface UrlProbe {
  url: string;
  status: number;
  finalUrl: string;
  redirected: boolean;
  noindex: boolean;
  ms: number;
}

export interface Crawl {
  requested: string;
  origin: string;
  host: string;
  home: PageFacts | null;
  homeHtml: string;
  /** the home page arrived empty and its host gave a plain copy: the words in it, and the words the page had itself */
  homeCopy?: CopySeen;
  homeHeaders: Headers;
  homeStatus: number;
  homeError: string;
  /** a firewall answered instead of the site */
  challenged: boolean;
  usedBrowserUa: boolean;
  pages: PageFacts[];
  robots: Robots | null;
  robotsStatus: number;
  sitemap: SitemapInfo;
  sitemapSample: UrlProbe[];
  /** by the page's one name (normalizeUrl); `as` is the address as the link has it, and that is the one we open */
  linkedFrom: Map<string, { from: string; text: string; count: number; as: string }>;
  broken: Array<{ url: string; status: number; from: string; text: string }>;
  redirecting: Array<{ url: string; to: string; from: string }>;
  checkedLinks: number;
  /** `drawsItself`: it comes with scripts and hardly any words, so a person may see more than we do */
  /** signIn: a made-up address asks who you are first, so nothing is known about missing pages */
  notFound: { status: number; words: number; title: string; hasLinks: boolean; ok: boolean; drawsItself?: boolean; signIn?: boolean };
  /** no page we read links to it in its HTML, and yet it is there (posthog.com draws its menu in the browser) */
  unlinked?: { contact?: string; legal?: string };
  /** the browser tab has an icon, named in the page or at /favicon.ico */
  icon: boolean;
  /** what the tool that made the site left on it (leftovers.ts) */
  leftovers: Leftover[];
  http: { checked: boolean; redirectsToHttps: boolean; status: number };
  /** named: the other address opens too, and says which one is the real one */
  www: { checked: boolean; variant: string; status: number; sameSite: boolean; named?: true };
}

const SKIP = /\.(pdf|jpe?g|png|gif|svg|webp|avif|ico|css|js|mjs|json|xml|rss|txt|zip|gz|dmg|exe|pkg|msi|deb|rpm|apk|mp4|webm|mov|mp3|wav|woff2?|ttf|otf)(\?|$)/i;
/** Pages that tell a stranger the most. We read these first. */
const KEY_PAGES = /\/(pricing|plans|features?|product|products|about|contact|blog|docs?|documentation|guides?|compare|vs|alternatives?|faq|help|reviews?|testimonials?|customers?|case-studies|download|security|changelog|terms|privacy|shop|services?)(\/|$)/i;

/** Query values that pick a different page (WordPress ?p=12, ?page_id=, a product id). Anything else (?plan=pro, ?ref=…) is the same page. */
const PAGE_PARAMS = /^(p|page_id|id|cat|category|product|post|article|item|lang|hl)$/i;

export function normalizeUrl(raw: string): string {
  const u = new URL(raw);
  u.hash = '';
  for (const k of [...u.searchParams.keys()]) if (!PAGE_PARAMS.test(k)) u.searchParams.delete(k);
  u.searchParams.sort();
  if (u.pathname !== '/' && u.pathname.endsWith('/')) u.pathname = u.pathname.slice(0, -1);
  return u.toString();
}

/** An answer that says "not you" or "not so fast": the site is there, and it kept this test out. */
const keptOut = (status: number): boolean => [401, 403, 429, 430, 503].includes(status);
/** Hung up on, without a word: some doors do that to whoever doesn't look like a browser (kagi.com, 28 December 2026). */
const hungUp = (r: FetchResult): boolean => r.status === 0 && /ECONNRESET|socket hang up|other side closed|EPIPE|socket connection was closed/i.test(r.error ?? '');
const challengeSeen = (r: FetchResult) => r.headers.get('cf-mitigated') === 'challenge' || /<title>\s*(just a moment|attention required|access denied|security check)/i.test(r.text.slice(0, 4000));

async function openHome(input: string, fetcher: Fetcher): Promise<{ res: FetchResult; browser: boolean; url: string }> {
  const candidates = /^https?:\/\//i.test(input) ? [input] : [`https://${input}`, `http://${input}`];
  let last: { res: FetchResult; browser: boolean; url: string } | null = null;
  for (const url of candidates) {
    let res = await fetcher(url);
    let browser = false;
    // Some firewalls refuse anything that doesn't look like a browser. Try once more before giving up.
    if (keptOut(res.status) || hungUp(res) || challengeSeen(res)) {
      const again = await fetcher(url, { headers: { 'User-Agent': BROWSER_UA } });
      if (again.status === 200 && !challengeSeen(again)) {
        res = again;
        browser = true;
      }
    }
    last = { res, browser, url };
    if (res.status > 0) return last;
  }
  return last!;
}

function emptySitemap(): SitemapInfo {
  return { found: false, sources: [], urls: [], lastmods: new Map(), errors: [], compressed: false };
}

/** How much of a site's sitemaps is read. The defaults suit a site's own; somebody else's gets a lighter touch. */
export interface SitemapLimits {
  /** sitemap files opened */
  files?: number;
  /** addresses kept */
  urls?: number;
  /** bytes read of each file */
  bytes?: number;
  timeoutMs?: number;
}

export async function readSitemaps(origin: string, robots: Robots | null, fetcher: Fetcher, limits: SitemapLimits = {}): Promise<SitemapInfo> {
  const most = { files: limits.files ?? 40, urls: limits.urls ?? 20_000, bytes: limits.bytes ?? 20_000_000, timeoutMs: limits.timeoutMs ?? 15_000 };
  const out = emptySitemap();
  const listed = robots?.sitemaps ?? [];
  const guesses = [`${origin}/sitemap.xml`, `${origin}/sitemap_index.xml`, `${origin}/sitemap-index.xml`, `${origin}/wp-sitemap.xml`];
  const seen = new Set<string>();
  const seenUrls = new Set<string>();
  const queue: Array<{ url: string; depth: number; guess: boolean }> = [
    ...listed.map((url) => ({ url, depth: 0, guess: false })),
    ...guesses.map((url) => ({ url, depth: 0, guess: true })),
  ];
  let opened = 0;
  while (queue.length && opened < most.files && out.urls.length < most.urls) {
    const item = queue.shift()!;
    if (seen.has(item.url)) continue;
    // Once we have a real sitemap, there's no need to guess other addresses.
    if (item.guess && out.found) continue;
    seen.add(item.url);
    opened++;
    if (/\.gz($|\?)/i.test(item.url)) {
      out.compressed = true;
      continue;
    }
    const res = await fetcher(item.url, { timeoutMs: most.timeoutMs, maxBytes: most.bytes, headers: { Accept: 'application/xml,text/xml,*/*' } });
    if (res.status !== 200) {
      // "Not so fast" is said to us, not to Google.
      if (!item.guess && surelyDead(item.url, res.status)) out.errors.push(`${item.url} answered ${res.status}`);
      continue;
    }
    const isIndex = /<sitemapindex[\s>]/i.test(res.text);
    const isSet = /<urlset[\s>]/i.test(res.text);
    // Google takes three kinds of lists: XML, a feed (RSS, Atom) and a plain list of addresses.
    const listed = isIndex || isSet || item.guess ? [] : otherList(res.text, item.url);
    if (listed.length) {
      out.found = true;
      out.sources.push(item.url);
      for (const loc of listed) {
        if (seenUrls.has(loc) || out.urls.length >= most.urls) continue;
        seenUrls.add(loc);
        out.urls.push(loc);
      }
      continue;
    }
    if (!isIndex && !isSet) {
      if (!item.guess) out.errors.push(`${item.url} is not a sitemap: it answers with ${/^\s*(?:<!doctype html|<html)/i.test(res.text) ? 'a web page' : 'something else'}`);
      continue;
    }
    out.found = true;
    out.sources.push(item.url);
    const blocks = res.text.match(/<(?:url|sitemap)>[\s\S]*?<\/(?:url|sitemap)>/gi) ?? [];
    for (const b of blocks) {
      const loc = /<loc>\s*(?:<!\[CDATA\[)?\s*([^<\]\s]+)/i.exec(b)?.[1];
      if (!loc) continue;
      if (isIndex) {
        if (item.depth < 2) queue.push({ url: loc, depth: item.depth + 1, guess: false });
      } else if (!seenUrls.has(loc) && out.urls.length < most.urls) {
        seenUrls.add(loc);
        out.urls.push(loc);
        const lastmod = /<lastmod>\s*([^<\s]+)/i.exec(b)?.[1];
        if (lastmod) out.lastmods.set(loc, lastmod);
      }
    }
  }
  return out;
}

/** The addresses in a feed, or in a plain list: https://developers.google.com/search/docs/crawling-indexing/sitemaps/build-sitemap */
export function otherList(text: string, from: string): string[] {
  const host = new URL(from).host;
  const mine = (raw: string | undefined): string[] => {
    try {
      const u = new URL((raw ?? '').replace(/^<!\[CDATA\[|\]\]>$/g, '').replace(/&amp;/g, '&').trim());
      return u.host === host ? [u.href] : [];
    } catch {
      return [];
    }
  };
  if (/^\s*(?:<\?xml[^>]*>\s*)?(?:<!--[\s\S]*?-->\s*|<\?[^>]*>\s*)*<(?:rss|feed)[\s>]/i.test(text)) {
    return [...text.matchAll(/<(item|entry)[\s>][\s\S]*?<\/\1>/gi)].flatMap(([one]) => mine(/<link>\s*([^<]*(?:<!\[CDATA\[[^\]]*\]\]>)?)/i.exec(one)?.[1] || /<link\b[^>]*\bhref="([^"]+)"/i.exec(one)?.[1]));
  }
  const lines = text.split(/\r?\n/).map((l) => l.trim()).filter(Boolean);
  return lines.length && lines.every((l) => /^https?:\/\/\S+$/.test(l)) ? lines.flatMap(mine) : [];
}

/** Evenly spread, so a big sitemap gets checked from start to end. */
function spread<T>(items: T[], n: number): T[] {
  if (items.length <= n) return items;
  const step = items.length / n;
  return Array.from({ length: n }, (_, i) => items[Math.floor(i * step)]!);
}

function noindexIn(f: PageFacts): boolean {
  return hidesFromGoogle(f.robots) || hidesFromGoogle(f.xRobots);
}

export interface CrawlOptions {
  url: string;
  fetcher: Fetcher;
  maxPages?: number;
  local?: boolean;
  /** keep each page's words without the menu and the footer too, for the check for copied pages (made.ts) */
  ownWords?: boolean;
  onProgress?: (e: ProgressEvent) => void;
  /** the home page is read; the other pages are still to come */
  onHome?: (c: Crawl) => void;
  /** robots.txt and the sitemap are read too. Waited for, so the site is never asked by two of us at once. */
  beforePages?: (c: Crawl) => Promise<void>;
  /** every page we open is read; links and the sitemap are still to be checked, which on a big site takes as long again */
  onPages?: (c: Crawl) => void;
}

/**
 * Part of a site with a list of its own: /docs/sitemap.xml beside /sitemap.xml. Looked for only where pages we read are
 * missing from the main list, and in three places at most.
 */
async function sectionSitemaps(out: Crawl, fetcher: Fetcher): Promise<void> {
  if (!out.sitemap.found) return;
  const path = (u: string) => new URL(u).pathname.replace(/\/$/, '');
  const inMap = new Set(out.sitemap.urls.flatMap((u) => (URL.canParse(u) ? [path(u)] : [])));
  const parts = new Map<string, number>();
  for (const p of out.pages) {
    const part = path(p.finalUrl).split('/')[1];
    if (part && !inMap.has(path(p.finalUrl)) && meantToBeFound(p)) parts.set(part, (parts.get(part) ?? 0) + 1);
  }
  for (const [part, n] of [...parts].sort((a, b) => b[1] - a[1]).slice(0, 3)) {
    if (n < 2) continue;
    const res = await fetcher(`${out.origin}/${part}/sitemap.xml`, { timeoutMs: 8000, maxBytes: 5_000_000, headers: { Accept: 'application/xml,text/xml,*/*' } });
    if (res.status !== 200 || !/<urlset[\s>]/i.test(res.text)) continue;
    out.sitemap.sources.push(res.url || `${out.origin}/${part}/sitemap.xml`);
    for (const m of res.text.matchAll(/<loc>\s*(?:<!\[CDATA\[)?\s*([^<\]\s]+)/gi)) if (out.sitemap.urls.length < 20_000 && URL.canParse(m[1]!)) out.sitemap.urls.push(m[1]!);
  }
}

/** Walk the site the way a search engine would: robots.txt, the sitemap, then the links on each page. */
export async function crawl(opts: CrawlOptions): Promise<Crawl> {
  const { fetcher, onProgress } = opts;
  const maxPages = Math.max(1, opts.maxPages ?? 30);
  onProgress?.({ step: 'Opening your home page', detail: opts.url });
  const opened = await openHome(opts.url, fetcher);
  const first = opened.res;
  const finalUrl = first.url || opened.url;
  const parsedFinal = new URL(finalUrl);
  const origin = parsedFinal.origin;
  const host = parsedFinal.host;
  const headersFor = (extra?: Record<string, string>) => ({ ...(opened.browser ? { 'User-Agent': BROWSER_UA } : {}), ...extra });
  const out: Crawl = {
    requested: opts.url,
    origin,
    host,
    home: null,
    homeHtml: first.text,
    homeCopy: first.copy,
    homeHeaders: first.headers,
    homeStatus: first.status,
    homeError: first.error ?? '',
    challenged: challengeSeen(first) || keptOut(first.status) || hungUp(first),
    usedBrowserUa: opened.browser,
    pages: [],
    robots: null,
    robotsStatus: 0,
    sitemap: emptySitemap(),
    sitemapSample: [],
    linkedFrom: new Map(),
    broken: [],
    redirecting: [],
    checkedLinks: 0,
    notFound: { status: 0, words: 0, title: '', hasLinks: false, ok: false },
    icon: false,
    leftovers: [],
    http: { checked: false, redirectsToHttps: false, status: 0 },
    www: { checked: false, variant: '', status: 0, sameSite: false },
  };
  if (first.status === 0 || !isHtml(first.headers.get('content-type') ?? '', first.text)) return out;

  const toFacts = (res: FetchResult, url: string, depth: number): PageFacts => {
    const facts = parsePage(res.text, url, { status: res.status, ms: res.ms, xRobots: res.headers.get('x-robots-tag') ?? '', contentType: res.headers.get('content-type') ?? '', finalUrl: res.url || url, depth, ownWords: opts.ownWords });
    return neverDrawn(res) ? { ...facts, unseen: true } : res.copy ? { ...facts, fromCopy: true } : facts;
  };

  // An error page, or a security check, is not the site: judged as one, it "had no name in its title" (28 Dec 2026).
  if (out.challenged || first.status >= 400) {
    opts.onHome?.(out);
    return out;
  }
  out.home = toFacts(first, finalUrl, 0);
  out.pages.push(out.home);
  opts.onHome?.(out);

  onProgress?.({ step: 'Reading robots.txt and your sitemap' });
  const [robotsRes, icon] = await Promise.all([
    fetcher(`${origin}/robots.txt`, { timeoutMs: 8000, maxBytes: 500_000, headers: headersFor({ Accept: 'text/plain,*/*' }) }),
    iconOf(out.home.finalUrl, out.home.favicon, fetcher),
  ]);
  out.icon = icon.found;
  // The website of the tool itself wears its own picture.
  out.leftovers = leftoversIn({ title: out.home.title, description: out.home.description, picture: out.home.ogImage, icon: icon.print }).filter((l) => !host.toLowerCase().includes(l.maker.toLowerCase().replace(/[^a-z0-9]/g, '')));
  out.robotsStatus = robotsRes.status;
  if (robotsRes.status === 200 && !/<html/i.test(robotsRes.text.slice(0, 500))) out.robots = parseRobots(robotsRes.text);
  out.sitemap = await readSitemaps(origin, out.robots, fetcher);
  await opts.beforePages?.(out);

  const seen = new Set<string>([normalizeUrl(finalUrl), normalizeUrl(opts.url.startsWith('http') ? opts.url : finalUrl)]);
  const sameSite = (u: string) => {
    try {
      return new URL(u).host.replace(/^www\./, '') === host.replace(/^www\./, '');
    } catch {
      return false;
    }
  };
  const remember = (from: PageFacts) => {
    for (const l of from.links) {
      if (!l.internal || SKIP.test(l.href)) continue;
      const key = normalizeUrl(l.href);
      const had = out.linkedFrom.get(key);
      if (had) had.count++;
      else out.linkedFrom.set(key, { from: from.finalUrl, text: l.text, count: 1, as: l.href.replace(/#.*$/, '') });
    }
  };
  remember(out.home);

  // Links first, because that's how people and crawlers move. The sitemap fills in whatever links don't reach.
  // framer.com, 28 December 2026: "/blog/x/" is a page there and "/blog/x" is not. A page has one name here, and is always
  // opened by the address its link or the sitemap gives.
  const listedAs = new Map(out.sitemap.urls.map((u) => [normalizeUrl(u), u]));
  const asGiven = (url: string) => out.linkedFrom.get(url)?.as ?? listedAs.get(url) ?? url;
  let frontier: Array<{ url: string; depth: number }> = [...out.linkedFrom.keys()].map((url) => ({ url, depth: 1 }));
  let viaSitemap = false;
  while (out.pages.length < maxPages) {
    // One entry per page, at the shallowest depth it was found: many pages link to the same few.
    const shallowest = new Map<string, { url: string; depth: number }>();
    for (const f of frontier) if (!seen.has(f.url) && (!shallowest.has(f.url) || shallowest.get(f.url)!.depth > f.depth)) shallowest.set(f.url, f);
    frontier = [...shallowest.values()];
    if (!frontier.length) {
      if (viaSitemap) break;
      viaSitemap = true;
      frontier = spread(out.sitemap.urls.filter((u) => sameSite(u) && !SKIP.test(u)).map(normalizeUrl), maxPages).map((url) => ({ url, depth: -1 }));
      continue;
    }
    frontier.sort((a, b) => Number(KEY_PAGES.test(new URL(b.url).pathname)) - Number(KEY_PAGES.test(new URL(a.url).pathname)) || a.depth - b.depth || a.url.length - b.url.length);
    const batch = frontier.splice(0, Math.min(6, maxPages - out.pages.length));
    for (const b of batch) seen.add(b.url);
    const results = await pool(batch, 4, async (b) => ({ b, res: await fetcher(asGiven(b.url), { headers: headersFor(), timeoutMs: 12_000 }) }));
    for (const { b, res } of results) {
      await breath();
      if (res.status >= 300 || res.status === 0) {
        const hit = out.linkedFrom.get(b.url);
        const again = hit && surelyDead(b.url, res.status) ? await fetcher(asGiven(b.url), { headers: headersFor(), timeoutMs: 12_000 }) : null;
        if (hit && again && surelyDead(b.url, again.status)) out.broken.push({ url: b.url, status: res.status, from: hit.from, text: hit.text });
        continue;
      }
      if (!isHtml(res.headers.get('content-type') ?? '', res.text)) continue;
      const finalKey = normalizeUrl(res.url || b.url);
      if (finalKey !== b.url) {
        const hit = out.linkedFrom.get(b.url);
        if (hit) out.redirecting.push({ url: b.url, to: finalKey, from: hit.from });
        if (!sameSite(finalKey) || seen.has(finalKey)) continue;
        seen.add(finalKey);
      }
      const facts = toFacts(res, b.url, b.depth);
      out.pages.push(facts);
      onProgress?.({ step: 'Reading your pages', detail: new URL(b.url).pathname, done: out.pages.length, of: maxPages });
      remember(facts);
      if (b.depth >= 0) frontier.push(...facts.links.filter((l) => l.internal && !SKIP.test(l.href)).map((l) => ({ url: normalizeUrl(l.href), depth: b.depth + 1 })));
    }
  }

  await sectionSitemaps(out, fetcher);
  opts.onPages?.(out);

  // Links on the pages we read, that we didn't open ourselves.
  onProgress?.({ step: 'Checking links' });
  const crawled = new Set(out.pages.map((p) => normalizeUrl(p.url)));
  const brokenSeen = new Set(out.broken.map((b) => b.url));
  const unchecked = [...out.linkedFrom.entries()].filter(([u]) => !crawled.has(u) && !seen.has(u) && !brokenSeen.has(u)).slice(0, 100);
  await pool(unchecked, 6, async ([key, hit]) => {
    const url = hit.as;
    let res = await fetcher(url, { method: 'HEAD', headers: headersFor(), timeoutMs: 8000 });
    if (res.status === 405 || res.status === 501 || res.status === 403 || res.status === 0) res = await fetcher(url, { headers: headersFor(), timeoutMs: 8000, maxBytes: 200_000 });
    // Some servers answer a quick look (HEAD) with "not found" and a real one with the page: only what a real look says counts.
    if (surelyDead(url, res.status)) res = await fetcher(url, { headers: headersFor(), timeoutMs: 8000, maxBytes: 200_000 });
    if (surelyDead(url, res.status)) out.broken.push({ url: key, status: res.status, from: hit.from, text: hit.text });
  });
  out.checkedLinks = out.linkedFrom.size;

  // A spread of sitemap addresses, to see whether what you tell search engines is true.
  if (out.sitemap.urls.length) {
    onProgress?.({ step: 'Checking the pages in your sitemap' });
    const byUrl = new Map(out.pages.map((p) => [normalizeUrl(p.url), p]));
    out.sitemapSample = await pool(spread(out.sitemap.urls, 30), 5, async (raw) => {
      const known = byUrl.get(normalizeUrl(raw));
      if (known) return { url: raw, status: known.status, finalUrl: known.finalUrl, redirected: normalizeUrl(known.finalUrl) !== normalizeUrl(raw), noindex: noindexIn(known), ms: known.ms };
      let res = await fetcher(raw, { headers: headersFor(), timeoutMs: 10_000, maxBytes: 600_000 });
      if (surelyDead(raw, res.status)) res = await fetcher(raw, { headers: headersFor(), timeoutMs: 10_000, maxBytes: 600_000 });
      const noindex = pageHides(res.text, res.headers);
      return { url: raw, status: res.status, finalUrl: res.url || raw, redirected: normalizeUrl(res.url || raw) !== normalizeUrl(raw), noindex, ms: res.ms };
    });
  }

  // What happens on an address that doesn't exist? Should be a real "not found".
  const probeUrl = `${origin}/ranktape-check-${Math.random().toString(36).slice(2, 10)}`;
  const nf = await fetcher(probeUrl, { headers: headersFor(), timeoutMs: 8000, maxBytes: 800_000 });
  if (nf.status > 0) {
    const f = toFacts(nf, probeUrl, 0);
    out.notFound = { status: nf.status, words: f.words, title: f.title, hasLinks: f.links.some((l) => l.internal), ok: (nf.status === 404 || nf.status === 410) && nf.text.length < 799_000, drawsItself: f.words < 60 && f.scripts.length > 2, ...(PRIVATE_PAGE.test(new URL(nf.url || probeUrl).pathname) ? { signIn: true } : {}) };
  }

  // Before anything is said to be missing, we knock where it usually lives.
  const links = out.pages.flatMap((p) => p.links);
  const knock = async (there: boolean, paths: string[], says: RegExp): Promise<string | undefined> => {
    if (there) return undefined;
    for (const path of paths) {
      const res = await fetcher(`${origin}${path}`, { headers: headersFor(), timeoutMs: 8000, maxBytes: 800_000 });
      if (res.status !== 200 || !isHtml(res.headers.get('content-type') ?? '', res.text)) continue;
      const f = toFacts(res, `${origin}${path}`, 1);
      // A site that answers every address with its front page has said nothing.
      if (says.test(`${f.title} ${f.h1.join(' ')}`) && f.title !== out.notFound.title) return f.finalUrl;
    }
    return undefined;
  };
  if (out.home && !opts.local) {
    const legal = await knock(hasLegal(links), ['/privacy', '/terms', '/privacy-policy', '/legal'], /privacy|terms|legal/i);
    const contact = await knock(reachable(links), ['/contact', '/support'], /contact|support|help|talk to|touch/i);
    if (legal || contact) out.unlinked = { ...(legal ? { legal } : {}), ...(contact ? { contact } : {}) };
  }

  if (!opts.local) {
    if (parsedFinal.protocol === 'https:') {
      const h = await fetcher(`http://${host}/`, { manual: true, timeoutMs: 8000, maxBytes: 20_000 });
      const to = h.headers.get('location') ?? '';
      out.http = { checked: h.status > 0, redirectsToHttps: h.status >= 300 && h.status < 400 && /^https:/i.test(to), status: h.status };
    }
    const bare = host.replace(/^www\./, '');
    const variant = host.startsWith('www.') ? bare : `www.${bare}`;
    const w = await fetcher(`https://${variant}/`, { timeoutMs: 8000, maxBytes: 200_000 });
    let same = false;
    if (w.status > 0) {
      try {
        same = new URL(w.url || '').host === host;
      } catch {
        same = false;
      }
    }
    // Both open, and the second one names the first as the real one: search engines follow that (Google: rel="canonical").
    const names = w.status === 200 && !same ? toFacts(w, `https://${variant}/`, 0).canonical : '';
    out.www = { checked: true, variant, status: w.status, sameSite: same, ...(names && new URL(names, `https://${variant}/`).host === host ? { named: true } : {}) };
  }
  return out;
}
