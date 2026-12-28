/**
 * The sources a page should rest on. A page that states facts and points to where they come from is trusted more,
 * by people, by Google and by AI answers. So before anyone writes for a search, we look at what the pages that
 * already rank for it point to, and keep the strongest: a government body, a research paper, a standards body, the
 * maker's own documentation. Not blogs, not shops, not social posts.
 *
 * Everything here is measured, and it says why: each source carries what kind it is and how many of the top pages
 * point to it. Nothing is guessed, and no source is ever made up.
 */

import { freeHostOf } from './hosts';

/** Why a source counts, from the strongest kind of evidence down. */
export type SourceKind = 'government' | 'research' | 'standard' | 'official' | 'data' | 'reference' | 'news' | 'other';

export interface Source {
  url: string;
  host: string;
  kind: SourceKind;
  /** the kind in plain words */
  label: string;
  /** how many of the top pages point to this very address */
  citedBy: number;
  /** how many of them point to its site at all */
  siteCitedBy: number;
  /**
   * Set by whoever opens it: 'open' it answered just now, 'unchecked' it would not answer us (many journals turn
   * machines away), so open it yourself before you cite it.
   */
  state?: 'open' | 'unchecked';
  /** what the page calls itself, when it was opened. The words another site used for its link are never passed on */
  title?: string;
}

export interface PageLink {
  href: string;
  text: string;
  internal: boolean;
  place: 'nav' | 'footer' | 'main';
}

/** How much the top pages back up what they say. The bar a new page has to clear. */
export interface EvidenceBar {
  /** of the top pages read, how many point to at least one outside source in their text */
  citing: number;
  of: number;
  /** a typical top page: numbers stated, tables, pictures */
  stats: number | null;
  tables: number | null;
  images: number | null;
  /** how many of them say who wrote them, and how many show a date */
  signed: number;
  dated: number;
}

export const SOURCE_LABELS: Record<SourceKind, string> = {
  government: 'Government or public body',
  research: 'Research or a university',
  standard: 'Standards body',
  official: "The maker's own documentation",
  data: 'Published data',
  reference: 'Reference work',
  news: 'News',
  other: 'Named by several top pages',
};

const WEIGHT: Record<SourceKind, number> = { government: 6, research: 6, standard: 6, official: 5, data: 5, reference: 3, news: 3, other: 1 };

const under = (host: string, base: string): boolean => host === base || host.endsWith(`.${base}`);
const anyUnder = (host: string, bases: readonly string[]): boolean => bases.some((b) => under(host, b));

/** Never a source: places to share, shop, shorten or search, and people's own posts. */
const NEVER = [
  'facebook.com', 'fb.com', 'twitter.com', 'x.com', 'instagram.com', 'linkedin.com', 'pinterest.com', 'tiktok.com', 'youtube.com', 'youtu.be', 'vimeo.com',
  't.me', 'telegram.me', 'wa.me', 'whatsapp.com', 'reddit.com', 'quora.com', 'medium.com', 'substack.com', 'tumblr.com', 'threads.net', 'discord.com', 'discord.gg',
  'bit.ly', 't.co', 'goo.gl', 'tinyurl.com', 'ow.ly', 'buff.ly', 'lnkd.in', 'amzn.to', 'rebrand.ly', 'cutt.ly', 'shorturl.at',
  'apps.apple.com', 'play.google.com', 'chromewebstore.google.com', 'microsoftedge.microsoft.com', 'addons.mozilla.org',
  'amazon.com', 'amazon.in', 'amazon.co.uk', 'amazon.de', 'ebay.com', 'flipkart.com', 'aliexpress.com', 'etsy.com',
  'google.com', 'bing.com', 'duckduckgo.com', 'yahoo.com', 'web.archive.org', 'archive.ph', 'gravatar.com', 'wordpress.org', 'wordpress.com', 'wix.com', 'squarespace.com',
] as const;
/** Parts of Google that are documentation, not search. */
const GOOGLE_DOCS = ['developers.google.com', 'support.google.com', 'cloud.google.com', 'research.google', 'ai.google.dev', 'web.dev', 'developer.chrome.com', 'developer.android.com', 'firebase.google.com', 'policies.google.com', 'blog.google', 'transparencyreport.google.com'] as const;

