import type { AgedReport } from './aged';
import type { OpenForm } from './forms';
import type { MadeReport } from './made';
/**
 * What a test produces. This is the contract between the CLI, the PDF, your AI agent and the RankTape
 * dashboard, so it stays plain data. Schema changes bump `schema`.
 */
export const SCHEMA = 1;

export type SectionId = 'found' | 'read' | 'named' | 'wanted' | 'chosen' | 'trusted';

/** Six plain questions. Weights are public on purpose: see docs/scoring.md. */
export const SECTIONS: Record<SectionId, { title: string; question: string; weight: number }> = {
  found: { title: 'Found', question: 'Can Google and Bing find and list your pages?', weight: 25 },
  read: { title: 'Read', question: 'Can AI assistants read you and quote you?', weight: 20 },
  named: { title: 'Named', question: 'Do people reach you when they type your name, even misspelled?', weight: 15 },
  wanted: { title: 'Wanted', question: 'Do your pages use the words people actually search?', weight: 15 },
  chosen: { title: 'Chosen', question: 'Why would someone pick you over the others?', weight: 10 },
  trusted: { title: 'Trusted', question: 'Would a stranger believe you in five seconds?', weight: 15 },
};
export const SECTION_ORDER: SectionId[] = ['found', 'read', 'named', 'wanted', 'chosen', 'trusted'];

/**
 * pass / warn / fail count toward the score.
 * info is worth knowing but not scored.
 * unknown means we could not measure it (no key, blocked, no data). It never counts for or against you.
 */
export type Status = 'pass' | 'warn' | 'fail' | 'info' | 'unknown';

export interface Evidence {
  /** the page or address this was seen on */
  url?: string;
  /** what was actually seen, word for word */
  saw?: string;
}

export interface CodeFix {
  lang: string;
  /** the file to put it in, for this site's stack */
  file?: string;
  text: string;
}

export interface Fix {
  /** what to change, in one line */
  what: string;
  /** how to change it, step by step, for this site's stack */
  how: string;
  code?: CodeFix;
  effort: 'minutes' | 'hours' | 'days';
  /** how soon it can pay off, honestly */
  speed: 'today' | 'days' | 'weeks';
  /** can an AI agent do it, or does it need the owner (an account, a decision)? */
  who: 'agent' | 'you';
  /** 3 = moves the needle, 1 = polish */
  impact: 1 | 2 | 3;
}

export interface Check {
  id: string;
  section: SectionId;
  status: Status;
  /** how much it counts inside its section */
  weight: number;
  /** written so it reads as the result: "12 pages have no description" */
  title: string;
  why: string;
  evidence?: Evidence[];
  fix?: Fix;
  /** the rulebook claims its reason rests on (rulebook.ts): open one to see the source and its exact words */
  sources?: string[];
}

export interface SectionScore {
  id: SectionId;
  title: string;
  question: string;
  /** 0-100, or null when nothing in it could be measured */
  score: number | null;
  passed: number;
  warned: number;
  failed: number;
  unknown: number;
}

// ---- pages ------------------------------------------------------------------------------------------

export interface JsonLdItem {
  type: string;
  data: Record<string, unknown>;
}

export interface Heading {
  level: number;
  text: string;
}

export interface PageFacts {
  /** "Pocket Base": two halves of a word the page wrote without a space, which our reader put one between */
  apart?: string[];
  url: string;
  finalUrl: string;
  status: number;
  ms: number;
  bytes: number;
  xRobots: string;
  contentType: string;
  title: string;
  description: string;
  robots: string;
  canonical: string;
  lang: string;
  viewport: boolean;
  h1: string[];
  headings: Heading[];
  /** first paragraph after the main heading */
  subhead: string;
  ogTitle: string;
  ogImage: string;
  ogSiteName: string;
  twitterCard: string;
  favicon: string;
  generator: string;
  hreflangs: Array<{ lang: string; href: string }>;
  jsonLd: JsonLdItem[];
  jsonLdErrors: number;
  words: number;
  /** readable text, cut to a sensible size */
  text: string;
  /** the same without the menu and the footer. Only kept when it was asked for (CrawlOptions.ownWords). */
  own?: string;
  links: Array<{ href: string; text: string; internal: boolean; place: 'nav' | 'footer' | 'main' }>;
  /** the parts of this same page its links lead to: "#pricing" */
  anchors?: string[];
  images: number;
  imagesNoAlt: number;
  insecure: number;
  /** forms that would put what people type in the page's address, if pressed before their script came (forms.ts) */
  openForms: OpenForm[];
  scripts: string[];
  styles: string[];
  /** the buttons people see near the top */
  heroCtas: string[];
  allCtas: number;
  questions: number;
  /** question headings followed straight away by a short answer */
  answered: number;
  stats: number;
  quotes: number;
  tables: number;
  lists: number;
  /** newest date found on the page, as written (ISO when possible) */
  date: string;
  author: string;
  hasPrice: boolean;
  /** depth from the home page, in clicks */
  depth: number;
  /** it arrived empty and its host has no copy: its words, buttons and tags may be there, but we never saw them (plaincopy.ts) */
  unseen?: true;
  /** it arrived empty and these are its host's plain copy: words and links are its own, but buttons, canonical tags and structured data are left out of such a copy */
  fromCopy?: true;
}

