import { STUDY } from './pageone-counts';
import { A_FEW, kindOf, kindsOf, signOf, type PageKind, type PageOneCount, type Sign } from './pageone';
import { hostOf, isBrandSearch, wordsOf, type SerpResult } from './traffic';

/**
 * What should you build next?
 *
 * Some searches are not a question, they are a wish for a thing: "late fee calculator". Google gives those people pages
 * where the thing works, and an article about it has no place there. This goes through a site's own searches, keeps the
 * ones that wish for a thing, puts the ways of saying one wish together, and believes a wish only when page one shows
 * the thing: at least three tools (or templates) in the first ten. Plain rules on what was read, no AI, so the same
 * searches always give the same answer, and "nothing new" is an answer too.
 */

/** What to make: a tool that works on its page, or a template people take away. */
export type Make = 'tool' | 'template';
/** What people call it. */
export type ToolWord = 'calculator' | 'converter' | 'checker' | 'generator' | 'template';

/** The signs that wish for a thing. A planner is mostly paper or a person (studies/page-one), so it isn't one. */
const WISH: Partial<Record<Sign, ToolWord>> = { 'work-out': 'calculator', calculator: 'calculator', converter: 'converter', checker: 'checker', generator: 'generator', template: 'template' };
const makeOf = (word: ToolWord): Make => (word === 'template' ? 'template' : 'tool');

/** The words that say the wish itself, stemmed as wordsOf does. What is left is what the thing is about. */
const WISH_WORDS = new Set(
  wordsOf('calculator calc calculate calculation calculating estimator estimate work out figure compute convert converter converting checker check tester test validator analyzer analyser scanner detector finder lookup generator maker creator builder randomizer randomiser template printable worksheet form sample checklist spreadsheet'),
);
const FILLER = new Set(wordsOf('free online best top simple easy quick good app tool software website site web program new now download 2024 2025 2026 2027 2028 reddit use using get make'));
/** Words that name a program, and also a machine, a trade or a shop. */
const THING = 'generators?|makers?|builders?|converters?|detectors?|scanners?|testers?|analy[sz]ers?|checkers?|finders?';
/**
 * Somebody who is after a job, a login, a machine for rent or a song shares the word and not the wish. What a search ends
 * with is what they are after: a "rental yield calculator" is a wish, a "generator rental" isn't.
 */
const AFTER_ELSE = new RegExp(
  String.raw`\b(?:near me|for sale|second hand|cracked|apk|torrent|hack)\b|\b(?:jobs|careers?|login|log in|sign in|rentals?|hire|repairs?|manual|crack|movie|song|lyrics)$|\b(?:${THING}) (?:jobs?|salary|salaries)\b|\bused (?:\S+ )?(?:\S+ )?(?:${THING})\b`,
);
/** Made of metal, or of bricks: the thing itself is for sale. */
const MACHINE =
  /\b(?:diesel|petrol|gasoline|gas|propane|power|electric(?:al|ity)?|solar(?: panel)?|wind|portable|inverter|standby|backup|silent|honda|steam) generators?\b|\b(?:catalytic|torque|cash|buck|boost|frequency|phase|power|dc|ac) converters?\b|\b(?:ice|ice cream|coffee|espresso|bread|waffle|pasta|popcorn|soda|yogurt|rice|candle|tortilla|sandwich) makers?\b|\b(?:metal|gold|smoke|gas|leak|carbon monoxide|radar|stud|mine) detectors?\b|\b(?:battery|voltage|circuit|cable|soil|water|compression) testers?\b|\b(?:mri|ct|ultrasound|police|body|hand) scanners?\b|\b(?:homes?|house|boat|body|custom|bed) builders?\b/;
/** "How to work out at home" is about exercise, and "how to figure out who called me" is a question: nothing is worked out in either. */
const NOT_SUMS = /\bwork out(?:$| (?:at|every\w*|with\w*|in|on|for|after|before|during|more|less|daily|twice|again|alone|like|legs|arms|abs|back|chest|glutes|biceps|triceps|shoulders|when (?:you|pregnant|sick|fasting|tired|sore|on))\b)|\b(?:work|figure) out (?:what|who|which|where|why|whether|how (?!much|many|long|old|far|big))/;
/** Made of cells: that is a template, whatever it is called. */
const IN_CELLS = /\b(excel|google sheets?|spreadsheets?|notion)\b/;