const RESEARCH = [
  'arxiv.org', 'doi.org', 'nature.com', 'science.org', 'sciencedirect.com', 'springer.com', 'wiley.com', 'tandfonline.com', 'sagepub.com', 'acm.org', 'ieee.org', 'jstor.org',
  'ssrn.com', 'plos.org', 'nber.org', 'pnas.org', 'cell.com', 'thelancet.com', 'bmj.com', 'jamanetwork.com', 'nejm.org', 'cochranelibrary.com', 'ncbi.nlm.nih.gov',
  'semanticscholar.org', 'openreview.net', 'aclanthology.org', 'usenix.org', 'biorxiv.org', 'medrxiv.org', 'osf.io', 'zenodo.org',
  'oup.com', 'cambridge.org', 'apa.org', 'rand.org',
] as const;
const STANDARD = [
  'w3.org', 'ietf.org', 'rfc-editor.org', 'iso.org', 'whatwg.org', 'ecma-international.org', 'tc39.es', 'unicode.org', 'schema.org', 'iana.org', 'icann.org', 'owasp.org',
  'khronos.org', 'pcisecuritystandards.org', 'nist.gov', 'itu.int', 'iec.ch', 'opengroup.org', 'oasis-open.org', 'cve.org', 'mitre.org', 'indexnow.org', 'robotstxt.org', 'sitemaps.org',
] as const;
const PUBLIC_BODIES = ['europa.eu', 'un.org', 'oecd.org', 'worldbank.org', 'imf.org', 'wto.org', 'ilo.org', 'unesco.org', 'unicef.org', 'bis.org', 'rbi.org.in', 'npci.org.in', 'canada.ca', 'admin.ch', 'bund.de', 'iea.org'] as const;
/** Whoever counted it themselves. Sites that only gather other people's numbers are left out: go to the original. */
const DATA = ['ourworldindata.org', 'pewresearch.org', 'gallup.com', 'statcounter.com', 'httparchive.org', 'w3techs.com', 'stackoverflow.co', 'stateofjs.com', 'stateofcss.com', 'kff.org'] as const;
const REFERENCE = ['wikipedia.org', 'wikimedia.org', 'wiktionary.org', 'britannica.com', 'merriam-webster.com', 'dictionary.cambridge.org', 'oed.com', 'dictionary.com'] as const;
const NEWS = [
  'reuters.com', 'apnews.com', 'bbc.com', 'bbc.co.uk', 'nytimes.com', 'theguardian.com', 'wsj.com', 'bloomberg.com', 'ft.com', 'economist.com', 'washingtonpost.com', 'npr.org',
  'cnbc.com', 'aljazeera.com', 'dw.com', 'thehindu.com', 'indianexpress.com', 'indiatimes.com', 'livemint.com', 'hindustantimes.com', 'ndtv.com',
  'techcrunch.com', 'theverge.com', 'wired.com', 'arstechnica.com', 'zdnet.com', 'engadget.com', 'theregister.com', 'searchengineland.com', 'seroundtable.com',
] as const;
/** The maker of a thing, writing about that thing: named by where it sits on their site. */
const DOC_HOSTS = ['docs', 'doc', 'developer', 'developers', 'support', 'help', 'learn', 'kb', 'manual', 'documentation', 'wiki'] as const;
/** Only words that mean documentation. "/guide/" or "/blog/" on somebody's site is an article like any other. */
const DOC_PATHS = ['/docs/', '/doc/', '/documentation/', '/manual/', '/reference/', '/kb/', '/handbook/'] as const;
const DOC_SITES = ['developer.mozilla.org', 'learn.microsoft.com', 'support.microsoft.com', 'support.apple.com', 'developer.apple.com', 'react.dev', 'nodejs.org', 'python.org', 'php.net', 'kubernetes.io', 'git-scm.com', 'postgresql.org', 'sqlite.org', 'openai.com', 'anthropic.com', 'stripe.com', 'cloudflare.com', 'github.com', 'gitlab.com'] as const;

/** Second words that mean "government" in front of a country's two letters: gov.in, gouv.fr, go.jp, gc.ca… */
const GOV_SECOND = new Set(['gov', 'gouv', 'gob', 'govt', 'go', 'gc', 'nic', 'mil']);
const SCHOOL_SECOND = new Set(['edu', 'ac']);

/**
 * What kind of source an address is, and how we know. `known`: the site itself is one we know by name or by the
 * kind of address only such bodies can hold (.gov, .edu). Not known: it only looks like documentation ("docs." in
 * front, "/docs/" inside), which anybody's site can. null: never a source (a place to share, shop or search).
 */
