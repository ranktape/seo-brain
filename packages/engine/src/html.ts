import { NodeType, parse, type HTMLElement, type Node } from 'node-html-parser';
import { calm } from './calm';
import { openFormsIn } from './forms';
import { asMeant, NOT_SAID } from './headline';
import type { Heading, JsonLdItem, PageFacts } from './types';

const CTA_WORDS = /\b(start|try|get|buy|sign ?up|join|book|download|install|subscribe|create|request|contact|demo|free|pricing|see plans|shop|order|add to)\b/i;
const NAV_WORDS = /^(home|pricing|plans|features?|docs?|documentation|blog|about|about us|contact|contact us|faq|help|support|log ?in|sign ?in|menu|close|open menu|toggle .*|skip to .*)$/i;
const PRICE = /[$€£₹¥]\s?\d|\b\d+(?:[.,]\d+)?\s?(?:usd|eur|gbp|inr|rs\.?)\b|\/\s?(?:mo|month|yr|year|user)\b|per month|per year/i;
const STAT = /(?:\b\d[\d,.]*\s?(?:%|percent|x\b|×|k\b|m\b|million|billion|thousand|hours?|minutes?|seconds?|days?|weeks?|months?|years?|users?|customers?|people|companies|sites?)|[$€£₹]\s?\d)/gi;

function clean(s: string | undefined): string {
  return (s ?? '').replace(/\s+/g, ' ').trim();
}

const INLINE = new Set(['span', 'b', 'i', 'em', 'strong', 'u', 's', 'small', 'sub', 'sup', 'code', 'kbd', 'mark', 'abbr', 'cite', 'q', 'font', 'time', 'bdi', 'bdo', 'data', 'var', 'wbr', 'ins', 'del', 'tt']);
const HIDDEN = new Set(['script', 'style', 'noscript', 'template', 'svg', 'head']);

/**
 * Readable text, with words kept apart. Plain `.text` glues "<div>Mac</div><div>Windows</div>" into
 * "MacWindows", which breaks every phrase after it. `skip` leaves a part out with everything in it.
 */
export function textOf(el: HTMLElement, skip?: (part: HTMLElement, tag: string) => boolean, apart?: Set<string>): string {
  let out = '';
  const firstChar = (n: Node): string => {
    if (n.nodeType === NodeType.TEXT_NODE) return n.text.trimStart().charAt(0);
    for (const c of n.childNodes) {
      const f = firstChar(c);
      if (f) return f;
    }
    return '';
  };
  const walk = (n: Node) => {
    if (n.nodeType === NodeType.TEXT_NODE) {
      out += n.text;
      return;
    }
    if (n.nodeType !== NodeType.ELEMENT_NODE) return;
    const tag = (n as HTMLElement).rawTagName?.toLowerCase() ?? '';
    if (HIDDEN.has(tag) || skip?.(n as HTMLElement, tag)) return;
    const inline = INLINE.has(tag);
    // A span styled as its own line: "Download for<span>Mac</span>".
    // Only the end of what is written so far is looked at: a long article has thousands of links, and reading it all
    // again at each one took five seconds.
    const parted = inline && /\p{Ll}$/u.test(out.slice(-2)) && /\p{Lu}/u.test(firstChar(n));
    // The page itself wrote no space here ("Pocket<span>Base</span>"): whoever compares spellings has to know.
    if (parted && apart && apart.size < 200) apart.add(`${/\S{1,40}$/.exec(out.slice(-40))?.[0] ?? ''} ${/^\s*(\S{1,40})/.exec(n.text)?.[1] ?? ''}`);
    if (!inline || parted) out += ' ';
    for (const c of n.childNodes) walk(c);
    if (!inline) out += ' ';
  };
  for (const c of el.childNodes) walk(c);
  return clean(out);
}

const onlyForShow = (part: HTMLElement, tag: string): boolean => NOT_SAID.has(tag) || part.getAttribute('aria-hidden')?.toLowerCase() === 'true';
/** A heading as the page means it (headline.ts). */
const headingOf = (h: HTMLElement): string => asMeant(clean(h.getAttribute('aria-label')), textOf(h, onlyForShow), textOf(h));