export interface Wish {
  make: Make;
  word: ToolWord;
  sign: Sign;
  /** what it is about, without the wish itself: "late", "fee" */
  about: string[];
}

/** Does this search wish for a thing, and for which? null: it doesn't, or it says nothing about what. */
export function wishOf(search: string): Wish | null {
  const q = search.toLowerCase().replace(/\s+/g, ' ').trim();
  if (AFTER_ELSE.test(q) || MACHINE.test(q)) return null;
  const sign = signOf(q);
  if (sign === 'work-out' && NOT_SUMS.test(q)) return null;
  const said = sign === 'work-out' && /^how .{2,8} convert\b/.test(q) ? 'converter' : WISH[sign];
  if (!said) return null;
  const word: ToolWord = IN_CELLS.test(q) && !/\bto (excel|google sheets?)\b/.test(q) ? 'template' : said;
  const about = wordsOf(q).filter((w) => !WISH_WORDS.has(w) && !FILLER.has(w));
  return about.length ? { make: makeOf(word), word, sign, about } : null;
}

export interface ToolSearch {
  q: string;
  /** times Google showed the site for it in four weeks; null when Google isn't connected or it never did */
  shown: number | null;
  /** where the site stands for it, when it was shown */
  place: number | null;
  /** the page of the site Google showed */
  page: string | null;
  /** searches a month, from Google Ads, when it was bought or sent */
  volume?: number | null;
  /** 0 to 100, from the same source */
  difficulty?: number | null;
  /** rivals that are found for it on Google */
  rivals?: Array<{ host: string; name: string; place: number }>;
}

/** The first ten for a search, on the day somebody looked. */
export interface PageOneLook {
  q: string;
  at: number;
  results: SerpResult[];
}

/** Google's first ten for a wish, as somebody saw them: what each is, whose, and how many are the thing. */
export interface PageOneSeen {
  q: string;
  at: number;
  n: number;
  of: number;
  kinds: PageKind[];
  first: Array<{ url: string; host: string; title: string; kind: PageKind; you?: true }>;
}

export interface ToolIdea {
  /** the same wish keeps its id: "calculator:fee late" */
  id: string;
  make: Make;
  word: ToolWord;
  /** "late fee calculator" */
  name: string;
  /** the ways people say it, the most people first */
  searches: ToolSearch[];
  /** times Google showed the site for all of them, in four weeks */
  shown: number;
  /** the most-typed one's searches a month: Google Ads counts close ways of saying it together, so they aren't added up */
  volume: number | null;
  difficulty: number | null;
  seen: PageOneSeen | null;
  /** nobody has looked yet: how often searches with these words show it, and on how many searches that was counted */
  usual: { n: number; of: number };
  /** a page of the site that already stands for it within thirty places: the tool goes on that page */
  page: string | null;
  place: number | null;
  /** the best placed rival that is found for one of them */
  rival: { host: string; name: string; place: number; q: string } | null;
  /** how many of these tools on page one stand on a smaller website than this one (withSizes); null: not known */
  smaller: number | null;
}

export interface ToolPlan {
  /** searches gone through, and how many of them wish for a thing */
  read: number;
  wishes: number;
  /** worth making, the best first */
  ideas: ToolIdea[];
  /** things the site already has, by the idea they answer */
  have: Array<{ id: string; page: string; q: string; word: ToolWord; seen: PageOneSeen | null }>;
  /** looked at, and page one shows something else */
  no: Array<PageOneSeen & { word: ToolWord; why: 'other' | 'one site' }>;
}

/** A page one older than this is looked at again before anything is built on it. */
export const LOOK_GOOD_FOR = 60 * 86_400_000;
/** The tool goes on a page that already stands this high for the search. */
const NEAR = 30;
/** Fewer people than this don't earn an afternoon's work. */
const SHOWN_LEAST = 30;
const TYPED_LEAST = 50;
/** What only a rival is found for has to be in reach: at most this hard, a judgement. */
const IN_REACH = 40;
/** And about this much of it has to be the site's own subject (ownSubject). */
const OURS = 0.4;