export function sourceStanding(url: string): { kind: SourceKind; known: boolean } | null {
  let u: URL;
  try {
    u = new URL(url);
  } catch {
    return null;
  }
  if (u.protocol !== 'https:' && u.protocol !== 'http:') return null;
  const host = u.hostname.toLowerCase().replace(/^www\./, '');
  const labels = host.split('.');
  // A bare machine name or a number is an address on somebody's network, not a publication.
  if (labels.length < 2 || host.includes(':') || labels.every((l) => l !== '' && Number.isInteger(Number(l)))) return null;
  const last = labels[labels.length - 1]!;
  const second = labels[labels.length - 2]!;
  const path = u.pathname.toLowerCase();
  const known = (kind: SourceKind) => ({ kind, known: true });

  if (anyUnder(host, GOOGLE_DOCS)) return known(under(host, 'research.google') ? 'research' : 'official');
  if (anyUnder(host, NEVER)) return null;
  if (anyUnder(host, STANDARD)) return known('standard');
  if (anyUnder(host, REFERENCE)) return known('reference');
  if (anyUnder(host, RESEARCH)) return known('research');
  if (last === 'edu' || (last.length === 2 && SCHOOL_SECOND.has(second) && labels.length >= 3)) return known('research');
  // "gov.uk" is a whole government in two words; "go" needs a name in front of it ("meti.go.jp").
  const country = last.length === 2 && GOV_SECOND.has(second) && (second !== 'go' || labels.length >= 3);
  if (last === 'gov' || last === 'mil' || last === 'int' || country || anyUnder(host, PUBLIC_BODIES)) return known('government');
  if (anyUnder(host, DATA)) return known('data');
  if (anyUnder(host, NEWS)) return known('news');
  if (anyUnder(host, DOC_SITES)) return known('official');
  if ((labels.length >= 3 && (DOC_HOSTS as readonly string[]).includes(labels[0]!)) || DOC_PATHS.some((p) => path.includes(p))) return { kind: 'official', known: false };
  return { kind: 'other', known: false };
}

/** What kind of source this address is. null: never one (a place to share, shop or search). */
export const classifySource = (url: string): SourceKind | null => sourceStanding(url)?.kind ?? null;

/**
 * Names that sit in front of a country's two letters without being anyone's own: "example.co.uk" is one
 * organisation, "co.uk" is not.
 */
const COUNTRY_SECOND = new Set(['co', 'com', 'org', 'net', 'gov', 'edu', 'ac', 'or', 'ne', 'go', 'gob', 'gouv', 'govt', 'nic', 'mil', 'res', 'gc', 'ltd', 'plc', 'sch', 'nhs', 'info', 'biz', 'firm', 'gen', 'ind']);

/**
 * The organisation behind a host, as near as an address can say: "blog.acme.com" and "developers.acme.com" are both
 * acme.com. A page that points to its own organisation isn't pointing to an outside source.
 */
export function orgOf(host: string): string {
  const h = host.toLowerCase().replace(/^www\./, '');
  const labels = h.split('.');
  if (labels.length <= 2) return h;
  const shared = freeHostOf(h);
  if (shared) return labels.slice(-(shared.split('.').length + 1)).join('.');
  const last = labels[labels.length - 1]!;
  const second = labels[labels.length - 2]!;
  return labels.slice(last.length === 2 && COUNTRY_SECOND.has(second) ? -3 : -2).join('.');
}

const TRACKING = /^(utm_|fbclid$|gclid$|msclkid$|mc_cid$|mc_eid$|ref$|ref_src$|ref_topic$|source$|igshid$|si$|sjid$|visit_id$|share$|_hsenc$|_hsmi$|_ga$|_gl$|trk$|campaign$)/i;

/** The same page is the same source however it was linked: no fragment, no tracking words, no trailing slash. */
export function cleanSourceUrl(href: string): string | null {
  let u: URL;
  try {
    u = new URL(href);
  } catch {
    return null;
  }
  if (u.protocol !== 'https:' && u.protocol !== 'http:') return null;
  u.hash = '';
  u.username = '';
  u.password = '';
  for (const k of [...u.searchParams.keys()]) if (TRACKING.test(k)) u.searchParams.delete(k);
  u.hostname = u.hostname.toLowerCase();
  const s = u.toString();
  return s.length > 600 ? null : u.pathname.length > 1 && s.endsWith('/') && !u.search ? s.slice(0, -1) : s;
}

const siteOf = (host: string): string => host.replace(/^www\./, '');

