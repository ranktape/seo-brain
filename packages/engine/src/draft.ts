/**
 * The draft check: eleven tests a page has to pass before it goes live, each with the exact line and the fix.
 * Seven are how good writers and editors catch machine-sounding pages (answer first, rhythm, something new, varied
 * openings, the swap test, say it shorter, a real call). Four come from Google's own words: facts with sources,
 * honest dates, sections that stand alone in AI answers, and machine phrases.
 *
 * No AI and no network: the same draft gives the same report every time, so an agent can fix, re-run and prove it.
 * A test that can't judge the draft says `unmeasured`, and `unmeasured` never counts as a pass or a fail.
 */
import { AI_TELLS, EMPTY_WORDS, words } from './text';

export type TestId = 'answer' | 'rhythm' | 'gain' | 'openers' | 'swap' | 'compress' | 'judgement' | 'facts' | 'fresh' | 'passages' | 'tells';
export type Verdict = 'pass' | 'fix' | 'unmeasured';

export interface DraftInput {
  /** The draft: Markdown, HTML or plain text. */
  text: string;
  /** The search this page answers, e.g. "how much does a website cost". */
  query?: string;
  /** What the page is about, for the swap test: a city, a product, a person. */
  subject?: string;
  /** The text of pages that already rank for the query, to see what this one adds. */
  rivals?: string[];
  /** The version that is live now, to tell a real update from a new year in the title. */
  before?: string;
  /** The page title, when it isn't the first heading of the text. */
  title?: string;
}

export interface Finding {
  line: number;
  quote: string;
  fix: string;
}

export interface TestResult {
  id: TestId;
  name: string;
  verdict: Verdict;
  /** One plain sentence: what was seen. */
  says: string;
  /** Why this test exists, with its source. */
  why: string;
  findings: Finding[];
}

export interface DraftReport {
  verdict: 'ready' | 'fix';
  words: number;
  tests: TestResult[];
  /** The first line says what to do; one line per failed test follows. */
  summary: string;
}

// ---- reading the draft ----------------------------------------------------------------------------------------------

export interface Block {
  kind: 'heading' | 'para';
  text: string;
  line: number;
  level?: number;
  /** A list item or a table cell: written to look like its neighbours, so rhythm, openers and section length skip it. */
  part?: 'item' | 'cell';
}

/** A table row's cells. A pipe inside `code` or written as \| stays in its cell. */
function cellsOf(row: string): string[] {
  const out: string[] = [];
  let cell = '';
  let code = false;
  for (let i = 0; i < row.length; i++) {
    const c = row[i]!;
    if (c === '\\' && row[i + 1] === '|') {
      cell += '|';
      i++;
    } else if (c === '`') {
      code = !code;
      cell += c;
    } else if (c === '|' && !code) {
      out.push(cell);
      cell = '';
    } else cell += c;
  }
  out.push(cell);
  return out.slice(row.startsWith('|') ? 1 : 0, row.endsWith('|') ? -1 : undefined).map((x) => x.trim());
}

/** Put where a link was, so a sentence still knows it carried a source after the link syntax is gone. */
const LINK = '\uE000';

