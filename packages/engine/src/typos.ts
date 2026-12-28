import { compactName, words } from './text';

/**
 * How people really get a name wrong. Not every possible typo: the ones that happen.
 * Dropped letters, swapped letters, spelling by sound, spaces, and number words written as numbers.
 */
export interface Variant {
  text: string;
  how: string;
  /** 0-1: rough likelihood, used only to pick which ones to test first */
  likely: number;
}

const NEAR: Record<string, string> = {
  q: 'wa', w: 'qes', e: 'wrd', r: 'etf', t: 'ryg', y: 'tuh', u: 'yij', i: 'uok', o: 'ipl', p: 'ol',
  a: 'qsz', s: 'adw', d: 'sfe', f: 'dgr', g: 'fht', h: 'gjy', j: 'hku', k: 'jli', l: 'kop',
  z: 'asx', x: 'zcs', c: 'xvd', v: 'cbf', b: 'vng', n: 'bmh', m: 'nj',
};

/** Spelling by sound: what someone who only heard the name would type. */
const SOUNDS: Array<[RegExp, string, string]> = [
  [/ph/g, 'f', 'spelled by sound'],
  [/f/g, 'ph', 'spelled by sound'],
  [/ck/g, 'k', 'spelled by sound'],
  [/c(?=[aou])/g, 'k', 'spelled by sound'],
  [/k/g, 'c', 'spelled by sound'],
  [/qu/g, 'kw', 'spelled by sound'],
  [/x/g, 'ks', 'spelled by sound'],
  [/ee/g, 'ea', 'spelled by sound'],
  [/ea/g, 'ee', 'spelled by sound'],
  [/ie$/g, 'y', 'spelled by sound'],
  [/y$/g, 'ie', 'spelled by sound'],
  [/i(?=[^aeiou]+$)/g, 'y', 'spelled by sound'],
  [/en$/g, 'on', 'vowel heard differently'],
  [/en$/g, 'an', 'vowel heard differently'],
  [/an$/g, 'en', 'vowel heard differently'],
  [/on$/g, 'en', 'vowel heard differently'],
  [/er$/g, 'or', 'vowel heard differently'],
  [/or$/g, 'er', 'vowel heard differently'],
  [/ly$/g, 'li', 'trendy ending undone'],
  [/ify$/g, 'efy', 'spelled by sound'],
  [/s$/g, 'z', 'spelled by sound'],
  [/z$/g, 's', 'spelled by sound'],
];

const NUMBER_WORDS: Record<string, string> = { one: '1', two: '2', three: '3', four: '4', five: '5', six: '6', seven: '7', eight: '8', nine: '9', ten: '10', eleven: '11', twelve: '12', twenty: '20', hundred: '100' };
const DIGIT_WORDS = Object.fromEntries(Object.entries(NUMBER_WORDS).map(([w, d]) => [d, w]));

/** Common short words, to see where a name splits into two ("clipten" → "clip ten"). */
const COMMON = new Set(
  'air app ask bank base bit blue book box buy cal call card care cart cash chat clip cloud code coin cool copy cut data day deal desk dev doc dot easy edit email fast file find fit flow form free fun gen get go good grow hub idea in info jet just key kit lab land last lead learn life lift light line link list live local log look loop mail make map mark market meet mind mint more my name net new next note now one open pad page paste path pay pen pick pin pixel plan play plus pod post pro push quick read real rent rev ring road run safe sale save scan seo send shop show sign site sky slot smart snap social soft spot stack star start store sum super swift sync tab tag talk task team tech ten test text time tip tool top track trip true type up view wall way web well wise word work write zen zip'.split(' '),
);

function splits(name: string, written: string): string[] {
  const out = new Set<string>();
  const camel = written.replace(/([a-z])([A-Z])/g, '$1 $2').toLowerCase();
  if (camel.includes(' ')) out.add(camel);
  for (let i = 2; i <= name.length - 2; i++) {
    const a = name.slice(0, i);
    const b = name.slice(i);
    if (COMMON.has(a) && (COMMON.has(b) || NUMBER_WORDS[b])) out.add(`${a} ${b}`);
  }
  return [...out];
}