/** Words taken from somebody else's page, made safe to pass on: one line, nothing invisible, not long. */
export function oneLine(text: string, max: number): string {
  let out = '';
  let gap = false;
  for (const ch of text) {
    const c = ch.codePointAt(0)!;
    // Spaces of every kind, line ends and control characters become one plain space; marks that hide or reorder text go.
    const invisible = (c >= 0x200b && c <= 0x200f) || (c >= 0x202a && c <= 0x202e) || (c >= 0x2060 && c <= 0x2069) || c === 0xfeff;
    if (invisible) continue;
    if (c <= 0x20 || c === 0x7f || (c >= 0x80 && c <= 0xa0) || c === 0x2028 || c === 0x2029) {
      gap = out.length > 0;
      continue;
    }
    // Never past the end, and never half a letter.
    if (out.length + (gap ? 1 : 0) + ch.length > max) break;
    if (gap) out += ' ';
    gap = false;
    out += ch;
  }
  return out;
}

/**
 * What a page calls itself, read from the start of its HTML without building the page: finding the words between
 * <title> and </title> needs no more than three searches for fixed words.
 */
export function titleOf(html: string): string {
  const head = html.slice(0, 120_000);
  const low = head.toLowerCase();
  const at = low.indexOf('<title');
  if (at < 0) return headingOf(head);
  const start = low.indexOf('>', at);
  if (start < 0) return '';
  const end = low.indexOf('</title', start);
  if (end < 0) return '';
  const raw = head.slice(start + 1, end);
  const NAMED: Record<string, string> = { amp: '&', lt: '<', gt: '>', quot: '"', apos: "'", nbsp: ' ', ndash: '–', mdash: '—', middot: '·', hellip: '…', rsquo: '’', lsquo: '‘', rdquo: '”', ldquo: '“' };
  let out = '';
  for (let i = 0; i < raw.length; i++) {
    const ch = raw[i]!;
    if (ch !== '&') {
      out += ch;
      continue;
    }
    const semi = raw.indexOf(';', i);
    const name = semi > i && semi - i <= 9 ? raw.slice(i + 1, semi) : '';
    let said: string | undefined;
    if (name.startsWith('#')) {
      const code = name[1] === 'x' || name[1] === 'X' ? Number.parseInt(name.slice(2), 16) : Number.parseInt(name.slice(1), 10);
      if (Number.isInteger(code) && code > 0 && code <= 0x10ffff) said = String.fromCodePoint(code);
    } else if (name) said = NAMED[name.toLowerCase()];
    if (said === undefined) {
      out += ch;
      continue;
    }
    out += said;
    i = semi;
  }
  return oneLine(out, 140);
}

/**
 * Some sites hand a plain-text version of a page to readers that aren't browsers (documentation sites do, for AI
 * tools). It has no <title>; its name is its first line, written "# Name". Only that line is read, and only when
 * the text isn't a web page at all.
 */
function headingOf(text: string): string {
  const start = text.trimStart();
  const top = start.slice(0, 2000).toLowerCase();
  if (!start.startsWith('# ') || ['<html', '<!doctype', '<head', '<body'].some((tag) => top.includes(tag))) return '';
  const end = start.indexOf('\n');
  const line = start.slice(2, end < 0 ? 300 : Math.min(end, 300));
  return line.includes('<') ? '' : oneLine(line, 140);
}

export interface SourceInput {
  /** the top pages for this search, each with the links found in it */
  pages: Array<{ url: string; links?: PageLink[] }>;
  /** the owner's own site: never suggested as a source for itself */
  ownDomain: string;
  /** sites the owner competes with: a reader is never sent to them for the facts */
  rivals?: string[];
  max?: number;
}

/**
 * The strongest outside pages the top results point to in their text, strongest first. A front door ("who.int")
 * is not a source for a fact, so only pages inside a site count. A site of no special standing is kept only when
 * two or more of the top pages point to it: then the field itself treats it as a reference.
 */
