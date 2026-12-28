import { COMPANY, KIND, PRAISE } from './category';
import type { Suggester } from './suggest';
import { compactName, count, phrases, STOP, words } from './text';
import type { Engine, Keyword, KeywordReport, PageFacts, SiteContext } from './types';

const QUESTION = /^(how|what|why|when|where|who|which|can|does|do|is|are|should)\b/;

/** Words about the platform, not the product. Useful in a keyword, never as the category itself. */
const PLATFORM = new Set(['mac', 'macos', 'windows', 'linux', 'ios', 'android', 'iphone', 'ipad', 'web', 'online', 'free', 'app', 'apps', 'software', 'tool', 'tools', 'platform', 'best', 'top', 'new', 'home', 'welcome', 'page', 'site', 'website']);

const stem = (w: string) => w.toLowerCase().replace(/(ing|es|s|e)$/, '');

function hasBrand(phrase: string, brandC: string): boolean {
  return compactName(phrase).includes(brandC);
}

/** The phrases this site leans on most. Title and headings count for far more than the body. */
export function topPhrases(home: PageFacts, pages: PageFacts[], brandC: string): Array<{ text: string; score: number }> {
  const scores = new Map<string, number>();
  const add = (text: string, weight: number) => {
    for (const p of phrases(text, 3)) {
      if (hasBrand(p, brandC)) continue;
      const n = p.split(' ').length;
      scores.set(p, (scores.get(p) ?? 0) + weight * (n === 1 ? 0.7 : n === 2 ? 1.5 : 1.15));
    }
  };
  add(home.title, 6);
  add(home.h1.join('. '), 5);
  add(home.description, 4);
  add(home.subhead, 3);
  add(home.headings.filter((h) => h.level === 2).map((h) => h.text).join('. '), 1.5);
  add(home.text.slice(0, 5000), 0.15);
  for (const p of pages) {
    if (p === home) continue;
    add(p.title, 1);
    add(p.h1.join('. '), 1);
  }
  return [...scores.entries()].map(([text, score]) => ({ text, score })).sort((a, b) => b.score - a.score);
}

/** "Analytics for small shops": what comes after "for" is who it serves. A small shop isn't looking for "small shops". */
const withoutWhom = (text: string): string => text.replace(/\bfor\s+[^.,;:!?()|/–—\n·•]+/gi, '. ');

/** Every phrase the seed list may use has to be from a place where you describe yourself. */
function describedIn(home: PageFacts): Set<string> {
  return new Set(phrases(withoutWhom(`${home.title}. ${home.description}`), 3));
}

/** A site talking about itself: its buttons, its offer, its parts. "Live demo" is on the menu, and nobody looks for one. */
const SITE_TALK =
  /^(live|demos?|whole|products?|trials?|tours?|waitlists?|sign|accounts?|support|contact|teams?|company|companies|customers?|users?|story|stories|features?|pages?|pricing|plans?|prices?|docs?|blogs?|months?|years?|weeks?|minutes?|credit|cards?|required|early|access|coming|soon|questions?|answers?|numbers?|own|full|steps?|videos?|watch|read|click|buttons?|screens?|case|cases|study|studies|love|loved|trusted|start|started|learn|made|built|works?)$/;

/** Fine in a sentence, useless as a search on its own. */
const VAGUE = /^(thing|things|stuff|everything|anything|something|way|ways|time|times|people|world|work|better|easy|simple|fast|great|good|best|multiple|many|more|new|real|right|next|first|one|two|three|ten|day|days|today|now)$/;