export function spellingVariants(written: string, limit = 30): Variant[] {
  const name = compactName(written);
  const found = new Map<string, Variant>();
  const add = (text: string, how: string, likely: number) => {
    const t = text.trim().toLowerCase();
    if (!t || t === name || t.length < 3) return;
    const had = found.get(t);
    if (!had || had.likely < likely) found.set(t, { text: t, how, likely });
  };
  if (name.length < 3) return [];

  // Words and numbers: "clipten" → "clip ten", "clip-ten", "clip10", "clipten10".
  for (const s of splits(name, written)) {
    add(s, 'written as two words', 0.9);
    add(s.replace(' ', '-'), 'written with a hyphen', 0.55);
    const [a, b] = s.split(' ') as [string, string];
    if (NUMBER_WORDS[b]) {
      add(a + NUMBER_WORDS[b], 'number written as a digit', 0.85);
      add(`${a} ${NUMBER_WORDS[b]}`, 'number written as a digit', 0.8);
      add(name + NUMBER_WORDS[b], 'name and the number together', 0.72);
    }
    if (DIGIT_WORDS[b]) add(a + DIGIT_WORDS[b], 'digit written as a word', 0.8);
  }
  const trailing = /^(.*?)(\d+)$/.exec(name);
  if (trailing && DIGIT_WORDS[trailing[2]!]) add(trailing[1]! + DIGIT_WORDS[trailing[2]!], 'digit written as a word', 0.8);

  // A letter left out. Most often one of two consonants side by side ("clipten" → "clipen", "cliten"),
  // because the word still sounds right. Dropping a vowel rarely does.
  const isVowel = (c: string | undefined) => c !== undefined && 'aeiouy'.includes(c);
  for (let i = 0; i < name.length; i++) {
    const ch = name[i]!;
    const prev = name[i - 1];
    const next = name[i + 1];
    const doubled = prev === ch;
    const vowel = isVowel(ch);
    const cluster = !vowel && ((prev !== undefined && !isVowel(prev)) || (next !== undefined && !isVowel(next)));
    let likely = i === 0 ? 0.15 : doubled ? 0.85 : cluster ? 0.78 : vowel ? 0.4 : 0.5;
    if (i === name.length - 1) likely -= 0.1;
    add(name.slice(0, i) + name.slice(i + 1), doubled ? 'double letter written once' : 'a letter left out', likely);
  }
  // Two letters swapped.
  for (let i = 0; i < name.length - 1; i++) {
    if (name[i] === name[i + 1]) continue;
    add(name.slice(0, i) + name[i + 1] + name[i] + name.slice(i + 2), 'two letters swapped', i === 0 ? 0.25 : 0.5);
  }
  // Spelled by sound.
  for (const [from, to, how] of SOUNDS) {
    if (from.test(name)) add(name.replace(from, to), how, 0.7);
    from.lastIndex = 0;
  }
  // A letter doubled.
  for (let i = 1; i < name.length; i++) {
    const ch = name[i]!;
    if ('aeiou'.includes(ch) || ch === name[i - 1] || ch === name[i + 1]) continue;
    add(name.slice(0, i) + ch + name.slice(i), 'a letter typed twice', 0.3);
  }
  // Fingers next to the right key.
  for (let i = 1; i < name.length; i++) {
    const near = NEAR[name[i]!];
    if (near) for (const k of near.slice(0, 2)) add(name.slice(0, i) + k + name.slice(i + 1), 'a nearby key', 0.22);
  }
  if (!name.endsWith('s')) add(name + 's', 'written as a plural', 0.4);

  return [...found.values()].sort((a, b) => b.likely - a.likely).slice(0, limit);
}

/** Is the name itself hard? 0 easy, 100 hard. With reasons a person would recognise. */
export function spellRisk(written: string): { risk: number; notes: string[] } {
  const name = compactName(written);
  const notes: string[] = [];
  let risk = 0;
  if (name.length >= 11) {
    risk += 20;
    notes.push(`${name.length} letters is long to type from memory.`);
  }
  if (/\d/.test(name)) {
    risk += 15;
    notes.push('Numbers get written as words, and words as numbers.');
  }
  for (const [w] of Object.entries(NUMBER_WORDS)) {
    if (name.length > w.length && name.endsWith(w)) {
      risk += 20;
      notes.push(`It ends in "${w}", which people may type as "${NUMBER_WORDS[w]}".`);
      break;
    }
  }
  if (/(ph|ck|qu|x|y$|ie$|ee|ea|ou|ei|ie)/.test(name)) {
    risk += 15;
    notes.push('Someone who only heard it could spell it more than one way.');
  }
  if (/(.)\1/.test(name)) {
    risk += 10;
    notes.push('A double letter is easy to write once.');
  }
  if (/[bcdfghjklmnpqrstvwxz]{4,}/.test(name)) {
    risk += 15;
    notes.push('Several consonants in a row are hard to say and to type.');
  }
  if (splits(name, written).length) {
    risk += 15;
    notes.push(`It reads as two words, so people may add a space: "${splits(name, written)[0]}".`);
  }
  if (words(written).length > 1) {
    risk += 10;
    notes.push('A name in several words gets typed with and without spaces.');
  }
  return { risk: Math.min(100, risk), notes };
}