// ---- search ----------------------------------------------------------------------------------------

export type Engine = 'google' | 'bing' | 'duckduckgo';

export interface SpellingResult {
  /** what someone typed */
  typed: string;
  /** why this spelling is likely */
  how: string;
  likely: number;
  /** what each search box suggested */
  suggested: Partial<Record<Engine, string[]>>;
  /** the search box leads them to you */
  reachesYou: boolean;
  /** the name it leads them to instead, if any */
  leadsTo: string;
  /** where you rank when someone searches this, if we could check */
  rank: number | null;
  /** who is on top instead */
  topResult: string;
}

export interface TypoDomain {
  domain: string;
  taken: boolean | null;
  title?: string;
}

export interface BrandReport {
  name: string;
  /** every way your own site writes its name */
  writtenAs: string[];
  /** is it hard to spell or say? 0 easy, 100 hard */
  spellRisk: number;
  spellNotes: string[];
  /** what the search box does with your exact name */
  exact: SpellingResult | null;
  variants: SpellingResult[];
  /** other things people call you already (brand + something) */
  intents: Array<{ query: string; covered: boolean; page?: string }>;
  typoDomains: TypoDomain[];
  /** a public knowledge entry with this name exists */
  wikidata: { found: boolean; label?: string; description?: string } | null;
  /** names to add as alternateName */
  alternateNames: string[];
  /** where the rank data came from, if any */
  rankSource: string;
}

export interface Keyword {
  text: string;
  /** rough signal of how much people type it, 0-100. It comes from search boxes unless `impressions` is set. */
  demand: number;
  /** does it fit what this site says? 0-1 */
  fit: number;
  intent: 'buy' | 'compare' | 'learn' | 'brand' | 'other';
  engines: Engine[];
  /** the page that already answers it */
  page: string;
  /** where it should go if no page answers it yet */
  suggestPage: string;
  /** specialty = what makes you different. wide = the bigger market around you. */
  reach: 'specialty' | 'wide';
  /** real numbers from Google, if connected */
  impressions?: number;
  clicks?: number;
  position?: number;
}

export interface KeywordReport {
  seeds: string[];
  keywords: Keyword[];
  questions: string[];
  /** words real people already use that you could own, and no page does yet */
  gaps: string[];
  source: string;
}

export interface Rival {
  name: string;
  url: string;
  /** told to us by you, named on your own site, found in search results, or seen in search boxes */
  from: 'you' | 'site' | 'search' | 'suggest';
  /** the owner's own page about this rival ("/raycast-alternative"), when the site has one: the proof it is a rival */
  yourPage?: string;
  reached: boolean;
  title: string;
  h1: string;
  description: string;
  hasPricing: boolean;
  priceSeen: string;
  comparePages: string[];
  words: number;
  proof: boolean;
}

/** Raised when the way rivals are found changes, so a list made the old way can be made again. */
export const RIVALS_VERSION = 2;

export interface RivalsReport {
  /** 2: rivals the owner wrote a page about are kept, at the address that page links to. Missing on older reports. */
  version?: number;
  rivals: Rival[];
  /** names seen in search boxes next to yours, not yet confirmed as rivals */
  namesSeen: string[];
  /** words only you say */
  onlyYou: string[];
  /** words all of them say and you don't */
  theyAllSay: string[];
  /** words everyone says */
  everyoneSays: string[];
  positioning: string;
}