export function pickSources(input: SourceInput): Source[] {
  const own = orgOf(input.ownDomain);
  const rivals = new Set((input.rivals ?? []).filter(Boolean).map(orgOf));
  // Kept in the order they were met: the first result's first source comes first among equals.
  const byUrl = new Map<string, { url: string; host: string; kind: SourceKind; known: boolean; pages: Set<string> }>();
  const byHost = new Map<string, { pages: Set<string>; orgs: Set<string> }>();

  for (const page of input.pages) {
    let pageOrg = '';
    try {
      pageOrg = orgOf(new URL(page.url).hostname);
    } catch {
      continue;
    }
    for (const l of page.links ?? []) {
      if (l.internal || l.place !== 'main') continue;
      const url = cleanSourceUrl(l.href);
      if (!url) continue;
      const u = new URL(url);
      const host = siteOf(u.hostname);
      const org = orgOf(host);
      // A page pointing to its own organisation ("blog.acme.com" to "developers.acme.com") isn't naming an outside source.
      if (org === pageOrg || org === own || rivals.has(org)) continue;
      // A front door names an organisation. It doesn't back up a fact.
      if (u.pathname.length <= 1 && !u.search) continue;
      const standing = sourceStanding(url);
      if (!standing) continue;
      const had = byUrl.get(url);
      if (had) had.pages.add(page.url);
      else byUrl.set(url, { url, host, ...standing, pages: new Set([page.url]) });
      const from = byHost.get(host) ?? { pages: new Set<string>(), orgs: new Set<string>() };
      from.pages.add(page.url);
      from.orgs.add(pageOrg);
      byHost.set(host, from);
    }
  }

  const all = [...byUrl.values()]
    .map((s, met) => ({ source: { url: s.url, host: s.host, kind: s.kind, label: SOURCE_LABELS[s.kind], citedBy: s.pages.size, siteCitedBy: byHost.get(s.host)?.pages.size ?? s.pages.size } satisfies Source, known: s.known, orgs: byHost.get(s.host)?.orgs.size ?? 1, met }))
    // A body we know by name stands by itself. A site that only looks the part ("/docs/" in its address), or has no
    // standing at all, is kept when two different organisations among the top pages point to it.
    .filter((s) => s.known || s.orgs >= 2)
    .sort((a, b) => WEIGHT[b.source.kind] - WEIGHT[a.source.kind] || Number(b.known) - Number(a.known) || b.source.citedBy - a.source.citedBy || b.source.siteCitedBy - a.source.siteCitedBy || a.met - b.met);

  // No one site fills the list: two addresses each at most, and three for all the sites of one organisation.
  const perHost = new Map<string, number>();
  const perOrg = new Map<string, number>();
  const out: Source[] = [];
  for (const { source: s } of all) {
    const org = orgOf(s.host);
    const n = perHost.get(s.host) ?? 0;
    const m = perOrg.get(org) ?? 0;
    if (n >= 2 || m >= 3) continue;
    perHost.set(s.host, n + 1);
    perOrg.set(org, m + 1);
    out.push(s);
    if (out.length >= (input.max ?? 10)) break;
  }
  return out;
}

/**
 * How many sources of standing a page points to in its text: research, a public body, a standards body, official
 * documentation, published data, a reference work or the news. A link to just any site isn't counted: it may be a
 * shop, a partner or a friend, and we can't tell.
 */
export function countSources(pageUrl: string, links: PageLink[] | undefined): number {
  return outsideLinks(pageUrl, links, 400).filter((url) => {
    const kind = classifySource(url);
    return kind !== null && kind !== 'other' && !isFrontDoor(url);
  }).length;
}

const isFrontDoor = (url: string): boolean => {
  const u = new URL(url);
  return u.pathname.length <= 1 && !u.search;
};

/**
 * The outside pages a page points to in its text, each once, in the order they appear. Menus, footers and its own
 * organisation's pages are left out.
 */
export function outsideLinks(pageUrl: string, links: PageLink[] | undefined, max = 40): string[] {
  let pageOrg = '';
  try {
    pageOrg = orgOf(new URL(pageUrl).hostname);
  } catch {
    return [];
  }
  const seen = new Set<string>();
  for (const l of links ?? []) {
    if (seen.size >= max) break;
    if (l.internal || l.place !== 'main') continue;
    const url = cleanSourceUrl(l.href);
    if (!url || orgOf(new URL(url).hostname) === pageOrg) continue;
    seen.add(url);
  }
  return [...seen];
}

/** What RankTape says about one address somebody wants to cite. */
export interface SourceVerdict {
  url: string;
  /** null: not a source at all */
  kind: SourceKind | null;
  label: string;
  /** true: a body known by name. false: it only looks like documentation, or has no special standing */
  known: boolean;
  /** one plain line: cite it, or why not */
  note: string;
}

/**
 * Judges one address by what it is, before anybody opens it: a kind of source, the owner's own site, a rival, a
 * front door, or no source at all. Whether it is still there is for whoever opens it to add.
 */