const ENTITIES: Record<string, string> = { amp: '&', lt: '<', gt: '>', quot: '"', apos: "'", nbsp: ' ', rsquo: '’', lsquo: '‘', rdquo: '”', ldquo: '“', mdash: '—', ndash: '–', hellip: '…' };
const decode = (s: string) =>
  s.replace(/&(#x[0-9a-f]+|#\d+|[a-z]+);/gi, (m, e: string) => (e[0] === '#' ? String.fromCodePoint(e[1] === 'x' || e[1] === 'X' ? parseInt(e.slice(2), 16) : parseInt(e.slice(1), 10)) : (ENTITIES[e.toLowerCase()] ?? m)));

function inline(s: string): string {
  return s
    .replace(/!\[[^\]]*\]\([^)]*\)/g, '') // images
    .replace(/\[([^\]]+)\]\((?:https?:\/\/|\/|#|mailto:)[^)]*\)/g, `$1${LINK}`) // links keep their words
    .replace(/(\*\*|__)(.+?)\1/g, '$2')
    .replace(/(^|[\s(])[*_]([^*_\s][^*_]*?)[*_](?=[\s).,;:!?]|$)/g, '$1$2')
    .replace(/`([^`]+)`/g, '$1')
    .replace(/\s+/g, ' ')
    .trim();
}

function lineAt(src: string, index: number): number {
  let n = 1;
  for (let i = 0; i < index; i++) if (src.charCodeAt(i) === 10) n++;
  return n;
}

function htmlBlocks(src: string): Block[] {
  const out: Block[] = [];
  const clean = src.replace(/<!--[\s\S]*?-->/g, (m) => m.replace(/[^\n]/g, ' ')).replace(/<(script|style|nav|footer|header)[^>]*>[\s\S]*?<\/\1>/gi, (m) => m.replace(/[^\n]/g, ' '));
  const re = /<(h[1-6]|p|li|blockquote|td)\b[^>]*>([\s\S]*?)<\/\1>/gi;
  for (let m = re.exec(clean); m; m = re.exec(clean)) {
    const tag = m[1]!.toLowerCase();
    const body = decode(
      m[2]!
        .replace(/<a\b[^>]*href=["']?[^"'\s>]+[^>]*>([\s\S]*?)<\/a>/gi, `$1${LINK}`)
        .replace(/<br\s*\/?>/gi, ' ')
        .replace(/<[^>]+>/g, ''),
    )
      .replace(/\s+/g, ' ')
      .trim();
    if (!body) continue;
    const line = lineAt(clean, m.index);
    if (tag[0] === 'h') out.push({ kind: 'heading', text: body, line, level: Number(tag[1]) });
    else out.push(tag === 'li' ? { kind: 'para', text: body, line, part: 'item' } : tag === 'td' ? { kind: 'para', text: body, line, part: 'cell' } : { kind: 'para', text: body, line });
  }
  return out;
}

/** Headings and paragraphs, in order, each with the line it starts on. List items and table cells are paragraphs of their own. */
export function blocksOf(src: string): Block[] {
  if (/<(p|h[1-6]|li)\b[^>]*>/i.test(src)) return htmlBlocks(src);
  const lines = src.replace(/\r\n?/g, '\n').split('\n');
  const out: Block[] = [];
  let para: string[] = [];
  let start = 0;
  let fence = false;
  const flush = (part?: 'item') => {
    const text = inline(para.join(' '));
    if (text) out.push(part ? { kind: 'para', text, line: start, part } : { kind: 'para', text, line: start });
    para = [];
  };
  let i = 0;
  if (lines[0]?.trim() === '---') {
    const end = lines.findIndex((l, j) => j > 0 && l.trim() === '---');
    if (end > 0) i = end + 1; // front matter
  }
  for (; i < lines.length; i++) {
    const raw = lines[i]!;
    const line = raw.trim();
    if (/^(```|~~~)/.test(line)) {
      flush();
      fence = !fence;
      continue;
    }
    if (fence) continue;
    const h = /^(#{1,6})\s+(.*?)\s*#*$/.exec(line);
    if (h) {
      flush();
      out.push({ kind: 'heading', text: inline(h[2]!), line: i + 1, level: h[1]!.length });
      continue;
    }
    const item = /^(?:[-*+]|\d+[.)])\s+(.*)$/.exec(line);
    if (item) {
      flush();
      start = i + 1;
      para.push(item[1]!);
      flush('item');
      continue;
    }
    if (!line || /^(<!--.*-->|[-*_]{3,}|\|?[-:| ]+\|?)$/.test(line)) {
      flush();
      continue;
    }
    if (/^\|.*\|$/.test(line)) {
      flush();
      for (const cell of cellsOf(line)) {
        const text = inline(cell);
        if (text) out.push({ kind: 'para', text, line: i + 1, part: 'cell' });
      }
      continue;
    }
    if (!para.length) start = i + 1;
    para.push(line.replace(/^>\s?/, ''));
  }
  flush();
  return out;
}

const ABBREVIATIONS = new Set(['mr', 'mrs', 'ms', 'dr', 'st', 'vs', 'e.g', 'i.e', 'no', 'jr', 'sr', 'fig', 'approx', 'u.s', 'u.k', 'prof', 'mt']);