function flattenLd(node: unknown, out: JsonLdItem[]): void {
  if (Array.isArray(node)) {
    for (const n of node) flattenLd(n, out);
    return;
  }
  if (!node || typeof node !== 'object') return;
  const o = node as Record<string, unknown>;
  if (Array.isArray(o['@graph'])) flattenLd(o['@graph'], out);
  const t = o['@type'];
  if (typeof t === 'string') out.push({ type: t, data: o });
  else if (Array.isArray(t)) for (const x of t) if (typeof x === 'string') out.push({ type: x, data: o });
}

/**
 * Every tag that passes, in the page's own order. The library's own search copies everything it has found at each
 * step, so a page of three million letters full of links took it twenty seconds; this walks the page once.
 */
export function every(from: HTMLElement, passes: (el: HTMLElement, tag: string) => boolean): HTMLElement[] {
  const out: HTMLElement[] = [];
  const left: Node[] = [...from.childNodes].reverse();
  while (left.length) {
    const n = left.pop()!;
    if (n.nodeType !== NodeType.ELEMENT_NODE) continue;
    const el = n as HTMLElement;
    if (passes(el, el.rawTagName?.toLowerCase() ?? '')) out.push(el);
    for (let i = n.childNodes.length - 1; i >= 0; i--) left.push(n.childNodes[i]!);
  }
  return out;
}
const tags = (from: HTMLElement, ...names: string[]): HTMLElement[] => every(from, (_, tag) => names.includes(tag));

/** Takes these out of the page, a whole parent at a time. */
function takeOut(gone: HTMLElement[]): void {
  const out = new Set<Node>(gone);
  for (const parent of new Set(gone.map((el) => el.parentNode as HTMLElement | null))) if (parent) parent.childNodes = parent.childNodes.filter((c) => !out.has(c));
}

/** The element after each of these, its neighbour. Asked one at a time, each question starts from the first child again. */
function neighbours(of: HTMLElement[]): Map<HTMLElement, HTMLElement> {
  const next = new Map<HTMLElement, HTMLElement>();
  for (const parent of new Set(of.map((el) => el.parentNode as HTMLElement | null))) {
    let before: HTMLElement | null = null;
    for (const c of parent?.childNodes ?? []) {
      if (c.nodeType !== NodeType.ELEMENT_NODE) continue;
      if (before) next.set(before, c as HTMLElement);
      before = c as HTMLElement;
    }
  }
  return next;
}

type Place = 'nav' | 'footer' | 'main';
/** Where on the page a link or a button sits. What was worked out for one link holds for all that share its box. */
function placer(): (el: HTMLElement) => Place {
  const known = new Map<HTMLElement, Place>();
  return (el) => {
    const way: HTMLElement[] = [];
    let place: Place = 'main';
    for (let n: HTMLElement | null = el; n; n = n.parentNode as HTMLElement | null) {
      const had = known.get(n);
      if (had) {
        place = had;
        break;
      }
      way.push(n);
      const tag = n.rawTagName?.toLowerCase();
      // Many sites wrap their big opening section in <header>. That part isn't navigation.
      if (tag === 'nav' || (tag === 'header' && !n.querySelector('h1'))) {
        place = 'nav';
        break;
      }
      if (tag === 'footer') {
        place = 'footer';
        break;
      }
    }
    for (const n of way) known.set(n, place);
    return place;
  };
}

/** Mostly links or buttons, like a row of download buttons. */
function mostlyButtons(el: HTMLElement): boolean {
  const all = textOf(el).length;
  if (!all) return true;
  const inButtons = tags(el, 'a', 'button').reduce((a, b) => a + textOf(b).length, 0);
  return inButtons / all > 0.6 || /^(a|button)$/i.test(el.rawTagName);
}

/** The first real sentence after the main heading, even when the heading sits in its own wrapper. */
function textAfter(h1: HTMLElement): string {
  let at: HTMLElement | null = h1;
  for (let up = 0; at && up < 3; up++) {
    let n = at.nextElementSibling;
    for (let i = 0; n && i < 5; i++, n = n.nextElementSibling) {
      if (/^(nav|form|ul|ol|img|svg|table)$/i.test(n.rawTagName)) continue;
      // A wrapper may hold a whole demo. Only its first paragraph is the "line under the heading".
      const para = /^p$/i.test(n.rawTagName) ? n : n.querySelector('p');
      const t = para ? textOf(para) : textOf(n);
      if (t.length >= 20 && (para || !mostlyButtons(n))) return (para ? t : (/^.{20,}?[.!?](?=\s|$)/.exec(t)?.[0] ?? t)).slice(0, 280);
    }
    at = at.parentNode as HTMLElement | null;
  }
  return '';
}

