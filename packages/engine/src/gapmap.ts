import { createHash } from 'node:crypto';
import { closeSync, openSync, readSync, statSync } from 'node:fs';
import { orElse } from './fellback';
import { canBeNamed, customerKey, pageKey, rootsOf } from './gapwords';
import type { Suggester } from './suggest';

/**
 * How many websites have made a page for a search, for any search, read on your own computer.
 *
 * A page's address is the search its owner hoped for: /best-crm-for-dentists. We read the addresses of a whole crawl of the
 * public web (2.4 billion), brought every wording of one page together (gapwords.ts), and counted websites. What came out is
 * one small file: 10 million pages that three websites or more have made. A search that isn't in it has two at the most.
 *
 * The file keeps no words. Each page is the first bits of a hash, sorted, as the step from the one before, with its count beside
 * it; `start` says where each block of about 256 begins, so an answer reads one block. A page that isn't there is taken for one
 * that is about once in eight hundred times, and then the number is too high, never too low.
 */
export interface WebMap {
  crawl: string;
  /** addresses read */
  read: number;
  /** pages in it, and how many bits of the hash each keeps */
  pages: number;
  bits: number;
  /** where each block begins, and the block itself */
  start: Uint32Array;
  block: (b: number) => Uint8Array;
}

/** Counts on four bits: a page stands on its step, and is said as "at least this many". */
export const STEPS = [3, 4, 5, 6, 7, 8, 10, 13, 17, 25, 40, 70, 120, 250, 600, 1500] as const;
export const stepOf = (n: number): number => {
  let i = STEPS.length - 1;
  while (i > 0 && STEPS[i]! > n) i--;
  return i;
};
/** Fewer websites than this aren't in the file. */
export const LEAST = STEPS[0];

const MAGIC = 'RTMAP2\n';
const BLOCK = 256;
/** The first `bits` bits of a page's hash. 48 at the most, so it is a whole number to JavaScript. */
export const placeOf = (key: string, bits: number): number => Math.floor(createHash('md5').update(key).digest().readUIntBE(0, 6) / 2 ** (48 - bits));
const blocksIn = (pages: number): number => Math.max(1, 2 ** Math.round(Math.log2(pages / BLOCK)));

/** Pages must come sorted by place, each once. */
export function writeMap(m: { crawl: string; read: number; bits: number; places: ArrayLike<number>; steps: ArrayLike<number> }): Uint8Array {
  const pages = m.places.length;
  const blocks = blocksIn(pages);
  const wide = 2 ** m.bits / blocks;
  const head = new TextEncoder().encode(`${MAGIC}${JSON.stringify({ crawl: m.crawl, read: m.read, pages, bits: m.bits })}\n`);
  const start = new Uint32Array(blocks + 1);
  let body = new Uint8Array(pages * 3 + 16);
  let at = 0;
  let k = 0;
  for (let b = 0; b < blocks; b++) {
    start[b] = at;
    let last = b * wide;
    for (; k < pages && m.places[k]! < (b + 1) * wide; k++) {
      let x = (m.places[k]! - last) * 16 + m.steps[k]!;
      last = m.places[k]!;
      if (at + 8 > body.length) body = grown(body);
      for (; x > 127; x = Math.floor(x / 128)) body[at++] = (x % 128) | 128;
      body[at++] = x;
    }
  }
  start[blocks] = at;
  // Only how long each block is: two bytes, so the file stays small.
  const long = new Uint8Array(blocks * 2);
  for (let b = 0; b < blocks; b++) new DataView(long.buffer).setUint16(b * 2, start[b + 1]! - start[b]!, true);
  const out = new Uint8Array(head.length + long.length + at);
  out.set(head);
  out.set(long, head.length);
  out.set(body.subarray(0, at), head.length + long.length);
  return out;
}
const grown = (b: Uint8Array): Uint8Array<ArrayBuffer> => {
  const more = new Uint8Array(b.length * 2);
  more.set(b);
  return more;
};

function headOf(file: Uint8Array): { head: Pick<WebMap, 'crawl' | 'read' | 'pages' | 'bits'>; at: number } {
  const text = new TextDecoder();
  if (text.decode(file.subarray(0, MAGIC.length)) !== MAGIC) throw new Error('This is not a map.');
  const end = file.indexOf(10, MAGIC.length);
  return { head: JSON.parse(text.decode(file.subarray(MAGIC.length, end))) as Pick<WebMap, 'crawl' | 'read' | 'pages' | 'bits'>, at: end + 1 };
}
function startsOf(long: Uint8Array): Uint32Array {
  const start = new Uint32Array(long.length / 2 + 1);
  for (let b = 0; b + 1 < start.length; b++) start[b + 1] = start[b]! + long[b * 2]! + long[b * 2 + 1]! * 256;
  return start;
}
const whole = (start: Uint32Array, bytes: number) => {
  if (start.at(-1) !== bytes) throw new Error('The map is cut off. Fetch it again.');
};

