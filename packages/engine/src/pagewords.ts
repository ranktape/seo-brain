import { KEEP_RULES, OUTSIDE_WORDS, SOURCED } from './rules';
import type { IndexState } from './traffic';

/**
 * The words of the page-by-page plan: what a page's verdict looks like, the names of the stages, and the request
 * handed to the owner's AI. Nothing else of the engine is behind this file, so the dashboard, the command line and the
 * server all build the very same request from the same verdict.
 */

/** Where a page stands, from "nobody can find it" to "it brings people". */
export type PageStage = 'working' | 'leaving' | 'unclicked' | 'close' | 'rare' | 'far' | 'unshown' | 'unlisted' | 'hidden' | 'unknown';

/** What our own script saw begin on a page in 28 days. */
export interface PageSignals {
  page: string;
  /** visits that began here, from a search engine */
  fromSearch: number;
  /** of those: one page, under ten seconds, nothing done */
  leftFast: number;
  sales: number;
  /** visits that began here, from an AI answer */
  fromAi: number;
}

/** Reads of a page by AI companies in 30 days. */
export interface PageReads {
  page: string;
  reads: number;
  readers: string[];
}

export interface PagePlan {
  page: string;
  title: string;
  stage: PageStage;
  /** the measured reason, in a sentence or two */
  why: string;
  /** the next move */
  next: string;
  /** who can make it: the owner's AI in the code, the owner (a decision), both, or nobody (nothing to do) */
  who: 'ai' | 'you' | 'both' | 'none';
  /** the command that gives the facts for that move, without the program's name in front */
  tool: string | null;
  /** the search it is closest to owning. Never the site's own name. */
  search: { query: string; position: number; impressions: number; clicks: number; titleSaysIt: boolean | null } | null;
  /** how many different searches it is shown for, of those we were given */
  searches: number;
  google: IndexState | null;
  position: number | null;
  impressions: number;
  clicks: number;
  fromSearch: number;
  leftFast: number;
  sales: number;
  fromAi: number;
  /** null = we can't see reads of this page */
  aiReads: number | null;
  aiReaders: string[];
  /** pages of the site that link to it from their text. null = the pages haven't been read yet */
  linksIn: number | null;
  /** pages whose menu or footer leads to it. null = menus were not kept when the pages were read */
  menuIn: number | null;
  /** when no page links to it from its text: the pages that fit best to link from. Empty otherwise, or when none fits */
  linkFrom: string[];
  /** a search visitor arrived on it, or Google reports a click: true whatever is still to fix */
  brings: boolean;
  /** it asks not to be listed while people still find it: on its way out of search */
  droppingOut: boolean;
  /** another page of the site shown for the same search */
  rival: string | null;
  words: number | null;
  /** how much there is to win here: the order to work in */
  score: number;
}

export interface PagesPlan {
  total: number;
  /** pages a search visitor arrived on in 28 days, or that Google reports a click for (whatever is still to fix on them) */
  bringing: number;
  /** each stage with how many pages stand there, in the order an owner reads them */
  stages: Array<{ id: PageStage; label: string; note: string; count: number }>;
  /** every page, most to win first */
  pages: PagePlan[];
  /** pages we opened that no other page links to from its text, with the pages that fit best to link from */
  unlinked: Array<{ page: string; from: string[]; menu: number | null }>;
  headline: string;
  /** what could not be seen, each said once */
  blind: string[];
}

export const PAGE_STAGES: Array<{ id: PageStage; label: string; note: string }> = [
  { id: 'working', label: 'Working', note: 'It brings people from search.' },
  { id: 'leaving', label: 'People leave at once', note: 'They arrive from a search and go within seconds.' },
  { id: 'unclicked', label: 'Seen, not clicked', note: 'On page one, and nobody chooses it.' },
  { id: 'close', label: 'Close', note: 'On page two: one push from being seen.' },
  { id: 'rare', label: 'Rarely searched', note: 'Near the top, for a search few people type.' },
  { id: 'far', label: 'Too far down', note: 'Shown, beyond page two.' },
  { id: 'unshown', label: 'Hardly shown', note: 'Google shows it to nobody, or to a handful of people.' },
  { id: 'unlisted', label: 'Not listed', note: "Google hasn't opened it, or read it and left it out." },
  { id: 'hidden', label: 'Hidden', note: 'The page asks not to be listed, or names another page as the real one.' },
  { id: 'unknown', label: "Can't tell yet", note: 'No numbers from Google for it. What we measured ourselves is said.' },
];

export const stageLabel = (stage: PageStage): string => PAGE_STAGES.find((s) => s.id === stage)?.label ?? stage;

const plural = (n: number, one: string, many = `${one}s`) => `${n.toLocaleString('en-US')} ${n === 1 ? one : many}`;

// ---- words from outside, on a command line -----------------------------------------------------------------------

/**
 * A search or a page's name as the words between quotes on a command line. People typed the search and somebody
 * else's page may hold the name, so only letters, digits and a few plain signs get through: nothing that a shell
 * reads as more than text.
 */
