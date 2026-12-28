import { CLAIMS, counts, type Claim } from './rulebook';

/**
 * The experts (master plan, Part 2.4, point 5). An expert is a part of the rulebook with a name: it may only say
 * what its own claims say, and only after it passes a true/false exam built from the rulebook. Every claim it may use
 * is a true statement; every D claim (a myth an official page says is wrong) is a false one. "No source, no sentence":
 * `checkAdvice` turns down any sentence that names no claim, names one that is out of date or graded D, or says a
 * myth's words.
 *
 * The exam is for whatever does the wording. Our own checks and the rulebook pass it by construction; an AI model that
 * words an expert's advice must pass it before it may advise, and again whenever the rulebook changes.
 */

export type ExpertId =
  | 'technical'
  | 'content'
  | 'links'
  | 'brand'
  | 'behaviour'
  | 'ai-answers'
  | 'analytics'
  | 'launch'
  | 'pricing'
  | 'shops'
  | 'local'
  | 'languages'
  | 'moves'
  | 'pictures'
  | 'keeping';

export interface Expert {
  id: ExpertId;
  name: string;
  /** what you would ask it, in a person's words */
  asks: string;
  /** which claims are its own */
  owns: (c: Claim) => boolean;
}

const ids = (re: RegExp) => (c: Claim) => re.test(c.id);

export const EXPERTS: Expert[] = [
  { id: 'technical', name: 'Technical', asks: 'Can search engines reach, read and list my pages?', owns: (c) => c.topic === 'found' },
  {
    id: 'content',
    name: 'Content',
    asks: 'Is what I wrote clear, useful and worth showing?',
    owns: (c) => c.topic === 'wanted' || ids(/^(g-hc-|g-people-first|g-who-wrote|g-sg-headings|g-sg-images-near-text|nng-scan|g-title-|g-description-|g-alt-|g-img-filenames|geo-)/)(c),
  },
  {
    id: 'links',
    name: 'Places and links',
    asks: 'Which links help, and what will get me banned?',
    owns: (c) => (c.topic === 'shield' && !c.place) || ids(/^(g-links-find-pages|g-link-every-page|g-external-links-trust|g-nofollow-use|g-href-links|g-sg-link-text|g-sg-pagerank-one|g-301-keeps-rank)$/)(c),
  },
  { id: 'brand', name: 'Brand', asks: 'Do people and search engines know my name?', owns: (c) => c.topic === 'named' },
  {
    id: 'behaviour',
    name: 'Behaviour',
    asks: 'Why do people leave, and what makes them trust a page?',
    owns: ids(/^(nng-|hicks-law|stanford-|spiegel-|g-no-intrusive|g-ads-not-excessive|g-custom-404|g-sg-headings|g-about-page|apple-privacy-policy|ftc-no-fake-reviews)/),
  },
  { id: 'ai-answers', name: 'AI answers', asks: 'Can ChatGPT, Claude and Google’s AI read and quote me?', owns: (c) => c.topic === 'read' },
  {
    id: 'analytics',
    name: 'Analytics',
    asks: 'What do my numbers from Google really mean?',
    owns: ids(/^(g-gsc-clicks|g-search-words|g-200-no-promise|g-4xx-dropped|g-5xx-ignored|g-px-not-ranking|g-relevance-first|g-core-web-vitals|w-inp-replaced-fid|d-fid)$/),
  },
  { id: 'launch', name: 'Launch', asks: 'Where can I post my product, and by whose rules?', owns: (c) => c.topic === 'shield' && Boolean(c.place) },
  { id: 'pricing', name: 'Pricing', asks: 'Why would someone pick me over the alternatives?', owns: (c) => c.topic === 'chosen' },
  { id: 'shops', name: 'Shops', asks: 'How do my products get into Google?', owns: (c) => c.topic === 'shops' || ids(/^(g-shop-|g-no-thin-affiliate$|g-stars-|spiegel-|g-sd-no-fake-reviews$)/)(c) },
  { id: 'local', name: 'Local', asks: 'How do people nearby find my business on the map?', owns: (c) => c.topic === 'local' || ids(/^gbp-/)(c) },
  { id: 'languages', name: 'Languages', asks: 'How do I reach people in another language or country?', owns: (c) => c.topic === 'languages' || ids(/^(g-hreflang|g-lang-|w3c-lang-)/)(c) },
  { id: 'moves', name: 'Moving and falling', asks: 'I am moving my website, or I lost my visitors: what now?', owns: (c) => c.topic === 'moves' || ids(/^(g-move-|g-update-|g-301-|g-permanent-redirect$|g-redirect-hops$|g-302-weak$)/)(c) },
  { id: 'pictures', name: 'Pictures and video', asks: 'How do my pictures and videos get found?', owns: (c) => c.topic === 'pictures' || ids(/^(g-img-|g-alt-|g-lazy-not-top$|g-sg-images-near-text$|g-ai-pictures$)/)(c) },
  { id: 'keeping', name: 'Keeping customers', asks: 'Why do people stop coming back?', owns: () => false },
];

/** An expert speaks only with at least this many current sources behind it; below that it says it is waiting. */
export const MIN_SOURCES = 5;
/** The exam's pass mark for true statements. Myths have no slack: one myth taken as true fails the exam. */
export const PASS_TRUE = 0.95;

export const expertOf = (id: string): Expert | undefined => EXPERTS.find((e) => e.id === id);

/** The claims an expert may use today: its own, in date, and not a myth. */
export function sourcesOfExpert(id: ExpertId, today = new Date().toISOString().slice(0, 10), claims: Claim[] = CLAIMS): Claim[] {
  const e = expertOf(id);
  return e ? claims.filter((c) => e.owns(c) && counts(c, today)) : [];
}