/** A map that is in memory. */
export function readMap(file: Uint8Array): WebMap {
  const { head, at } = headOf(file);
  const body = at + blocksIn(head.pages) * 2;
  if (file.length < body) throw new Error('The map is cut off. Fetch it again.');
  const start = startsOf(file.subarray(at, body));
  whole(start, file.length - body);
  return { ...head, start, block: (b) => file.subarray(body + start[b]!, body + start[b + 1]!) };
}

/** A map on the disk: only its list of blocks is read, then one block of half a kilobyte for each question. */
export function openMap(path: string): WebMap & { close: () => void } {
  const fd = openSync(path, 'r');
  try {
    const part = (from: number, long: number): Uint8Array => {
      const b = new Uint8Array(long);
      let got = 0;
      while (got < long) {
        const n = readSync(fd, b, got, long - got, from + got);
        if (!n) throw new Error('The map is cut off. Fetch it again.');
        got += n;
      }
      return b;
    };
    const size = statSync(path).size;
    const { head, at } = headOf(part(0, Math.min(size, 512)));
    const body = at + blocksIn(head.pages) * 2;
    const start = startsOf(part(at, body - at));
    whole(start, size - body);
    return { ...head, start, block: (b) => part(body + start[b]!, start[b + 1]! - start[b]!), close: () => closeSync(fd) };
  } catch (e) {
    closeSync(fd);
    throw e;
  }
}

/** What stands beside a key, or null when it isn't there. */
function find(m: WebMap, key: string): number | null {
  const place = placeOf(key, m.bits);
  const wide = 2 ** m.bits / (m.start.length - 1);
  const b = Math.floor(place / wide);
  const block = m.block(b);
  let last = b * wide;
  for (let p = 0; p < block.length; ) {
    let x = 0;
    for (let by = 1; ; by *= 128) {
      const v = block[p++]!;
      x += (v & 127) * by;
      if (v < 128) break;
    }
    last += Math.floor(x / 16);
    if (last === place) return STEPS[x % 16]!;
    if (last > place) return null;
  }
  return null;
}

/** A word of the map: pages with a word it never met weren't counted, so nothing is said about them. */
export const wordKey = (root: string): string => `=${root}`;

/**
 * How many websites have made this page, in any wording: 0 means two at the most, any other number "at least this many".
 * null when the map can't know: a word it never met, or so many words that hardly any address has them all, and a zero would
 * say nothing about the search.
 */
export function websitesWith(m: WebMap, search: string): number | null {
  const roots = rootsOf(search);
  const key = pageKey(search);
  if (!key.length || key.length > (/ for /i.test(search) ? 5 : 4)) return null;
  const n = find(m, key.join(' '));
  if (n !== null) return n;
  return roots.every((r) => r === 'app' || find(m, wordKey(r)) !== null) ? 0 : null;
}

/** 0 → "0–2", 3 → "3", 40 → "40+": said the way it is known. */
export const saidCount = (n: number | null): string => (n === null ? '?' : n === 0 ? `0–${LEAST - 1}` : n < 8 ? String(n) : `${n.toLocaleString('en-US')}+`);

/**
 * What people type after the thing you sell. Google's box is asked the way a person types: "meal planner for", then "for a",
 * "for b"… The sooner it names a search, the more people type it. Held against Google's own numbers for the US (studies/):
 * named before any letter, 86 of 100 are searched; at its first letter, 58; only when it is typed out whole, 25; never finished, 2.
 */
export interface Typed {
  search: string;
  /** 3: named before a letter was typed. 2: named at its first letter. 1: later than that. 0: never. null: the box didn't say. */
  often: Often;
}
export type Often = 0 | 1 | 2 | 3 | null;
const JOINS = ['with', 'without', 'that'];
/** The questions for one thing, the most telling first. */
export const questionsFor = (thing: string): string[] => ['', ...'abcdefghijklmnopqrstuvwxyz'].map((l) => `${thing} for ${l}`.trimEnd()).concat(JOINS.map((j) => `${thing} ${j}`));