const covers = (a: string[], b: string[]) => b.every((w) => a.includes(w));
/** One wish, said two ways: one says no more than one word the other doesn't, or they share most of their words. */
function sameWish(a: string[], b: string[]): boolean {
  if (covers(a, b) || covers(b, a)) return Math.abs(a.length - b.length) <= 1;
  const shared = a.filter((w) => b.includes(w)).length;
  return shared / new Set([...a, ...b]).size >= 0.6;
}

/**
 * How much of a wish is the site's own subject, 0 to 1. A rival with a hundred tools is found for "business name
 * generator" too, and that is no idea for a shop that makes invoices. A word the site uses in many of its titles counts
 * whole, one it used once counts a little. `lines`: how many of its titles and searches there are.
 */
export function ownSubject(about: string[], used: Map<string, number>, lines: number): number {
  const often = Math.min(4, Math.max(1, lines / 5));
  return about.length ? about.reduce((a, w) => a + Math.min(1, (used.get(w) ?? 0) / often), 0) / about.length : 0;
}

const idOf = (w: Wish): string => `${w.word}:${[...w.about].sort().join(' ')}`;
const people = (s: ToolSearch) => Math.max(s.shown ?? 0, (s.volume ?? 0) * 0.9);

/** "how to calculate late fees" → "late fees calculator"; "free late fee calculator online" → "late fee calculator" */
export function nameOf(search: string, word: ToolWord): string {
  const q = search.toLowerCase().replace(/\s+/g, ' ').trim();
  const bare = q
    .replace(/^how (?:to|do (?:i|you|we)|can i) (?:calculate|work out|figure out|estimate|compute|convert)\s+(?:the |my |your |a |an )?/, '')
    .replace(/\b(?:free|online|best|simple|easy|app|tool|website|202\d)\b/g, ' ')
    .replace(/\s+/g, ' ')
    .trim();
  const own = word === 'calculator' ? /\b(?:calculators?|calc|estimator)\b/ : word === 'converter' ? /\bconverters?\b/ : word === 'template' ? /\b(?:templates?|printables?|worksheets?|forms?|samples?|checklists?|spreadsheets?)\b/ : word === 'generator' ? /\b(?:generators?|makers?|creators?|builders?|randomi[sz]er)\b/ : /\b(?:checkers?|tester|test|validator|analy[sz]er|scanner|detector|finder|lookup)\b/;
  return own.test(bare) ? bare : `${bare.replace(/\b(?:calculate|calculation|estimate|convert|check)\b/g, ' ').replace(/\s+/g, ' ').trim()} ${word}`;
}

/** How often page one shows at least three of them when a search has these words. `live`: what our own looks have counted since. */
export function usualFor(sign: Sign, make: Make, live?: Partial<Record<Sign, PageOneCount>>): { n: number; of: number } {
  const c = live?.[sign] && live[sign]!.searches >= ENOUGH_LIVE ? live[sign]! : STUDY.by[sign];
  return { n: make === 'tool' ? c.tools3 : c.templates3, of: c.searches };
}
/** Our own looks replace the study's count for a sign once there are this many. */
export const ENOUGH_LIVE = 60;