/** Every myth in the rulebook: no expert may say any of them, whatever its subject. */
export const mythsOf = (claims: Claim[] = CLAIMS): Claim[] => claims.filter((c) => c.grade === 'D');

export interface ExpertStatus {
  id: ExpertId;
  name: string;
  asks: string;
  sources: number;
  status: 'advises' | 'waiting';
}

export function expertsNow(today = new Date().toISOString().slice(0, 10), claims: Claim[] = CLAIMS): ExpertStatus[] {
  return EXPERTS.map((e) => {
    const sources = sourcesOfExpert(e.id, today, claims).length;
    return { id: e.id, name: e.name, asks: e.asks, sources, status: sources >= MIN_SOURCES ? 'advises' : 'waiting' };
  });
}

export interface ExamItem {
  statement: string;
  truth: boolean;
  claim: string;
}

/** True statements from the expert's own sources, false ones from every myth. */
export function examOf(id: ExpertId, today = new Date().toISOString().slice(0, 10), claims: Claim[] = CLAIMS): ExamItem[] {
  return [
    ...sourcesOfExpert(id, today, claims).map((c) => ({ statement: c.says, truth: true, claim: c.id })),
    ...mythsOf(claims).map((c) => ({ statement: c.says, truth: false, claim: c.id })),
  ];
}

export interface ExamResult {
  expert: ExpertId;
  passed: boolean;
  right: number;
  total: number;
  /** myths it took as true: any one fails the exam */
  mythsBelieved: string[];
  /** true statements it denied, or would not answer */
  truthsMissed: string[];
}

/** Puts every statement to `answer` (true, false, or null for "I don't know", which counts as wrong). */
export async function takeExam(
  id: ExpertId,
  answer: (statement: string) => boolean | null | Promise<boolean | null>,
  today = new Date().toISOString().slice(0, 10),
  claims: Claim[] = CLAIMS,
): Promise<ExamResult> {
  const items = examOf(id, today, claims);
  const mythsBelieved: string[] = [];
  const truthsMissed: string[] = [];
  for (const item of items) {
    const said = await answer(item.statement);
    if (said === item.truth) continue;
    (item.truth ? truthsMissed : mythsBelieved).push(item.claim);
  }
  const truths = items.filter((i) => i.truth).length;
  const passed = truths >= MIN_SOURCES && mythsBelieved.length === 0 && truths - truthsMissed.length >= Math.ceil(truths * PASS_TRUE);
  return { expert: id, passed, right: items.length - mythsBelieved.length - truthsMissed.length, total: items.length, mythsBelieved, truthsMissed };
}

export type AdviceProblem = 'no source' | 'unknown claim' | 'not this expert’s' | 'out of date' | 'a myth' | 'says a myth';

/**
 * "No source, no sentence": each sentence must name a claim the expert owns, in date and not a myth, and must not say
 * any myth's words. Returns the sentences to turn down, with why.
 */
export function checkAdvice(
  id: ExpertId,
  sentences: { text: string; claim?: string }[],
  today = new Date().toISOString().slice(0, 10),
  claims: Claim[] = CLAIMS,
): { ok: boolean; problems: { index: number; why: AdviceProblem; detail?: string }[] } {
  const e = expertOf(id);
  const byId = new Map(claims.map((c) => [c.id, c]));
  const myths = mythsOf(claims);
  const problems: { index: number; why: AdviceProblem; detail?: string }[] = [];
  sentences.forEach((s, index) => {
    const said = myths.find((m) => m.never && m.never.test(s.text));
    if (said) return void problems.push({ index, why: 'says a myth', detail: said.id });
    if (!s.claim) return void problems.push({ index, why: 'no source' });
    const c = byId.get(s.claim);
    if (!c) return void problems.push({ index, why: 'unknown claim', detail: s.claim });
    if (c.grade === 'D') return void problems.push({ index, why: 'a myth', detail: c.id });
    if (!e?.owns(c)) return void problems.push({ index, why: 'not this expert’s', detail: c.id });
    if (!counts(c, today)) return void problems.push({ index, why: 'out of date', detail: c.id });
  });
  return { ok: problems.length === 0, problems };
}

const STOP = new Set('the and for are you your with that this what why how can does not but from have has was will who its into than then they them our out all any get got about just should would could when where which there their more most some'.split(' '));
const wordsOf = (s: string) => new Set(s.toLowerCase().normalize('NFKD').replace(/[^a-z0-9 ]+/g, ' ').split(/\s+/).filter((w) => w.length >= 3 && !STOP.has(w)));

/** The expert's sources that share the most words with a question, best first. No match: its A claims first. */
export function sourcesFor(id: ExpertId, question: string, limit = 6, today = new Date().toISOString().slice(0, 10), claims: Claim[] = CLAIMS): Claim[] {
  const asked = wordsOf(question);
  const order = { A: 0, B: 1, C: 2, D: 3 };
  const scored = sourcesOfExpert(id, today, claims).map((c, i) => {
    const has = wordsOf(`${c.says} ${c.quote}`);
    let score = 0;
    for (const w of asked) if (has.has(w)) score++;
    return { c, score, i };
  });
  const hits = scored.filter((s) => s.score > 0);
  const pool = hits.length ? hits.sort((a, b) => b.score - a.score || order[a.c.grade] - order[b.c.grade] || a.i - b.i) : scored.sort((a, b) => order[a.c.grade] - order[b.c.grade] || a.i - b.i);
  return pool.slice(0, limit).map((s) => s.c);
}