export function judgeSource(href: string, input: { ownDomain: string; rivals?: string[] }): SourceVerdict | null {
  const url = cleanSourceUrl(href);
  if (!url) return null;
  const host = new URL(url).hostname;
  const org = orgOf(host);
  const no = (note: string): SourceVerdict => ({ url, kind: null, label: 'Not a source', known: false, note });
  // A bare machine name or a number is an address on somebody's network.
  if (!host.includes('.') || host.includes(':') || host.split('.').every((l) => l !== '' && Number.isInteger(Number(l)))) return no('Not a public website.');
  if (org === orgOf(input.ownDomain)) return no('This is your own site. A fact needs somebody else to back it up.');
  if ((input.rivals ?? []).filter(Boolean).some((r) => orgOf(r) === org)) return no("This is a competitor. Don't send your readers there for the facts: find where they got it.");
  const standing = sourceStanding(url);
  if (!standing) return no('A place to share, shop, shorten or search. Link to where the fact was first published.');
  if (isFrontDoor(url)) return no('This is a front door: it names an organisation but backs up nothing. Link to the page that states the fact.');
  const label = SOURCE_LABELS[standing.kind];
  if (standing.kind === 'other') return { url, ...standing, label: 'A site of no special standing', note: 'Fine to link for what this site itself did or said. For a number or a study, find the original it got it from.' };
  if (!standing.known) return { url, ...standing, label, note: 'Looks like documentation. Good for facts about that product, not for anything else.' };
  return { url, ...standing, label, note: 'A strong source. Cite it for what it really says.' };
}

const middle = (xs: number[]): number | null => {
  const s = xs.filter((x) => Number.isFinite(x)).sort((a, b) => a - b);
  return s.length ? s[Math.floor(s.length / 2)]! : null;
};

/** The bar the top pages set: how many of them back up what they say, and how much a typical one shows. */
export function evidenceBar(pages: Array<{ url: string; links?: PageLink[]; stats?: number; tables?: number; images?: number; author?: boolean; dated?: boolean }>): EvidenceBar | null {
  const read = pages.filter((p) => p.links !== undefined);
  if (!read.length) return null;
  const has = (k: 'stats' | 'tables' | 'images') => read.map((p) => p[k]).filter((n): n is number => typeof n === 'number');
  return {
    citing: read.filter((p) => countSources(p.url, p.links) > 0).length,
    of: read.length,
    stats: middle(has('stats')),
    tables: middle(has('tables')),
    images: middle(has('images')),
    signed: read.filter((p) => p.author).length,
    dated: read.filter((p) => p.dated).length,
  };
}

/** Where a rule in a writing brief comes from, so nobody has to take our word for it. */
export interface Basis {
  rule: string;
  says: string;
  from: string;
  url: string;
}

export const BRIEF_BASIS: Basis[] = [
  {
    rule: 'Point to your sources',
    says: 'A link "can also add value by connecting users (and Google) to another resource that corroborates what you\'re writing about". Only link to what you trust.',
    from: 'Google, SEO Starter Guide',
    url: 'https://developers.google.com/search/docs/fundamentals/seo-starter-guide',
  },
  {
    rule: 'Check every fact',
    says: '"It is critical to manually factcheck and review all AI-generated content" before it is published.',
    from: 'Google, guidance on generative AI content',
    url: 'https://developers.google.com/search/docs/fundamentals/using-gen-ai-content',
  },
  {
    rule: 'Add what only you know',
    says: 'Google asks of a page: "Does the content provide original information, reporting, research, or analysis?"',
    from: 'Google, Creating helpful, reliable, people-first content',
    url: 'https://developers.google.com/search/docs/fundamentals/creating-helpful-content',
  },
  {
    rule: 'Say who wrote it',
    says: '"We strongly encourage adding accurate authorship information". A made-up author is deception.',
    from: 'Google, Creating helpful, reliable, people-first content',
    url: 'https://developers.google.com/search/docs/fundamentals/creating-helpful-content',
  },
  {
    rule: 'One strong page, not many thin ones',
    says: 'Using AI "to generate many pages without adding value for users may violate" Google\'s spam policy on scaled content.',
    from: 'Google, guidance on generative AI content',
    url: 'https://developers.google.com/search/docs/fundamentals/using-gen-ai-content',
  },
  {
    rule: 'Answer the question in the title and in one paragraph',
    says: 'Of 468,037 pages cited by AI answers in 2026, those "whose title and paragraphs match the questions people ask are cited more". FAQ blocks, structured data and summary boxes made no difference inside one website.',
    from: 'What Drives AI Citations? (arXiv, October 2026)',
    url: 'https://arxiv.org/abs/2610.15033',
  },
];