export function planTools(i: {
  searches: ToolSearch[];
  looks: PageOneLook[];
  /** the site's own pages, with their titles */
  own: Array<{ page: string; title: string }>;
  /** more lines that say what the site is about: what it makes, who it is for */
  about?: string[];
  /** its names and its rivals': a search for somebody's name wishes for them */
  names: string[];
  /** its own address, so its own results are known on page one */
  domain: string;
  now: number;
  live?: Partial<Record<Sign, PageOneCount>>;
}): ToolPlan {
  // A name that is only "Calculator" is what everybody types, not somebody's name.
  const names = i.names.filter((n) => wordsOf(n).some((w) => !WISH_WORDS.has(w) && !FILLER.has(w)));
  const best = new Map<string, ToolSearch>();
  /** the ones that are the site's own: Google showed it for them, or its owner wrote them down */
  const mine = new Set<string>();
  for (const s of i.searches) {
    const q = s.q.toLowerCase().replace(/\s+/g, ' ').trim();
    if (!q || isBrandSearch(q, names)) continue;
    if (s.shown || !s.rivals?.length) mine.add(q);
    const had = best.get(q);
    // The same search from two places: what Google showed wins, and the bought numbers are kept beside it.
    best.set(q, had ? { ...had, shown: Math.max(had.shown ?? 0, s.shown ?? 0) || null, place: had.place ?? s.place, page: had.page ?? s.page, volume: had.volume ?? s.volume ?? null, difficulty: had.difficulty ?? s.difficulty ?? null, rivals: [...(had.rivals ?? []), ...(s.rivals ?? [])] } : { ...s, q });
  }
  const looks = new Map<string, PageOneLook>();
  for (const l of i.looks) {
    const q = l.q.toLowerCase().replace(/\s+/g, ' ').trim();
    if (i.now - l.at <= LOOK_GOOD_FOR && l.results.length >= 5 && l.at > (looks.get(q)?.at ?? 0)) looks.set(q, l);
  }

  const wordsIn = (p: { page: string; title: string }) => wordsOf(`${p.title} ${p.page.replace(/[-_/]/g, ' ')}`);
  const lines = [...i.own.map(wordsIn), ...(i.about ?? []).map(wordsOf), ...[...mine].map(wordsOf)];
  const used = new Map<string, number>();
  for (const w of lines.flat()) used.set(w, (used.get(w) ?? 0) + 1);

  const groups: Array<{ wish: Wish; searches: ToolSearch[] }> = [];
  let wishes = 0;
  for (const s of [...best.values()].sort((a, b) => people(b) - people(a) || a.q.length - b.q.length || a.q.localeCompare(b.q))) {
    const wish = wishOf(s.q);
    if (!wish) continue;
    // Only a rival is found for it: it has to be about what this site is about, and not too hard for it.
    if (!mine.has(s.q) && ((s.difficulty ?? 100) > IN_REACH || ownSubject(wish.about, used, lines.length) < OURS)) continue;
    wishes++;
    const g = groups.find((x) => x.wish.word === wish.word && sameWish(x.wish.about, wish.about));
    if (g) g.searches.push(s);
    else groups.push({ wish, searches: [s] });
  }

  const own = i.own.map((p) => ({ ...p, words: wordsIn(p), kind: kindOf({ url: `https://${i.domain}${p.page}`, title: p.title }) }));
  const seenFor = (searches: ToolSearch[], make: Make): PageOneSeen | null => {
    const look = searches.map((s) => looks.get(s.q)).find((l) => l !== undefined);
    if (!look) return null;
    const kinds = kindsOf(look.results);
    const first = look.results.slice(0, kinds.length).map((r, k) => {
      const host = hostOf(r.url);
      return { url: r.url, host, title: r.title, kind: kinds[k]!, ...(host === i.domain || host.endsWith(`.${i.domain}`) ? { you: true as const } : {}) };
    });
    return { q: look.q, at: look.at, n: kinds.filter((k) => k === make).length, of: kinds.length, kinds, first };
  };
  const plan: ToolPlan = { read: best.size, wishes, ideas: [], have: [], no: [] };
  for (const { wish, searches } of groups) {
    const top = searches[0]!;
    const has = own.find((p) => (p.kind === 'tool' || p.kind === 'template') && (p.kind === 'tool') === (wish.make === 'tool') && covers(p.words, wish.about));
    const seen = seenFor(searches, wish.make);
    if (has) {
      plan.have.push({ id: idOf(wish), page: has.page, q: top.q, word: wish.word, seen });
      continue;
    }
    if (seen) {
      // One website on four of ten: people look for that website, not for a thing like it.
      const most = Math.max(...seen.first.map((r) => seen.first.filter((x) => x.host === r.host).length));
      if (seen.n < A_FEW || most >= 4) {
        plan.no.push({ ...seen, word: wish.word, why: seen.n < A_FEW ? 'other' : 'one site' });
        continue;
      }
    }
    const shown = searches.reduce((a, s) => a + (s.shown ?? 0), 0);
    const typed = searches.map((s) => s.volume ?? null).filter((v): v is number => v !== null);
    const volume = typed.length ? Math.max(...typed) : null;
    if (shown < SHOWN_LEAST && (volume === null || volume < TYPED_LEAST)) continue;
    const near = searches.filter((s) => s.page && s.page !== '/' && s.place !== null && s.place <= NEAR).sort((a, b) => (b.shown ?? 0) - (a.shown ?? 0) || a.place! - b.place!)[0];
    const placed = searches.filter((s) => s.place !== null).sort((a, b) => (b.shown ?? 0) - (a.shown ?? 0))[0];
    const plain = searches.find((s) => signOf(s.q) !== 'work-out') ?? top;
    const rival = searches.flatMap((s) => (s.rivals ?? []).map((r) => ({ ...r, q: s.q }))).sort((a, b) => a.place - b.place || a.host.localeCompare(b.host))[0];
    plan.ideas.push({
      id: idOf(wish),
      make: wish.make,
      word: wish.word,
      name: nameOf(plain.q, wish.word),
      searches,
      shown,
      volume,
      difficulty: searches.find((s) => s.difficulty !== null && s.difficulty !== undefined)?.difficulty ?? null,
      seen,
      usual: usualFor(wish.sign, wish.make, i.live),
      page: near?.page ?? null,
      place: placed?.place ?? null,
      rival: rival ?? null,
      smaller: null,
    });
  }
  plan.ideas.sort((a, b) => worthOf(b) - worthOf(a) || a.id.localeCompare(b.id));
  return plan;
}