/** Sentences: a full stop, ! or ? followed by a space and a new sentence. Decimals, versions and "e.g." stay whole. */
export function sentencesOf(text: string): string[] {
  const out: string[] = [];
  let from = 0;
  const re = /[.!?]+["'”’)\]\uE000]*\s+/g;
  for (let m = re.exec(text); m; m = re.exec(text)) {
    const next = text[m.index + m[0].length];
    if (!next || !/[\p{Lu}\d"'“‘(\[¿¡$€£₹]/u.test(next)) continue;
    const before = text.slice(from, m.index + 1);
    const lastWord = /([\p{L}.]+)\.$/u.exec(before)?.[1]?.toLowerCase().replace(/\.$/, '');
    if (m[0].trim().startsWith('.') && lastWord && ABBREVIATIONS.has(lastWord)) continue;
    out.push(text.slice(from, m.index + m[0].trimEnd().length).trim());
    from = m.index + m[0].length;
  }
  const rest = text.slice(from).trim();
  if (rest) out.push(rest);
  return out;
}

interface Sentence {
  text: string;
  line: number;
  para: number;
  first: boolean;
  words: number;
  /** A table cell, or a list item of one sentence: meant to match its neighbours. */
  listed: boolean;
}

const unmark = (s: string) => s.replaceAll(LINK, '');
const QUOTED = /"[^"]*"|“[^”]*”/g;
/** Where quotation marks are: someone else's words, or a phrase being talked about rather than used. */
const quotedSpans = (s: string): Array<[number, number]> => [...s.matchAll(QUOTED)].map((m) => [m.index, m.index + m[0].length]);
const clip = (s: string, n = 120) => {
  const t = unmark(s);
  return t.length > n ? `${t.slice(0, n - 1)}…` : t;
};
const countWords = (s: string) => words(unmark(s)).length;

// ---- the tests ------------------------------------------------------------------------------------------------------

const WARMUP =
  /^(when it comes to|in today['’]?s|in the (ever|modern|digital|world of)|in a world|great question|good question|let['’]?s|let us|before we|first,? let|there are (many|a lot of|several|various|countless) |it['’]?s (important|worth|no secret|essential)|it is (important|worth|essential)|have you ever|if you['’]?re (wondering|looking|thinking)|are you (wondering|looking|thinking)|understanding |in this (article|guide|post|blog)|welcome to|imagine |whether you['’]?re|as (a|an) [a-z]+ owner,|so,? you['’]?re|picture this|we all know|everyone knows|navigating )/i;
const ASKS_FOR_A_NUMBER = /\b(how much|how many|how long|how old|how big|how far|how fast|how often|cost|costs|price|prices|pricing|fee|fees|salary|salaries|rate|rates|what year|when (did|was|is|does)|age)\b/i;
const QUESTION_WORD = /^(how|what|why|when|where|which|who|whom|can|could|does|do|did|is|are|was|should|will|would)\b/i;
const HAS_NUMBER = /\d|\b(free|zero|one|two|three|four|five|six|seven|eight|nine|ten|twelve|dozen|hundred|thousand|million|billion|half|a third|a quarter|daily|weekly|monthly|yearly|never|always)\b/i;

function answerFirst(blocks: Block[], query?: string): TestResult {
  const findings: Finding[] = [];
  let targets = 0;
  const check = (para: Block, asked: string, label: string, rows: Block[] = []) => {
    targets++;
    // A table or a list right under its heading is the answer: its rows are read together, never its first cell alone.
    const listed = rows.length > 1;
    const first = listed ? rows.map((r) => r.text).join(' ') : (sentencesOf(para.text)[0] ?? '');
    const n = listed ? 0 : countWords(first);
    const reasons: string[] = [];
    if (WARMUP.test(unmark(first))) reasons.push('it warms up instead of answering');
    if (n > 30) reasons.push(`its first sentence is ${n} words`);
    if (asked && ASKS_FOR_A_NUMBER.test(asked) && !HAS_NUMBER.test(unmark(first))) reasons.push(`"${clip(asked, 60)}" asks for a number and ${listed ? 'nothing in the list under it is one' : 'the first sentence has none'}`);
    if (reasons.length) findings.push({ line: para.line, quote: clip(first), fix: `Open ${label} with the answer itself: ${reasons.join('; ')}.` });
  };
  const firstPara = blocks.findIndex((b) => b.kind === 'para' && b.part !== 'cell');
  if (firstPara >= 0) check(blocks[firstPara]!, query ?? '', 'the page');
  blocks.forEach((b, i) => {
    if (b.kind !== 'heading') return;
    const isQuestion = b.text.trim().endsWith('?') || (QUESTION_WORD.test(b.text) && words(b.text).length >= 3 && !/^(what|how) (we|i|you|it|this|they)\b/i.test(b.text));
    const next = blocks[i + 1];
    let end = i + 1;
    while (blocks[end]?.kind === 'para' && blocks[end]!.part) end++;
    if (isQuestion && next?.kind === 'para' && i + 1 !== firstPara) check(next, b.text, `"${clip(b.text, 50)}"`, blocks.slice(i + 1, end));
  });
  return {
    id: 'answer',
    name: 'Answer first',
    verdict: !targets ? 'unmeasured' : findings.length ? 'fix' : 'pass',
    says: !targets ? 'No paragraphs to read.' : findings.length ? `${findings.length} place${findings.length > 1 ? 's make' : ' makes'} the reader wait for the answer.` : 'The answer comes first, every time.',
    why: "Google's rater guidelines (5.2.2): put the most helpful content near the top so visitors get it at once; filler ahead of it is rated Low.",
    findings,
  };
}

/** Rhythm, measured with the Goh–Barabási burstiness of sentence lengths (scale-free, unlike raw variance). */
function rhythm(all: Sentence[]): TestResult {
  const why = 'Readability: a page where every sentence has the same length reads flat. Not an AI detector (studies disagree that it detects anything), and not something Google measures. Table cells and one-line list items are left out: they are meant to look alike.';
  const sentences = all.filter((s) => !s.listed);
  if (sentences.length < 8) return { id: 'rhythm', name: 'Sentence rhythm', verdict: 'unmeasured', says: `Only ${sentences.length} ${sentences.length === 1 ? 'sentence' : 'sentences'}: too few to judge rhythm.`, why, findings: [] };
  const lengths = sentences.map((s) => s.words);
  const mean = lengths.reduce((a, b) => a + b, 0) / lengths.length;
  const sd = Math.sqrt(lengths.reduce((a, b) => a + (b - mean) ** 2, 0) / lengths.length);
  const cv = mean ? sd / mean : 0;
  const burst = sd + mean ? (sd - mean) / (sd + mean) : -1;
  // The longest run of sentences within a quarter of each other's length: where a reader feels the drone.
  let best = { from: 0, len: 1 };
  for (let i = 0; i < lengths.length; i++) {
    let j = i + 1;
    while (j < lengths.length && Math.abs(lengths[j]! - lengths[i]!) <= Math.max(2, lengths[i]! * 0.25)) j++;
    if (j - i > best.len) best = { from: i, len: j - i };
  }
  const flat = cv < 0.35;
  const findings: Finding[] = [];
  if (flat || best.len >= 6) {
    const s = sentences[best.from]!;
    findings.push({ line: s.line, quote: clip(s.text), fix: `${best.len} sentences in a row of about ${lengths[best.from]} words: break one into a short line, or join two.` });
  }
  return {
    id: 'rhythm',
    name: 'Sentence rhythm',
    verdict: findings.length ? 'fix' : 'pass',
    says: `Sentence lengths spread ${cv.toFixed(2)} around a mean of ${Math.round(mean)} words (burstiness ${burst.toFixed(2)}): ${findings.length ? 'flat' : 'varied'}.`,
    why,
    findings,
  };
}

const FIRST_HAND =
  /\b(we|i)\s+(tested|tried|measured|built|ran|found|moved|spent|billed|asked|surveyed|interviewed|bought|used|switched|counted|timed|lost|saw|learned|broke|shipped|launched|tracked|compared|checked|paid|called|visited|watched|migrated|benchmarked|analy[sz]ed)\b|\bour\s+(data|test|tests|numbers|survey|customers|clients|users|logs|benchmark|experiment|study|own)\b|\bin our (tests?|experience|data)\b|\bwhen we\b/i;
const shingles = (s: string, n = 5) => {
  const w = words(unmark(s));
  const out = new Set<string>();
  for (let i = 0; i + n <= w.length; i++) out.add(w.slice(i, i + n).join(' '));
  return out;
};
const factsIn = (s: string) => new Set([...(unmark(s).match(/\d[\d,.]*/g) ?? []).map((x) => x.replace(/[,.]$/, '')), ...(unmark(s).match(/(?<=\s)\p{Lu}[\p{L}\d-]+/gu) ?? [])]);

function informationGain(blocks: Block[], sentences: Sentence[], rivals?: string[]): TestResult {
  const why = "Google asks: does the content provide original information, reporting, research or analysis, and substantial value compared with other pages in search results? (Search Central, 'Creating helpful content').";
  const paras = blocks.filter((b) => b.kind === 'para' && countWords(b.text) >= 5);
  if (!paras.length) return { id: 'gain', name: 'Something new', verdict: 'unmeasured', says: 'No paragraphs to read.', why, findings: [] };
  const firstHand = sentences.filter((s) => FIRST_HAND.test(unmark(s.text)));
  if (rivals?.length) {
    const seen = new Set<string>();
    const rivalFacts = new Set<string>();
    for (const r of rivals) {
      for (const g of shingles(r)) seen.add(g);
      for (const f of factsIn(r)) rivalFacts.add(f.toLowerCase());
    }
    const findings: Finding[] = [];
    for (const p of paras) {
      const g = [...shingles(p.text)];
      const shared = g.filter((x) => seen.has(x)).length;
      if (g.length && shared / g.length >= 0.5) findings.push({ line: p.line, quote: clip(p.text), fix: `${Math.round((100 * shared) / g.length)}% of this paragraph is already on the pages that rank: replace it with something they don't have.` });
    }
    const novel = [...new Set(paras.flatMap((p) => [...factsIn(p.text)]))].filter((f) => !rivalFacts.has(f.toLowerCase()));
    const repeated = findings.length / paras.length;
    const fix = repeated >= 0.5 || (!novel.length && !firstHand.length);
    return {
      id: 'gain',
      name: 'Something new',
      verdict: fix ? 'fix' : 'pass',
      says: `${findings.length} of ${paras.length} paragraphs repeat the ${rivals.length} page${rivals.length > 1 ? 's' : ''} that rank; ${novel.length} fact${novel.length === 1 ? '' : 's'} appear only here${novel.length ? ` (${novel.slice(0, 4).join(', ')})` : ''}.`,
      why,
      findings: fix ? findings : [],
    };
  }
  const specific = sentences.filter((s) => /\d/.test(s.text.replace(/\b(19|20)\d{2}\b/g, '')) && !/according to|reports? that|\bper\b/i.test(s.text));
  const ok = firstHand.length > 0 || specific.length >= 2;
  return {
    id: 'gain',
    name: 'Something new',
    verdict: ok ? 'pass' : 'fix',
    says: ok
      ? `${firstHand.length} first-hand line${firstHand.length === 1 ? '' : 's'} and ${specific.length} with numbers of your own. Measured without the pages that rank: give them to compare.`
      : 'If this page vanished, what would the internet lose? Nothing here is first-hand: add what you tested, measured, paid or saw.',
    why,
    findings: [],
  };
}

const TEMPLATE_OPENER =
  /^(in today['’]?s|in the ever|in a world|when it comes to|whether you['’]?re|imagine|let['’]?s|let us|in conclusion|to sum up|ultimately,|overall,|additionally,|furthermore,|moreover,|it['’]?s no secret|have you ever|as we|in this (article|guide|post)|are you looking|look no further|when you think|first and foremost|last but not least|in summary)/i;

function openings(blocks: Block[]): TestResult {
  const why = 'Read only the first sentence of every paragraph, one after another: machine drafts open the same way again and again, and readers feel it at once.';
  const paras = blocks.filter((b) => b.kind === 'para' && b.part !== 'cell');
  const firsts = paras.map((p) => ({ p, s: unmark(sentencesOf(p.text)[0] ?? '') }));
  const firstWord = (s: string) => (words(s)[0] ?? '').toLowerCase();
  const counts = new Map<string, number>();
  for (const f of firsts) counts.set(firstWord(f.s), (counts.get(firstWord(f.s)) ?? 0) + 1);
  const findings: Finding[] = [];
  for (const f of firsts) {
    const w = firstWord(f.s);
    const n = counts.get(w) ?? 0;
    const reasons: string[] = [];
    const template = TEMPLATE_OPENER.exec(f.s)?.[0];
    if (template) reasons.push(`"${template.replace(/[,\s]+$/, '')}" is a stock opener`);
    if (w && paras.length >= 3 && n >= 3 && n / paras.length >= 0.3) reasons.push(`${n} of ${paras.length} paragraphs start with "${w}"`);
    if (reasons.length) findings.push({ line: f.p.line, quote: clip(f.s), fix: `Open differently: ${reasons.join('; ')}.` });
  }
  return {
    id: 'openers',
    name: 'Varied openings',
    verdict: findings.length ? 'fix' : paras.length >= 3 ? 'pass' : 'unmeasured',
    says: findings.length ? `${findings.length} paragraph${findings.length > 1 ? 's' : ''} open the way a template would.` : paras.length >= 3 ? `${paras.length} paragraphs, each opening its own way.` : 'Too few paragraphs to judge openings.',
    why,
    findings,
  };
}

/** A detail that belongs to this subject only: a number, a name, a quote, a link. */
function concrete(sentence: string, subject?: string): boolean {
  const s = unmark(sentence);
  if (/\d/.test(s) || /["“][^"”]{3,}["”]/.test(s) || sentence.includes(LINK)) return true;
  const subj = subject ? new Set(words(subject)) : new Set<string>();
  const tokens = s.split(/\s+/);
  return tokens.some((t, i) => {
    if (i === 0 || /[.!?:]$/.test(tokens[i - 1] ?? '')) return false;
    const w = t.replace(/^[^\p{L}]+|[^\p{L}\d'’-]+$/gu, '');
    if (!/^\p{Lu}[\p{L}\d'’-]+/u.test(w) || w === 'I') return false;
    return !words(w).every((x) => subj.has(x));
  });
}

function swapTest(sentences: Sentence[], subject?: string): TestResult {
  const why = 'Swap the subject for another (Miami for Denver, your product for a rival): if a sentence stays true, it says nothing about this subject. Google asks for first-hand expertise "from having actually used a product or service, or visiting a place".';
  if (subject) {
    const re = new RegExp(`(^|[^\\p{L}])${subject.replace(/[.*+?^${}()|[\]\\]/g, '\\$&')}(?![\\p{L}])`, 'iu');
    const about = sentences.filter((s) => re.test(unmark(s.text)));
    if (!about.length) return { id: 'swap', name: 'Swap test', verdict: 'fix', says: `The page never names ${subject}.`, why, findings: [] };
    const swappable = about.filter((s) => !concrete(s.text, subject));
    const fix = swappable.length / about.length >= 0.5;
    return {
      id: 'swap',
      name: 'Swap test',
      verdict: fix ? 'fix' : 'pass',
      says: `${swappable.length} of ${about.length} sentences about ${subject} would stay true for any other ${subject.split(/\s+/).length > 1 ? 'subject' : 'place or product'}.`,
      why,
      findings: fix ? swappable.map((s) => ({ line: s.line, quote: clip(s.text), fix: `Add what only ${subject} has: a number, a name, a street, a price, a date.` })) : [],
    };
  }
  if (sentences.length < 5) return { id: 'swap', name: 'Swap test', verdict: 'unmeasured', says: 'Give the subject (a city, product or person) to run the swap test.', why, findings: [] };
  const specific = sentences.filter((s) => concrete(s.text)).length;
  const share = specific / sentences.length;
  const fix = share < 0.2;
  return {
    id: 'swap',
    name: 'Swap test',
    verdict: fix ? 'fix' : 'pass',
    says: `${Math.round(share * 100)}% of sentences carry a concrete detail (a number, a name, a quote or a source)${fix ? ': the rest could be about anything' : ''}. Give the subject to run the full swap test.`,
    why,
    findings: fix ? sentences.filter((s) => !concrete(s.text)).slice(0, 3).map((s) => ({ line: s.line, quote: clip(s.text), fix: 'Swap in a detail only this subject has.' })) : [],
  };
}

const WORDY: Array<[string, string]> = [
  ['due to the fact that', 'because'], ['in spite of the fact that', 'although'], ['despite the fact that', 'although'], ['it is important to note that', ''], ["it's important to note that", ''], ['it is worth noting that', ''], ["it's worth noting that", ''],
  ['in order to', 'to'], ['has the ability to', 'can'], ['have the ability to', 'can'], ['is able to', 'can'], ['are able to', 'can'], ['at this point in time', 'now'], ['at the present time', 'now'], ['in the event that', 'if'], ['for the purpose of', 'for'],
  ['with regard to', 'about'], ['in regard to', 'about'], ['with respect to', 'about'], ['a large number of', 'many'], ['a significant number of', 'many'], ['the majority of', 'most'], ['a majority of', 'most'], ['needless to say', ''], ['as a matter of fact', 'in fact'],
  ['in the near future', 'soon'], ['on a daily basis', 'daily'], ['on a regular basis', 'regularly'], ['make a decision', 'decide'], ['take into consideration', 'consider'], ['come to the conclusion', 'conclude'], ['in close proximity to', 'near'],
  ['until such time as', 'until'], ['prior to', 'before'], ['subsequent to', 'after'], ['each and every', 'every'], ['first and foremost', 'first'], ['whether or not', 'whether'], ['very unique', 'unique'], ['end result', 'result'], ['past history', 'history'],
  ['a wide range of', 'many'], ['a wide variety of', 'many'], ['a variety of', 'many'], ['in terms of', ''], ['when it comes to', 'for'], ['the fact that', 'that'], ['in addition to', 'besides'], ['as well as', 'and'], ['at the end of the day', ''], ['for all intents and purposes', ''],
];

function compression(sentences: Sentence[]): TestResult {
  const why = 'Semantic compression: if 30 words can say it in 15, use 15. Shorter sentences are easier to quote in AI answers and faster to read on a phone.';
  const findings: Finding[] = [];
  let saved = 0;
  for (const s of sentences) {
    const lower = unmark(s.text).toLowerCase();
    const taken = quotedSpans(lower); // a quoted bad example is not the page being wordy
    const hits: Array<{ at: number; phrase: string; to: string }> = [];
    for (const [phrase, to] of WORDY) {
      for (let at = lower.indexOf(phrase); at >= 0; at = lower.indexOf(phrase, at + 1)) {
        const end = at + phrase.length;
        if (!/[\p{L}]/u.test(lower[at - 1] ?? ' ') && !/[\p{L}]/u.test(lower[end] ?? ' ') && !taken.some(([a, b]) => at < b && end > a)) {
          taken.push([at, end]);
          hits.push({ at, phrase, to });
        }
      }
    }
    for (const h of hits.sort((a, b) => a.at - b.at)) {
      saved += words(h.phrase).length - words(h.to).length;
      findings.push({ line: s.line, quote: clip(s.text), fix: h.to ? `"${h.phrase}" → "${h.to}"` : `"${h.phrase}" → cut it` });
    }
    if (s.words > 40) findings.push({ line: s.line, quote: clip(s.text), fix: `${s.words} words in one sentence: split it in two.` });
  }
  return {
    id: 'compress',
    name: 'Say it shorter',
    verdict: !sentences.length ? 'unmeasured' : findings.length ? 'fix' : 'pass',
    says: !sentences.length ? 'No sentences to read.' : findings.length ? `${findings.length} thing${findings.length > 1 ? 's' : ''} to cut${saved > 0 ? `, about ${saved} words` : ''}.` : 'Tight: nothing to cut.',
    why,
    findings,
  };
}

const DECISION = /\b(best|top \d*|vs\.?|versus|which|should i|compare|comparison|alternatives?|review|reviews|worth it|or)\b/i;
const PICK = /^(pick|choose|use|buy|get|skip|avoid|start with|go with|try|stick with|switch to|don['’]?t|do not|stay with|keep|book|hire|sign up|install|wait)\b|\b(we recommend|i recommend|our pick|my pick|best for|the winner|go with|our choice|we'd choose|we would choose|is the one to)\b/i;
const REASON = /\b(because|since|so that|which means|that['’]?s why|the reason|thanks to)\b/i;
const CHANGE = /\b(unless|switch to|once you|if you (need|have|want|outgrow|already|run|sell|are)|the exception|would change|only if|until you|instead|move to|upgrade when)\b/i;
const HEDGE = /\b(may|might|could|possibly|perhaps|potentially|generally|typically|arguably|somewhat|it depends|depends on|in some cases|results may vary|various options|several options|to some extent)\b/gi;

function judgement(blocks: Block[], sentences: Sentence[], query?: string): TestResult {
  const why = 'Expert judgement: a real expert says what to do, why, and what would change their mind. Vague, roundabout answers are what readers and raters notice first.';
  const text = sentences.map((s) => unmark(s.text)).join(' ');
  const total = Math.max(1, countWords(text));
  const hedges = text.match(HEDGE)?.length ?? 0;
  const per100 = (hedges * 100) / total;
  const headings = blocks.filter((b) => b.kind === 'heading').map((b) => b.text).join(' ');
  const deciding = DECISION.test(query ?? '') || /\b(best|vs\.?|versus|compared?|alternatives?)\b/i.test(headings);
  const missing: string[] = [];
  if (deciding) {
    if (!sentences.some((s) => PICK.test(unmark(s.text)))) missing.push('no pick: say what to choose');
    if (!REASON.test(text)) missing.push('no reason: say why');
    if (!CHANGE.test(text)) missing.push('no condition: say what would change the answer');
  }
  const hedgy = hedges >= 3 && per100 > 4;
  const findings: Finding[] = hedgy
    ? sentences
        .filter((s) => (unmark(s.text).match(HEDGE)?.length ?? 0) >= 1)
        .slice(0, 5)
        .map((s) => ({ line: s.line, quote: clip(s.text), fix: 'Commit: drop the hedge, or say exactly when it is true.' }))
    : [];
  const fix = missing.length > 0 || hedgy;
  return {
    id: 'judgement',
    name: 'A real call',
    verdict: !sentences.length ? 'unmeasured' : fix ? 'fix' : 'pass',
    says: !sentences.length
      ? 'No sentences to read.'
      : fix
        ? [missing.length ? `A page that helps someone decide, with ${missing.join('; ')}.` : '', hedgy ? `${hedges} hedges in ${total} words.` : ''].filter(Boolean).join(' ')
        : deciding
          ? 'It picks, says why, and says when the answer changes.'
          : `${hedges} hedge${hedges === 1 ? '' : 's'} in ${total} words: it commits.`,
    why,
    findings,
  };
}

const CLAIM = /(?<![\d.,$€£₹])\b(\d+|one|two|three|four|five|six|seven|eight|nine|ten) (in|out of) (?!(19|20)\d\d\b)(\d+|three|four|five|six|seven|eight|nine|ten)\b(?!\s*(seconds?|minutes?|hours?|days?|weeks?|months?|years?|steps?|clicks?)\b)|\d+(\.\d+)?\s?(%|percent\b)|\b\d+(\.\d+)?\s?(x|times)\b|\b\d[\d,.]*\s?(million|billion|trillion)\b|\b(studies|research|experts?|scientists|statistics|data|surveys?|reports?)\s+(show|shows|suggest|suggests|say|says|find|finds|found|agree|prove|proves|indicate|indicates)\b|\baccording to (studies|research|experts|statistics|data)\b|\bit is (estimated|believed|known) that\b/i;
const VAGUE = /\b(studies|research|experts?|scientists|statistics|surveys?)\s+(show|shows|suggest|suggests|say|says|find|finds|found|agree|prove|proves|indicate|indicates)\b|\baccording to (studies|research|experts|statistics|data)\b|\bit is (estimated|believed|known) that\b/i;
/** The brain's own labels: a number marked (Measured) or (Bet) says honestly where it stands. */
const LABELLED = /\((measured|bet)\b[^)]*\)/i;
const SOURCED = /https?:\/\/|\[\^?\d+\]|\(source|\bsource:|according to (the )?\p{Lu}|\b\p{Lu}[\p{L}&.]+(?: \p{Lu}[\p{L}&.]+)* (reports?|found|says|estimates|data shows)\b/u;

function facts(sentences: Sentence[]): TestResult {
  const why = "Google: fact-check AI content by hand before publishing. Its rater guidelines (5.2.3) rate even mildly misleading pages Low, such as clearly exaggerated claims.";
  const findings: Finding[] = [];
  for (const s of sentences) {
    // A short quoted phrase ("3x", "studies show") is a term being talked about, not a claim.
    const t = unmark(s.text).replace(QUOTED, (q) => (words(q).length <= 3 ? '""' : q));
    if (!CLAIM.test(t)) continue;
    const linked = s.text.includes(LINK) || SOURCED.test(t) || LABELLED.test(t);
    if (linked && !(VAGUE.test(t) && !s.text.includes(LINK) && !/https?:\/\//.test(t))) continue;
    findings.push({ line: s.line, quote: clip(s.text), fix: VAGUE.test(t) ? 'Name and link the study, or cut the line.' : 'Link where this number comes from, or cut it.' });
  }
  return {
    id: 'facts',
    name: 'Facts with sources',
    verdict: !sentences.length ? 'unmeasured' : findings.length ? 'fix' : 'pass',
    says: !sentences.length ? 'No sentences to read.' : findings.length ? `${findings.length} claim${findings.length > 1 ? 's' : ''} with no source.` : 'Every number that needs a source has one.',
    why,
    findings,
  };
}

const YEAR = /\b(19|20)\d{2}\b/g;
const normal = (s: string) => unmark(s).toLowerCase().replace(YEAR, 'YEAR').replace(/\s+/g, ' ').trim();

function freshness(blocks: Block[], input: DraftInput): TestResult {
  const why = "Google's own question: \"Are you changing the date of pages to make them seem fresh when the content has not substantially changed?\" Search Engine Journal reports its rater guidelines rate a fake date on old content Low or Lowest.";
  const title = input.title ?? blocks.find((b) => b.kind === 'heading')?.text ?? '';
  const titleYears = title.match(YEAR) ?? [];
  const body = blocks.filter((b) => b.kind === 'para').map((b) => b.text).join(' ');
  if (input.before) {
    const old = blocksOf(input.before);
    const oldSentences = new Set(old.filter((b) => b.kind === 'para').flatMap((b) => sentencesOf(b.text)).map(normal));
    const nowSentences = new Set(blocks.filter((b) => b.kind === 'para').flatMap((b) => sentencesOf(b.text)).map(normal));
    const same = [...nowSentences].filter((s) => oldSentences.has(s)).length;
    const union = new Set([...oldSentences, ...nowSentences]).size || 1;
    const unchanged = same / union;
    const yearsMoved = (input.before.match(YEAR) ?? []).join() !== (input.text.match(YEAR) ?? []).join();
    if (yearsMoved && unchanged >= 0.8) {
      const h = blocks.find((b) => b.kind === 'heading');
      return {
        id: 'fresh',
        name: 'Honest dates',
        verdict: 'fix',
        says: `The year moved, but ${Math.round(unchanged * 100)}% of the sentences are the same as the live page.`,
        why,
        findings: [{ line: h?.line ?? 1, quote: clip(title || input.text.split('\n')[0]!), fix: 'Update what changed this year (prices, picks, screenshots, numbers) before changing the date, or keep the old date.' }],
      };
    }
  }
  const unbacked = titleYears.filter((y) => !body.includes(y));
  if (unbacked.length) {
    const h = blocks.find((b) => b.kind === 'heading');
    return {
      id: 'fresh',
      name: 'Honest dates',
      verdict: 'fix',
      says: `The title says ${unbacked.join(', ')}, but nothing on the page is dated ${unbacked.join(', ')}.`,
      why,
      findings: [{ line: h?.line ?? 1, quote: clip(title), fix: `Show what is new in ${unbacked[0]} (a price, a test, a change), or drop the year from the title.` }],
    };
  }
  return { id: 'fresh', name: 'Honest dates', verdict: 'pass', says: titleYears.length ? `The ${titleYears.join(', ')} in the title is backed by the page.` : input.before ? 'A real update: the sentences changed, not just the date.' : 'Nothing on the page claims a year.', why, findings: [] };
}

function passages(blocks: Block[]): TestResult {
  const why = "AI answers quote a passage without the heading above it (Google's AI Mode fans one question out into many searches and pulls passages for each). Each section must name its own subject and stay short enough to quote.";
  const findings: Finding[] = [];
  let since = 0;
  let headings = 0;
  let total = 0;
  blocks.forEach((b, i) => {
    if (b.kind === 'heading') {
      since = 0;
      headings++;
      const next = blocks[i + 1];
      const first = next?.kind === 'para' ? unmark(sentencesOf(next.text)[0] ?? '') : '';
      if (/^(it|this|that|they|these|those|its|their|here|he|she)\b/i.test(first)) findings.push({ line: next!.line, quote: clip(first), fix: `Name the subject ("${clip(b.text, 40)}") instead of "${first.split(/\s+/)[0]}": a quote of this section loses the heading.` });
      return;
    }
    if (b.part === 'cell') return; // a table row is its own unit; a long table needs no extra heading
    const n = countWords(b.text);
    since += n;
    total += n;
    if (since > 350) {
      findings.push({ line: b.line, quote: clip(b.text, 60), fix: `${since} words since the last heading: add a heading that says what this part answers.` });
      since = 0;
    }
  });
  return {
    id: 'passages',
    name: 'Sections stand alone',
    verdict: findings.length ? 'fix' : headings || total <= 350 ? 'pass' : 'unmeasured',
    says: findings.length ? `${findings.length} section${findings.length > 1 ? 's' : ''} won't make sense when quoted alone.` : headings ? `${headings} heading${headings > 1 ? 's' : ''}; every section names its subject.` : 'Short enough to read as one passage.',
    why,
    findings,
  };
}

const TELLS = [...new Set([...AI_TELLS, ...EMPTY_WORDS, 'it is important to note', 'it is worth noting', 'digital landscape', 'in the realm of', 'a testament to', 'ever-evolving', 'fast-paced', 'tapestry', 'delve', 'delves', 'delving', 'navigating the', 'pivotal', 'crucial role', 'plays a vital role', 'foster', 'bustling', 'vibrant', 'meticulous', 'meticulously', 'intricate', 'boasts', 'nestled'])].sort((a, b) => b.length - a.length);

function tells(sentences: Sentence[]): TestResult {
  const why = 'Phrases people now read as machine-made. One is a slip; several and the reader stops trusting the page.';
  const findings: Finding[] = [];
  for (const s of sentences) {
    const lower = unmark(s.text).toLowerCase().replace(/’/g, "'");
    // A phrase in quotation marks is someone else's words (a source, a bad example), not the page's own voice.
    const taken = quotedSpans(lower);
    for (const t of TELLS) {
      const at = lower.indexOf(t);
      if (at < 0 || /[\p{L}]/u.test(lower[at - 1] ?? ' ') || /[\p{L}]/u.test(lower[at + t.length] ?? ' ')) continue;
      if (taken.some(([a, b]) => at < b && at + t.length > a)) continue;
      taken.push([at, at + t.length]);
      findings.push({ line: s.line, quote: clip(s.text), fix: `Cut "${t}": say the plain thing instead.` });
    }
  }
  return {
    id: 'tells',
    name: 'Machine phrases',
    verdict: !sentences.length ? 'unmeasured' : findings.length ? 'fix' : 'pass',
    says: !sentences.length ? 'No sentences to read.' : findings.length ? `${findings.length} machine phrase${findings.length > 1 ? 's' : ''}.` : 'None of the usual machine phrases.',
    why,
    findings,
  };
}

// ---- the report -----------------------------------------------------------------------------------------------------

export function checkDraft(input: DraftInput): DraftReport {
  const blocks = blocksOf(input.text);
  const sentences: Sentence[] = [];
  blocks.forEach((b, i) => {
    if (b.kind !== 'para') return;
    const parts = sentencesOf(b.text);
    const listed = b.part === 'cell' || (b.part === 'item' && parts.length === 1);
    parts.forEach((text, j) => sentences.push({ text, line: b.line, para: i, first: j === 0, words: countWords(text), listed }));
  });
  const tests: TestResult[] = [
    answerFirst(blocks, input.query),
    rhythm(sentences),
    informationGain(blocks, sentences, input.rivals),
    openings(blocks),
    swapTest(sentences, input.subject),
    compression(sentences),
    judgement(blocks, sentences, input.query),
    facts(sentences),
    freshness(blocks, input),
    passages(blocks),
    tells(sentences),
  ];
  const failed = tests.filter((t) => t.verdict === 'fix');
  const measured = tests.filter((t) => t.verdict !== 'unmeasured');
  const unmeasured = tests.length - measured.length;
  const summary = failed.length
    ? [`Fix ${failed.length} of ${measured.length} tests: ${failed.map((t) => t.name.toLowerCase()).join(', ')}.`, ...failed.map((t) => `- ${t.name}: ${t.says}`)].join('\n')
    : `Ready: all ${measured.length} tests that could run pass${unmeasured ? ` (${unmeasured} couldn't judge this draft)` : ''}.`;
  return { verdict: failed.length ? 'fix' : 'ready', words: sentences.reduce((a, s) => a + s.words, 0), tests, summary };
}