export interface HumanReview {
  /** what a stranger reads first */
  headline: string;
  subhead: string;
  /** clear: says it outright. partial: says some of it, like "clipboards" for "clipboard manager". */
  whatItIs: { clear: boolean; partial: boolean; word: string };
  whoItsFor: { clear: boolean; word: string };
  /** words that sound good and say nothing */
  emptyWords: string[];
  /** how easy the first lines are to read: 0 hard, 100 easy */
  readingEase: number;
  mainButton: string;
  buttonIsClear: boolean;
  price: 'shown' | 'linked' | 'hidden';
  /** the first price we could read on your home or pricing page */
  priceSeen: string;
  proof: string[];
  people: boolean;
  contact: boolean;
  legal: boolean;
  lastUpdated: string;
  /** a plain review, as a person would write it */
  review: string[];
  /** tagline ideas built from your own words. Your AI agent should improve on them. */
  taglines: string[];
  /** pages a site like this usually needs, and whether you have them */
  routes: Array<{ path: string; why: string; have: boolean; page?: string }>;
}

export interface Stack {
  name: string;
  /** e.g. nextjs, astro, wordpress, static */
  id: string;
  confidence: 'sure' | 'likely' | 'guess';
  signs: string[];
}

export interface Report {
  schema: number;
  tool: { name: string; version: string };
  id: string;
  url: string;
  host: string;
  startedAt: string;
  finishedAt: string;
  ms: number;
  /** this was a local build, not the live site */
  local: boolean;
  context: SiteContext;
  /** what we were told going in. `context` adds what the test worked out by itself. Missing on older reports: see toldContext(). */
  told?: SiteContext;
  kind?: Kind;
  stack: Stack;
  score: number;
  sections: SectionScore[];
  checks: Check[];
  /** the fixes worth doing first */
  fixes: Array<Fix & { id: string; section: SectionId; title: string }>;
  brand: BrandReport;
  keywords: KeywordReport;
  rivals: RivalsReport;
  human: HumanReview;
  /** `anchors` only for the home page */
  pages: Array<Pick<PageFacts, 'url' | 'status' | 'title' | 'description' | 'words' | 'h1' | 'depth' | 'ms' | 'anchors'>>;
  sitemap: { found: boolean; urls: number; sampled: number; healthy: number; sources: string[] };
  /** pages that are one page with a word swapped (made.ts), and pages that went out of date (aged.ts). Missing on older reports. */
  made?: MadeReport;
  aged?: AgedReport;
  /** what could not be measured in this run, and how to get it */
  limits: string[];
  /** the home page arrived empty and nobody gave us its words: the score is about the rest */
  unread?: true;
  /** a task your AI agent can finish with its own web search */
  agentTasks: AgentTask[];
  plan: PlanStep[];
  /** the findings in the order they came, each in one sentence. Missing on reports made before this existed. */
  notes?: Note[];
}

export interface AgentTask {
  id: string;
  kind: 'search' | 'rivals';
  /** search this exactly */
  query: string;
  /** what to do with what comes back */
  then: string;
}

export interface PlanStep {
  when: 'today' | 'this week' | 'this month';
  what: string;
  why: string;
  /** how you'll know it worked, in RankTape or elsewhere */
  measure: string;
  who: 'agent' | 'you';
}

/** What you tell the test about yourself (ranktape.json). Everything is optional, and all of it makes the test sharper. */
export interface SiteContext {
  brand?: string;
  /** one line: what you do */
  oneLine?: string;
  /** the category people would search: "clipboard manager" */
  category?: string;
  /** who it's for */
  audience?: string;
  /** what you do that others don't */
  unique?: string[];
  rivals?: Array<string | { name: string; url?: string }>;
  keywords?: string[];
  countries?: string[];
  language?: string;
}

/** What kind of thing the test took the site for: "form builder". Everything about searches and rivals builds on it. */
export interface Kind {
  /** empty when the site doesn't say */
  text: string;
  /** the owner's word, or read from the site */
  from: 'you' | 'site';
  /** what else it could be, to offer the owner when we got it wrong */
  also: string[];
}

/** One thing the test found, said in a sentence the moment it knew (notes.ts). */
export interface Note {
  id: 'home' | 'words' | 'pages' | 'doors' | 'name' | 'kind' | 'searches' | 'rivals';
  /** good: it works. gap: there is something to fix. fact: worth knowing, neither good nor bad. */
  tone: 'good' | 'gap' | 'fact';
  says: string;
  /** what was really seen: the exact words, addresses or searches */
  seen?: string[];
}

export interface ProgressEvent {
  step: string;
  detail?: string;
  done?: number;
  of?: number;
  /** a finding that is ready now, before the test is over */
  note?: Note;
}

/** A site that never opened has no score: 0 would call something bad that nobody saw. */
export const scoreOf = (r: { score: number; sections: Array<{ id: string; score: number | null }> } | null | undefined): number | null =>
  r && r.sections.some((s) => s.id !== 'found' && s.score !== null) ? r.score : null;