export function sayable(text: string, max = 80): string {
  let out = '';
  for (const ch of text) out += /[\p{L}\p{N}.,'+-]/u.test(ch) ? ch : ' ';
  const words = out.replace(/\s+/g, ' ').trim().replace(/^[-\s]+/, '');
  return [...words].slice(0, max).join('').trim();
}

/**
 * A page's address as one word on a command line: anything a shell could read as more than text is written as %XX.
 * Whoever receives it reads %XX back (`samePage`, `plainPage`), so "/wiki/Mercury_%28planet%29" finds "/wiki/Mercury_(planet)".
 */
export function pageArg(page: string): string {
  let out = '';
  for (const ch of page.slice(0, 400)) {
    if (/[\p{L}\p{N}/_.~%+:@-]/u.test(ch)) {
      out += ch;
      continue;
    }
    const code = ch.codePointAt(0)!;
    if (code < 0x80) out += `%${code.toString(16).toUpperCase().padStart(2, '0')}`;
    else {
      try {
        out += encodeURIComponent(ch);
      } catch {
        /* half a letter: left out */
      }
    }
  }
  return out.startsWith('/') ? out : `/${out}`;
}

/** An address the way people read it: "/caf%C3%A9" is "/café". One that doesn't decode is kept as it is. */
export function plainPage(page: string): string {
  try {
    return decodeURIComponent(page);
  } catch {
    return page;
  }
}

/** The same address, however it was written: "/a b", "/a%20b" and "/A%20B/" are one page. */
export function samePage(a: string, b: string): boolean {
  const plain = (p: string) => {
    let x = plainPage(p.split(/[?#]/)[0] ?? '');
    if (!x.startsWith('/')) x = `/${x}`;
    if (x.length > 1) x = x.replace(/\/+$/, '') || '/';
    return x.toLowerCase();
  };
  return plain(a) === plain(b);
}

// ---- what gets said --------------------------------------------------------------------------------------------

/** What AI did with a page, in one sentence. Null when there is nothing we can truthfully say. */
export function aiLine(p: Pick<PagePlan, 'aiReads' | 'aiReaders' | 'fromAi'>): string | null {
  const visits = p.fromAi ? `${plural(p.fromAi, 'visit')} came from AI answers in 28 days` : '';
  if (p.aiReads === null) return visits ? `${visits}.` : null;
  if (!p.aiReads) return visits ? `No AI was seen reading this page in 30 days, though ${visits}.` : 'No AI was seen reading this page in 30 days.';
  return `Read ${plural(p.aiReads, 'time')} by ${p.aiReaders.length ? p.aiReaders.join(', ') : 'AI'} in 30 days${visits ? `, and ${visits}` : ''}.`;
}

type Said = Pick<PagePlan, 'page' | 'why' | 'next' | 'tool' | 'stage' | 'who'>;

/** Words get written on the page: then every fact needs its source. Not so for a link, a tag or a decision. */
const writes = (p: Pick<PagePlan, 'stage'>) => p.stage !== 'hidden' && p.stage !== 'unlisted';
const ASK_FIRST = 'A page that is hidden may be hidden on purpose: ask me before you change it.';
const AFTER = 'RankTape reads the page again and shows what moved.';

/** The rules a change to these pages must keep. */
export function handoverRules(pages: Array<Pick<PagePlan, 'stage'>>): string {
  return [KEEP_RULES, pages.some(writes) ? SOURCED : '', pages.some((p) => p.stage === 'hidden') ? ASK_FIRST : '', OUTSIDE_WORDS].filter(Boolean).join(' ');
}

/** What to run once the change is live. */
export const afterLive = (many = false): string => `After ${many ? 'they are' : 'it is'} live, run \`ranktape deploy --message "<what changed>"\`. ${many ? AFTER.replace('the page', 'the pages') : AFTER}`;

/** The request for the owner's AI, for one page: what was measured, what to do, and where the facts are. */
export function pagePrompt(domain: string, p: Said): string {
  const at = pageArg(p.page);
  return [
    `On ${domain}, the page ${p.page}: ${p.why}`,
    p.next,
    `Start with \`ranktape grow page ${at}\`: it prints everything measured about this page.${p.tool ? ` Then \`ranktape ${p.tool}\`.` : ''}`,
    handoverRules([p]),
    afterLive(),
  ].join('\n\n');
}

/**
 * The same, for several pages at once: one job instead of twenty. Pages with nothing to do are left out, and a long
 * list is cut to the ones with most to win (the caller passes them in that order).
 */
export function pagesPrompt(domain: string, pages: Said[], opts: { max?: number; lead?: (n: number) => string } = {}): string {
  const todo = pages.filter((p) => p.who !== 'none');
  const list = todo.slice(0, opts.max ?? 25);
  const n = list.length;
  const lead = opts.lead ? opts.lead(n) : n === 1 ? 'this page has something measured to fix' : `these ${n} pages each have something measured to fix`;
  return [
    `On ${domain}, ${lead}${todo.length > n ? ` (the first ${n} of ${todo.length}, most to win first)` : ''}:`,
    list.map((p) => `- ${p.page}: ${p.why} ${p.next}`).join('\n'),
    n === 1
      ? `Start with \`ranktape grow page ${pageArg(list[0]!.page)}\`: it prints everything measured about this page and the command that gives the facts for the change.`
      : 'Work through them one at a time, the first one first. For each, run `ranktape grow page <page>`: it prints everything measured about that page and the command that gives the facts for the change.',
    handoverRules(list),
    afterLive(n !== 1),
  ].join('\n\n');
}

/** Every page standing at one stage. */
export function stagePrompt(domain: string, stage: PageStage, pages: PagePlan[], max = 25): string {
  const s = PAGE_STAGES.find((x) => x.id === stage)!;
  const what = `“${s.label}” (${s.note.replace(/\.$/, '')})`;
  return pagesPrompt(domain, pages.filter((p) => p.stage === stage), { max, lead: (n) => (n === 1 ? `this page stands at ${what}` : `these ${n} pages stand at ${what}`) });
}