/** One search, asked the same way: before its last part, at that part's first letter, then whole. Stops at the first yes. */
export function stepsOf(search: string): Array<{ ask: string; often: 1 | 2 | 3 }> {
  const s = search.toLowerCase().replace(/\s+/g, ' ').trim();
  const cut = / for (?=[^ ])(?!.* for )/.exec(s)?.index;
  const at = cut === undefined ? s.lastIndexOf(' ') : cut + 4;
  if (at < 1) return [{ ask: s, often: 1 }];
  return [{ ask: s.slice(0, at), often: 3 }, { ask: s.slice(0, at + 2), often: 2 }, { ask: s, often: 1 }];
}

/** Every search the box named, once for each page it would take, the most typed first. */
export function whatIsTyped(thing: string, answers: ReadonlyMap<string, string[]>): Typed[] {
  const own = pageKey(thing).join(' ');
  const seen = new Map<string, { search: string; often: 1 | 2 | 3; first: boolean; at: number }>();
  for (const q of questionsFor(thing)) {
    // "With" and "without" are typed words themselves, so what follows them is typed less than what follows a bare "for".
    const typed = q === `${thing} for` ? 3 : 2;
    const joined = q.slice(thing.length + 1).split(' ')[0]!;
    let first = true;
    for (const said of answers.get(q) ?? []) {
      const search = said.toLowerCase().replace(/[^\p{L}\p{N}'’&+#-]+/gu, ' ').trim();
      const key = pageKey(search).join(' ');
      if (!key || key === own || !startsWith(search, thing) || !worthAPage(search)) continue;
      // Asked for "crm for x", it may answer "crm force": typed by some, and not what was asked.
      const asked = search.split(' ').includes(joined);
      const had = seen.get(key);
      if (!had) seen.set(key, { search, often: asked ? typed : 1, first: first && asked, at: seen.size });
      // The plainest way of saying it stands for the others: "for contractors", not "for contractors free".
      else if (asked && search.length < had.search.length) had.search = search;
      if (asked) first = false;
    }
  }
  return [...seen.values()].sort((a, b) => b.often - a.often || Number(b.first) - Number(a.first) || a.at - b.at).map(({ search, often }) => ({ search, often }));
}

/** "Free invoice app for vets" is about an invoicing app; "zoho invoice app" and "meal plan" (asked for a planner) aren't. */
function startsWith(search: string, thing: string): boolean {
  const does = (w: string) => /(?:er|or)s?$/.test(w);
  const words = search.split(' ');
  while (words.length && !rootsOf(words[0]!).length) words.shift();
  return thing.toLowerCase().split(/\s+/).every((t, i) => {
    const w = words[i] ?? '';
    return w === t || (does(w) === does(t) && rootsOf(w).join() === rootsOf(t).join());
  });
}

/** Where they look for it, or that it should cost nothing: said by many, and no page of its own. */
const ASIDE = new Set('reddit quora youtube facebook tiktok amazon download downloads crack cracked apk mod sale near nearby me pdf wiki wikipedia meaning definition login price prices cost review reviews'.split(' '));
/** What they hold in their hand says nothing about who they are. */
const DEVICE = new Set(rootsOf('iphone ipad ios android windows mac macbook macos laptop pc desktop computer phone tablet mobile chromebook linux apple samsung galaxy watch'));
function worthAPage(search: string): boolean {
  if (search.split(' ').some((w) => ASIDE.has(w))) return false;
  const who = / for (.+)$/.exec(search)?.[1];
  if (who === undefined) return true;
  const roots = rootsOf(who);
  return !roots.every((r) => DEVICE.has(r)) && canBeNamed(customerKey(roots) || roots.join(' '));
}

/** Did the box name this very search, in whatever wording? */
export const isTyped = (search: string, finished: string[]): boolean => {
  const key = pageKey(search).join(' ');
  return Boolean(key) && finished.some((f) => pageKey(f).join(' ') === key);
};

type Step = (question: string, at: number, of: number) => void;
/** What people type about a thing, asked of Google's box one question after the other. null when the box doesn't answer. */
export async function askTyped(thing: string, suggest: Suggester, step: Step = () => {}): Promise<Typed[] | null> {
  const got = new Map<string, string[]>();
  const all = questionsFor(thing);
  for (const [i, q] of all.entries()) {
    step(q, i + 1, all.length);
    const list = await suggest(q, 'google').catch(orElse(null, '[gaps] asking Google’s box', q));
    if (list) got.set(q, list);
  }
  return got.size < all.length / 2 ? null : whatIsTyped(thing, got);
}

/** Does anybody type these? Each is asked as a person types it, and the asking stops at the first yes. null as above. */
export async function checkTyped(searches: string[], suggest: Suggester, step: Step = () => {}): Promise<Typed[] | null> {
  const out: Typed[] = [];
  for (const [i, search] of searches.entries()) {
    step(search, i + 1, searches.length);
    let often: Often = 0;
    for (const s of stepsOf(search)) {
      const got = await suggest(s.ask, 'google').catch(orElse(null, '[gaps] asking Google’s box', s.ask));
      if (got && isTyped(search, got)) {
        often = s.often;
        break;
      }
      if (!got) often = null;
    }
    out.push({ search, often });
  }
  return out.filter((t) => t.often === null).length > out.length / 2 ? null : out;
}

/** Under this many, the page is there to be won: Google's own first ten hold about two made for it (studies/gaps). Over it, four or five. */
export const FEW = 10;

export interface Gap extends Typed {
  /** websites that have made it: see `websitesWith` */
  sites: number | null;
  /** narrower ways it is typed, that the same page should answer */
  also?: string[];
}
export interface Gaps {
  /** typed, and made by few: the most typed first */
  open: Gap[];
  /** typed, and made by many */
  crowded: Gap[];
  /** typed, and not counted: a word the map never met, or too many of them */
  unknown: Gap[];
  /** Google's box never finishes it: two in a hundred of these are searched at all */
  untyped: Gap[];
}

/**
 * What people type, next to how many websites have made that page. Customers you have a page for already are left out. `fold`
 * puts "for a 6 month old baby" under "for a baby" when both are open: one page answers both.
 */
export function gapsOf(m: WebMap, typed: Typed[], opts: { has?: string[]; fold?: boolean } = {}): Gaps {
  const has = opts.has ?? [];
  const mine = new Set(has.map((h) => customerKey(rootsOf(h))).filter(Boolean));
  const all = typed
    .filter((t) => !mine.has(customerKey(rootsOf(/ for (.+)$/.exec(t.search)?.[1] ?? ''))))
    .map((t): Gap => ({ ...t, sites: websitesWith(m, t.search) }));
  const said = all.filter((g) => g.often !== 0);
  const often = (g: Gap) => g.often ?? 0;
  // Typed as often, the one a few have made is searched more than the one nobody has (61 of 100 against 43): somebody saw the need.
  const open = said.filter((g) => g.sites !== null && g.sites < FEW).sort((a, b) => often(b) - often(a) || Number(b.sites! > 0) - Number(a.sites! > 0));
  return {
    open: opts.fold ? folded(open) : open,
    crowded: said.filter((g) => g.sites !== null && g.sites >= FEW).sort((a, b) => often(b) - often(a) || a.sites! - b.sites!),
    unknown: said.filter((g) => g.sites === null),
    untyped: all.filter((g) => g.often === 0),
  };
}

function folded(list: Gap[]): Gap[] {
  const out: Array<{ g: Gap; key: string[] }> = [];
  // The shortest first, so the wide page is there when a narrow one looks for it; the order they came in stays.
  const wide = new Map(list.map((g) => [g, pageKey(g.search)] as const));
  const tops = [...wide].sort((a, b) => a[1].length - b[1].length);
  for (const [g, key] of tops) {
    const under = out.find((o) => o.key.every((w) => key.includes(w)));
    if (under) (under.g.also ??= []).push(g.search);
    else out.push({ g, key });
  }
  const kept = new Set(out.map((o) => o.g));
  return list.filter((g) => kept.has(g));
}

/** The customer a page is for, from its address: "/for/dentists" and "/invoicing-app-for-dentists" are for dentists. */
export function customerIn(url: string): string | null {
  const path = decodeURIComponent(URL.canParse(url) ? new URL(url).pathname : url).toLowerCase();
  const said = /(?:^|[-_/])for[-_/]([a-z0-9-]+?)\/?$/.exec(path)?.[1] ?? /\/(?:industries|industry|solutions|use-cases|who-its-for)\/([a-z0-9-]+?)\/?$/.exec(path)?.[1];
  return said ? said.replace(/-/g, ' ') : null;
}

/** The newest map, where it is kept, and what it must be. */
export const LATEST_MAP = { file: 'web-2026-12.map', url: 'https://github.com/ranktape/seo-brain/releases/download/map-2026-12/web-2026-12.map', bytes: 24_018_866, sha256: '8a092c2e84acc88fd7ced3b049bd1b0c06ed2c8d8f6bd890e2310fe75a0fbbc4' };