export function pickSeeds(ctx: SiteContext, category: string, also: string[], top: Array<{ text: string; score: number }>, described: Set<string>, headline: Set<string> = new Set()): string[] {
  // "Small agencies" and "pay faster" describe who it's for and what you get, not what anyone types to find it.
  // A phrase from your description has to share a word with what you are, unless it's in your title or main heading.
  const subject = new Set(words(category).filter((w) => !KIND.test(w)).map(stem));
  // "send gst-ready" is half a sentence, not a search.
  const ACTION = /^(send|get|make|create|build|start|try|grow|turn|save|find|track|manage|run|ship|launch|stop|keep|meet|join|see|do|go|let|take|give|bring|help|use|write|sell|buy|book|learn|discover|automate|connect|share|organize|organise|copy|paste|never|always|finally)\b/;
  const aboutYou = (text: string) => !ACTION.test(text) && (headline.has(text) || text.split(/[\s-]+/).some((w) => subject.has(stem(w))));
  const seeds: string[] = [];
  const add = (s?: string) => {
    if (!s) return;
    const k = s.toLowerCase().trim();
    if (k && !seeds.includes(k)) seeds.push(k);
  };
  for (const k of ctx.keywords ?? []) add(k);
  add(category);
  for (const u of ctx.unique ?? []) if (u.split(' ').length <= 5) add(u);
  // Without knowing what the site is, any phrase from it is a shot in the dark: "paying customers" is not what an analytics tool is found by.
  if (!category) return seeds;
  // What else it says it is: a second product, or "Google Analytics alternative".
  for (const a of also.slice(0, 2)) add(a);
  const covered = new Set(words(seeds.join(' ')));
  for (const t of top) {
    if (seeds.length >= 5) break;
    const w = t.text.split(' ');
    // Two or three real words, from where you describe yourself. One word alone drags in the whole world.
    if (w.length < 2 || !described.has(t.text) || w.some((x) => PLATFORM.has(x) || STOP.has(x) || /\d/.test(x) || x.length < 3 || VAGUE.test(x))) continue;
    if (subject.size && !aboutYou(t.text)) continue;
    if (w.every((x) => SITE_TALK.test(x))) continue;
    // "Privacy-friendly Google", "highest-rated scheduling", "you'll migrate": somebody else's name, praise, half a sentence.
    if (w.some((x) => COMPANY.test(x) || PRAISE.test(x) || /['’]|^(last|next|same|other)$/.test(x))) continue;
    // A new idea, not another way of saying a seed we already have.
    if (w.filter((x) => covered.has(x)).length >= Math.ceil(w.length * 0.6)) continue;
    add(t.text);
    for (const x of w) covered.add(x);
  }
  return seeds;
}

export function intentOf(q: string, brandC: string): Keyword['intent'] {
  if (hasBrand(q, brandC)) return 'brand';
  if (/\b(vs|versus|alternatives?|compare|comparison|similar|competitors?|instead of)\b/.test(q)) return 'compare';
  if (QUESTION.test(q) || /\b(guide|tutorial|example|examples|meaning|definition)\b/.test(q)) return 'learn';
  if (/\b(best|top|price|pricing|cost|buy|free|cheap|download|install|trial|review|reviews|software|app|tool|tools)\b/.test(q)) return 'buy';
  return 'other';
}

function slugify(s: string): string {
  return s.toLowerCase().replace(/[^a-z0-9]+/g, '-').replace(/^-+|-+$/g, '').slice(0, 60);
}

function suggestPath(q: string, intent: Keyword['intent'], category: string): string {
  const vs = /\b(?:vs|versus)\s+([\w.-]+)/.exec(q)?.[1] ?? /^([\w.-]+)\s+(?:vs|versus)\b/.exec(q)?.[1];
  if (vs) return `/vs/${slugify(vs)}`;
  const alt = /^([\w.-]+)\s+alternatives?\b/.exec(q)?.[1];
  if (alt && !category.includes(alt)) return `/alternatives/${slugify(alt)}`;
  if (intent === 'learn') return `/guides/${slugify(q.replace(/^(how to use|how to|what is an?|what are|what is|why)\s+/, ''))}`;
  if (/\bfor\s+([\w-]+(?:\s[\w-]+)?)$/.test(q)) return `/for/${slugify(/\bfor\s+([\w-]+(?:\s[\w-]+)?)$/.exec(q)![1]!)}`;
  return `/${slugify(q.replace(/^(best|top|free|good)\s+/, ''))}`;
}

/** Homework, jobs and pictures: people who type these aren't looking for a product. */
const NOT_A_BUYER = /\b(meaning|definition|define|pdf|ppt|wikipedia|salary|jobs?|course|essay|synonyms?|quotes?|images?|logo|icon|png|clipart|in (?:hindi|urdu|tamil|spanish|french))\b/;

/**
 * The page where these words already do their job: in a title or a heading, not lost in the body. `addresses` are the
 * pages of the sitemap we didn't open: "/clipboard-manager-and-text-expander" is a page for those very words.
 */
function coveringPage(q: string, pages: PageFacts[], addresses: string[] = []): string {
  // "Best clipboard manager" can land on your product page. "Best" alone doesn't need its own page.
  const need = words(q).filter((w) => !STOP.has(w) && !/^(best|top|good|great|free|online|cheap)$/.test(w));
  if (!need.length) return '';
  const one = (w: string) => w.replace(/s$/, '');
  const named = addresses.find((path) => {
    const slug = new Set((path.split('/').filter(Boolean).at(-1) ?? '').replace(/\.html?$/, '').split('-').map(one));
    return need.every((w) => slug.has(one(w)));
  });
  if (named) return named;
  const asks = QUESTION.test(q);
  let best = '';
  let bestScore = 0;
  for (const p of pages) {
    const strong = new Set(words([p.title, ...p.h1, ...p.headings.filter((h) => h.level <= 2).map((h) => h.text), p.description].join(' ')));
    const body = new Set(words(p.text.slice(0, 15_000)));
    let score = 0;
    for (const w of need) {
      if (strong.has(w) || strong.has(`${w}s`) || (w.endsWith('s') && strong.has(w.slice(0, -1)))) score += 1;
      else if (body.has(w)) score += 0.34;
    }
    score /= need.length;
    // A question is only answered if the page has a heading that takes it on.
    if (asks && !p.headings.some((h) => need.filter((w) => words(h.text).includes(w)).length >= Math.ceil(need.length * 0.7))) score = 0;
    if (score > bestScore) {
      bestScore = score;
      best = new URL(p.finalUrl || p.url).pathname;
    }
  }
  return bestScore >= 0.8 ? best : '';
}

export interface KeywordOptions {
  context: SiteContext;
  home: PageFacts | null;
  pages: PageFacts[];
  brand: string;
  category: string;
  suggest: Suggester | null;
  /** other things the site says it is, the likeliest first */
  also?: string[];
  /** every address in the sitemap: we read thirty pages, and the page for a search may be the thirty-first */
  addresses?: string[];
}

/** Real phrases people type, from search boxes. No search volumes: those need a paid data source, and we won't make them up. */
export async function keywordReport(o: KeywordOptions): Promise<KeywordReport> {
  const brandC = compactName(o.brand);
  const top = o.home ? topPhrases(o.home, o.pages, brandC) : [];
  const seeds = pickSeeds(o.context, o.category, o.also ?? [], top, o.home ? describedIn(o.home) : new Set(), o.home ? new Set(phrases(withoutWhom(`${o.home.title}. ${o.home.h1.join('. ')}`), 3)) : new Set());
  if (!o.suggest || !seeds.length) return { seeds, keywords: [], questions: [], gaps: [], source: '' };

  // Words you use to describe yourself count in full. Words that merely appear somewhere count half.
  const topics = new Set(words(o.pages.flatMap((p) => [p.title, p.description, ...p.h1, ...p.headings.filter((h) => h.level <= 3).map((h) => h.text), ...p.links.filter((l) => l.internal && l.place !== 'main').map((l) => l.text)]).join(' ')));
  for (const w of words([o.context.oneLine, o.context.category, o.context.audience, ...(o.context.unique ?? []), ...(o.context.keywords ?? [])].filter(Boolean).join(' '))) topics.add(w);
  const body = new Set(words(o.pages.map((p) => p.text.slice(0, 20_000)).join(' ')));
  const said = o.pages.map((p) => p.text.slice(0, 20_000).toLowerCase()).join('\n');
  const has = (set: Set<string>, x: string) => set.has(x) || set.has(`${x}s`) || (x.endsWith('s') && set.has(x.slice(0, -1)));
  const unique = new Set(words((o.context.unique ?? []).join(' ')).filter((w) => !STOP.has(w)));
  // "SEO, AI search and analytics tool": it is all three, so a search for any of them is a search for this.
  const anchors = [o.category, ...(o.also ?? []).slice(0, 2), ...(o.context.keywords ?? []), ...(o.context.unique ?? [])].filter(Boolean).map((a) => a.toLowerCase());
  const anchored = (q: string) => anchors.some((a) => {
    const pattern = words(a).map((w) => w.replace(/[.*+?^${}()|[\]\\]/g, '\\$&') + 's?').join('\\s+');
    return pattern.length > 0 && new RegExp(`\\b${pattern}\\b`).test(q);
  });
  const found = new Map<string, { best: number; engines: Set<Engine>; hits: number }>();
  const note = (q: string, e: Engine, position: number) => {
    const k = q.trim().toLowerCase();
    if (k.length < 4 || k.length > 80) return;
    const had = found.get(k) ?? { best: 99, engines: new Set<Engine>(), hits: 0 };
    had.best = Math.min(had.best, position);
    had.engines.add(e);
    had.hits++;
    found.set(k, had);
  };

  for (const [i, seed] of seeds.entries()) {
    const main = i < 3;
    const engines: Engine[] = main ? ['google', 'bing', 'duckduckgo'] : ['google'];
    const answers = await Promise.all(engines.map((e) => o.suggest!(seed, e)));
    for (const [n, e] of engines.entries()) for (const [pos, s] of (answers[n] ?? []).entries()) note(s, e, pos);
    // The ways people narrow a search down, each one a different kind of intent.
    const shapes = main ? [`best ${seed}`, `free ${seed}`, `${seed} for`, `${seed} vs`, `how to use ${seed}`, `what is a ${seed}`, `${seed} alternative`] : [`best ${seed}`, `${seed} for`];
    for (const shape of shapes) {
      for (const [pos, s] of ((await o.suggest(shape, 'google')) ?? []).entries()) note(s, 'google', pos + 1);
    }
  }

  const addresses = [...new Set((o.addresses ?? []).flatMap((u) => (URL.canParse(u) ? [new URL(u).pathname] : [])))];
  const keywords: Keyword[] = [];
  const questions: string[] = [];
  for (const [text, hit] of found) {
    if (seeds.includes(text) && hit.hits === 0) continue;
    const w = words(text).filter((x) => !STOP.has(x));
    if (!w.length) continue;
    const fit = w.reduce((a, x) => a + (has(topics, x) ? 1 : has(body, x) ? 0.5 : 0), 0) / w.length;
    const isAnchored = anchored(text);
    const page = coveringPage(text, o.pages, addresses);
    // Either it names what you do, or nearly every word in it is one you already use about yourself.
    if (!isAnchored && fit < 0.85) continue;
    const intent = intentOf(text, brandC);
    // "Analytics tools for sports betting" names what you do, for people you never speak of. Whoever they are has to be
    // on your pages. A name after "vs" may be new to you: that is a rival.
    const whom = /\bfor\s+(.+)$/.exec(text)?.[1];
    if (NOT_A_BUYER.test(text) && !w.filter((x) => NOT_A_BUYER.test(x)).every((x) => has(topics, x))) continue;
    // "… in schedule 1" is a game, "… in android" a phone they don't serve: where or what it is for has to be theirs.
    const where = /\b(?:in|on|with|from|to)\s+(?!use\b)([\p{L}\p{N}][^,]*)$/u.exec(text)?.[1];
    if (where && !words(where).filter((x) => !STOP.has(x)).every((x) => has(topics, x)) && !(where.includes(' ') && said.includes(where))) continue;
    // "Photo editor vs video editor" compares two kinds of thing, "… vs 2026" two years. Neither is a rival.
    const against = /\b(?:vs\.?|versus)\s+(.+)$/.exec(text)?.[1];
    if (against && (/^\d+$/.test(against) || (words(against).length > 1 && words(against).some((x) => KIND.test(x) || words(o.category).includes(x))))) continue;
    if (intent !== 'compare' && whom && !words(whom).filter((x) => !STOP.has(x)).every((x) => has(topics, x)) && !said.includes(whom)) continue;
    // A page of theirs is about these very words: then they do serve it, whatever the thirty pages we read say.
    if (intent !== 'compare' && fit < 0.6 && !page) continue;
    const demand = Math.round(Math.min(100, (10 - Math.min(hit.best, 9)) * 7 + hit.engines.size * 10 + Math.min(hit.hits, 3) * 3));
    const isSpecial = w.some((x) => unique.has(x)) || (isAnchored && fit >= 0.75);
    keywords.push({
      text,
      demand,
      fit: Number(fit.toFixed(2)),
      intent,
      engines: [...hit.engines],
      page,
      suggestPage: page ? '' : suggestPath(text, intent, o.category),
      reach: isSpecial ? 'specialty' : 'wide',
    });
    if (QUESTION.test(text) && !page) questions.push(text);
  }
  keywords.sort((a, b) => b.fit * 40 + b.demand - (a.fit * 40 + a.demand));
  const kept = keywords.slice(0, 80);
  const gaps = kept.filter((k) => !k.page && k.intent !== 'brand' && k.fit >= 0.6).slice(0, 15).map((k) => k.text);
  return { seeds, keywords: kept, questions: questions.slice(0, 12), gaps, source: 'Google, Bing and DuckDuckGo search-box suggestions' };
}

/** What a site leads with: titles and headings. This is what people actually read and compare. */
export function headlineWords(pages: PageFacts[]): Map<string, number> {
  return count(pages.flatMap((p) => phrases([p.title, ...p.h1, ...p.headings.map((h) => h.text), p.description, p.subhead].join('. '), 2)));
}

/** Every phrase on a site, so we can be sure something is really missing from it. */
export function allWords(pages: PageFacts[]): Set<string> {
  return new Set(pages.flatMap((p) => phrases([p.title, ...p.h1, ...p.headings.map((h) => h.text), p.description, p.text.slice(0, 15_000)].join('. '), 2)));
}