/** How big websites are: this one's place among all of them, and any other's by its host. null: not known. */
export interface Sizes {
  you: number | null;
  placeOf: (host: string) => number | null;
}

/** Of the results that are the thing, how many stand on a smaller website than this one: further down among all of them. */
export function smallerOnes(seen: PageOneSeen, make: Make, sizes: Sizes): number | null {
  if (sizes.you === null) return null;
  return seen.first.filter((r) => r.kind === make && !r.you && (sizes.placeOf(r.host) ?? 0) > sizes.you!).length;
}

/** The plan once the websites on its page ones have been looked up: a page one that lets small websites in comes first. */
export function withSizes(plan: ToolPlan, sizes: Sizes): ToolPlan {
  const ideas = plan.ideas.map((i) => (i.seen ? { ...i, smaller: smallerOnes(i.seen, i.make, sizes) } : i));
  return { ...plan, ideas: ideas.sort((a, b) => worthOf(b) - worthOf(a) || a.id.localeCompare(b.id)) };
}

/** Usual enough to say so before anybody has looked: more often than not. */
export const likely = (idea: Pick<ToolIdea, 'seen' | 'usual'>): boolean => idea.seen !== null || idea.usual.n > idea.usual.of / 2;

/**
 * About how many people it could bring in four weeks: only to put ideas in order and to weigh them against other jobs,
 * never shown. One in thirty of the people who type it, for a place in the lower half of page one, times how likely that
 * is: a judgement, by how hard the search is, whether the site already stands near, and whether websites smaller than it
 * stand there too.
 */
export function worthOf(idea: Pick<ToolIdea, 'shown' | 'volume' | 'difficulty' | 'place' | 'seen' | 'usual' | 'smaller'>): number {
  const near = idea.place !== null && idea.place <= NEAR;
  const hard = idea.difficulty === null ? 0.05 : idea.difficulty < 15 ? 0.12 : idea.difficulty < 30 ? 0.07 : idea.difficulty < 50 ? 0.03 : 0.01;
  const room = idea.smaller === null ? 1 : idea.smaller > 1 ? 1.6 : idea.smaller ? 1.2 : 0.6;
  return (Math.max(idea.shown, (idea.volume ?? 0) * 0.9) / 30) * hard * (near ? 2 : 1) * room * (idea.seen ? 1 : likely(idea) ? 0.7 : 0.2);
}