/** Turn one page's HTML into plain facts. No judgement here: the checks decide what is good or bad. */
export function parsePage(html: string, url: string, base: { status: number; ms: number; xRobots: string; contentType: string; finalUrl: string; depth: number; ownWords?: boolean }): PageFacts {
  const root = parse(calm(html), { comment: false, blockTextElements: { script: true, style: true, noscript: true, pre: true } });
  const final = new URL(base.finalUrl || url);
  const secure = final.protocol === 'https:';
  const metas = new Map<string, HTMLElement>();
  for (const m of tags(root, 'meta')) {
    // Some tools write both: <meta name="image" property="og:image">. Each name leads to it.
    for (const name of [m.getAttribute('property'), m.getAttribute('name')]) if (name && !metas.has(name.toLowerCase())) metas.set(name.toLowerCase(), m);
  }
  const meta = (key: string): string => clean(metas.get(key)?.getAttribute('content'));
  const f: PageFacts = {
    url,
    finalUrl: base.finalUrl || url,
    status: base.status,
    ms: base.ms,
    bytes: html.length,
    xRobots: base.xRobots,
    contentType: base.contentType,
    title: clean(root.querySelector('title')?.text),
    description: meta('description'),
    robots: `${meta('robots')} ${meta('googlebot')}`.trim().toLowerCase(),
    canonical: clean(root.querySelector('link[rel="canonical"]')?.getAttribute('href')),
    lang: clean(root.querySelector('html')?.getAttribute('lang')),
    viewport: Boolean(meta('viewport')),
    h1: [],
    headings: [],
    subhead: '',
    ogTitle: meta('og:title'),
    ogImage: meta('og:image'),
    ogSiteName: meta('og:site_name'),
    twitterCard: meta('twitter:card'),
    favicon: '',
    generator: meta('generator'),
    hreflangs: [],
    jsonLd: [],
    jsonLdErrors: 0,
    words: 0,
    text: '',
    links: [],
    images: 0,
    imagesNoAlt: 0,
    insecure: 0,
    openForms: openFormsIn(root),
    scripts: [],
    styles: [],
    heroCtas: [],
    allCtas: 0,
    questions: 0,
    answered: 0,
    stats: 0,
    quotes: 0,
    tables: 0,
    lists: 0,
    date: '',
    author: '',
    hasPrice: false,
    depth: base.depth,
  };

  for (const l of tags(root, 'link')) {
    const rel = (l.getAttribute('rel') || '').toLowerCase();
    const href = l.getAttribute('href') || '';
    if (rel.includes('icon')) f.favicon = f.favicon || href;
    if (rel === 'stylesheet' && href) f.styles.push(href);
    if (rel === 'alternate' && l.getAttribute('hreflang')) f.hreflangs.push({ lang: l.getAttribute('hreflang')!, href });
  }
  for (const s of tags(root, 'script')) {
    const type = (s.getAttribute('type') || '').toLowerCase();
    const src = s.getAttribute('src');
    if (src) {
      f.scripts.push(src);
      if (secure && src.startsWith('http://')) f.insecure++;
    }
    if (type === 'application/ld+json') {
      try {
        // Raw text: a script's content is never entity-decoded, and decoding breaks JSON that quotes things as &quot;.
        flattenLd(JSON.parse(s.rawText), f.jsonLd);
      } catch {
        f.jsonLdErrors++;
      }
    }
  }

  // Readable text only.
  const body = root.querySelector('body') ?? root;
  takeOut(tags(body, 'script', 'style', 'noscript', 'template', 'svg'));
  const headings: Heading[] = [];
  const heads = tags(body, 'h1', 'h2', 'h3', 'h4');
  const following = neighbours(heads);
  const placeOf = placer();
  for (const h of heads) {
    const level = Number(h.rawTagName.slice(1));
    const text = headingOf(h);
    if (!text) continue;
    headings.push({ level, text });
    if (level === 1) f.h1.push(text);
    if (/\?\s*$/.test(text) || /^(what|why|how|when|where|who|which|can|does|do|is|are|should)\b/i.test(text)) {
      f.questions++;
      const next = following.get(h);
      const after = next ? textOf(next) : '';
      if (next && /^(p|div|ul|ol|section)$/i.test(next.rawTagName) && after.length >= 30 && after.split(/\s+/).length <= 90) f.answered++;
    }
  }
  f.headings = headings.slice(0, 80);

  const firstH1 = body.querySelector('h1');
  if (firstH1) f.subhead = textAfter(firstH1);

  const apart = new Set<string>();
  const text = textOf(body, undefined, apart);
  if (apart.size) f.apart = [...apart];
  f.words = text ? text.split(/\s+/).length : 0;
  f.text = text.slice(0, 30_000);
  // What placeOf calls the menu or the footer is left out: those are the same on every page.
  if (base.ownWords) f.own = textOf(body, (part, tag) => tag === 'nav' || tag === 'footer' || (tag === 'header' && !part.querySelector('h1'))).slice(0, 30_000);
  f.hasPrice = PRICE.test(text);
  f.stats = (text.match(STAT) ?? []).length;
  f.quotes = tags(body, 'blockquote', 'q').length;
  f.tables = tags(body, 'table').length;
  f.lists = tags(body, 'ul', 'ol').length;

  const anchors = new Set<string>();
  for (const a of tags(body, 'a')) {
    const raw = a.getAttribute('href');
    if (raw === undefined) continue;
    if (/^#./.test(raw)) anchors.add(raw);
    if (/^(#|mailto:|tel:|javascript:)/i.test(raw)) {
      if (/^(mailto:|tel:)/i.test(raw)) f.links.push({ href: raw, text: textOf(a).slice(0, 80), internal: false, place: placeOf(a) });
      continue;
    }
    try {
      const u = new URL(raw, final);
      if (!/^https?:$/.test(u.protocol)) continue;
      if (u.hash && u.host === final.host && u.pathname === final.pathname) anchors.add(u.hash);
      u.hash = '';
      const internal = u.host.replace(/^www\./, '') === final.host.replace(/^www\./, '');
      f.links.push({ href: u.toString(), text: textOf(a).slice(0, 80), internal, place: placeOf(a) });
    } catch {
      /* not a link we can follow */
    }
  }

  if (anchors.size) f.anchors = [...anchors].slice(0, 40).map((x) => x.slice(0, 60));

  const imgs = tags(body, 'img');
  f.images = imgs.length;
  f.imagesNoAlt = imgs.filter((i) => !i.hasAttribute('alt')).length;
  if (secure) f.insecure += imgs.filter((i) => (i.getAttribute('src') || '').startsWith('http://')).length;

  // Buttons near the top: the first ones that appear in the main part of the page.
  const ctas = tags(body, 'a', 'button').filter((el) => (el.rawTagName.toLowerCase() === 'button' || el.getAttribute('href') !== undefined) && placeOf(el) !== 'footer');
  const named = ctas
    .map((el) => ({ text: textOf(el), place: placeOf(el), looks: /\b(btn|button|cta|primary)\b/i.test(el.getAttribute('class') || '') || el.rawTagName.toLowerCase() === 'button' }))
    .filter((c) => c.text && c.text.length <= 44);
  const buttons = named.filter((c) => c.looks || CTA_WORDS.test(c.text));
  f.allCtas = buttons.length;
  // The page's own buttons come first. A nav link only counts if it's clearly an action.
  const inMain = buttons.filter((b) => b.place === 'main' && !NAV_WORDS.test(b.text));
  const inNav = buttons.filter((b) => b.place === 'nav' && !NAV_WORDS.test(b.text));
  f.heroCtas = [...new Set([...inMain, ...inNav].slice(0, 4).map((b) => b.text))];

  // Dates and authors.
  const dates = [meta('article:modified_time'), meta('article:published_time'), ...tags(body, 'time').map((t) => t.getAttribute('datetime') || clean(t.text))];
  for (const item of f.jsonLd) for (const k of ['dateModified', 'datePublished']) if (typeof item.data[k] === 'string') dates.push(item.data[k] as string);
  const iso = dates.filter(Boolean).map((d) => ({ d, t: Date.parse(d) })).filter((x) => !Number.isNaN(x.t)).sort((a, b) => b.t - a.t);
  f.date = iso[0]?.d ?? '';
  f.author = meta('author') || (() => {
    for (const item of f.jsonLd) {
      const a = item.data.author as { name?: string } | string | undefined;
      if (typeof a === 'string') return a;
      if (a?.name) return a.name;
    }
    return '';
  })();
  return f;
}

export function isHtml(contentType: string, text: string): boolean {
  return /html/i.test(contentType) || /^\s*<(!doctype|html)/i.test(text);
}
