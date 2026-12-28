/** Words: splitting, counting, and telling meaningful phrases from filler. */
export const STOP = new Set(
  'a an and are as at be been but by can could did do does done for from get got had has have he her here him his how i if in into is it its just me more most my no not now of on one only or our out over own she so some such than that the their them then there these they this those to too up us very was we were what when where which while who whom why will with would you your yours yourself about after again all also am any because before being below between both down during each few further once other same should under until off above against nor per via vs etc'.split(
    ' ',
  ),
);

export function words(text: string): string[] {
  return (text.toLowerCase().match(/[\p{L}\p{N}][\p{L}\p{N}'’-]*/gu) ?? []).map((w) => w.replace(/['’]s$/, '').replace(/^-+|-+$/g, ''));
}

export function compactName(s: string): string {
  return s.toLowerCase().replace(/[^\p{L}\p{N}]/gu, '');
}

/**
 * Does this search really mention the name? "cliptent limited" contains the letters of "clipten"
 * but it's a different word, so whole words only.
 */
export function mentionsName(suggestion: string, name: string): boolean {
  const compact = compactName(name);
  const typed = suggestion.toLowerCase().split(/\s+/);
  const bare = (t: string) => t.replace(/[^\p{L}\p{N}]/gu, '');
  const tokens = typed.map((t) => bare(t.replace(/\.[a-z]{2,}$/, '')));
  // Some names end like an address: "cal.com" typed whole is Cal.com, not "cal".
  if (tokens.includes(compact) || typed.some((t) => bare(t) === compact)) return true;
  const parts = words(name);
  if (parts.length < 2) return false;
  for (let i = 0; i + parts.length <= tokens.length; i++) {
    if (parts.every((p, j) => tokens[i + j] === p)) return true;
  }
  return false;
}

/** Phrases of 1 to `max` words that don't start or end on a filler word. */
export function phrases(text: string, max = 3): string[] {
  const out: string[] = [];
  for (const chunk of text.split(/[.,;:!?()|/–—\n·•]+/)) {
    const w = words(chunk);
    for (let n = 1; n <= max; n++) {
      for (let i = 0; i + n <= w.length; i++) {
        const gram = w.slice(i, i + n);
        if (STOP.has(gram[0]!) || STOP.has(gram[n - 1]!)) continue;
        if (n === 1 && gram[0]!.length < 4) continue;
        if (gram.every((g) => /^\d+$/.test(g))) continue;
        out.push(gram.join(' '));
      }
    }
  }
  return out;
}

export function count<T>(items: Iterable<T>): Map<T, number> {
  const m = new Map<T, number>();
  for (const i of items) m.set(i, (m.get(i) ?? 0) + 1);
  return m;
}

function syllables(word: string): number {
  const w = word.toLowerCase().replace(/[^a-z]/g, '');
  if (w.length <= 3) return 1;
  const groups = w.replace(/(?:[^laeiouy]es|ed|[^laeiouy]e)$/, '').replace(/^y/, '').match(/[aeiouy]{1,2}/g);
  return Math.max(1, groups?.length ?? 1);
}

/** Flesch reading ease, kept to 0-100. Higher is easier. Only meaningful for English. */
export function readingEase(text: string): number {
  const w = words(text);
  if (w.length < 4) return 100;
  const sentences = Math.max(1, (text.match(/[.!?]+(\s|$)/g) ?? []).length || 1);
  const syl = w.reduce((a, x) => a + syllables(x), 0);
  return Math.max(0, Math.min(100, Math.round(206.835 - 1.015 * (w.length / sentences) - 84.6 * (syl / w.length))));
}

/** Words that sound impressive and tell a stranger nothing. */
export const EMPTY_WORDS = [
  'empower', 'empowers', 'empowering', 'revolutionize', 'revolutionary', 'revolutionizing', 'seamless', 'seamlessly', 'cutting-edge', 'next-gen', 'next-generation', 'world-class', 'best-in-class', 'game-changing', 'game-changer', 'unlock', 'unleash', 'supercharge', 'turbocharge', 'elevate', 'transform your', 'streamline', 'leverage', 'synergy', 'holistic', 'robust', 'innovative', 'state-of-the-art', 'scalable solution', 'solutions for', 'one-stop', 'all-in-one solution', 'reimagine', 'reimagined', 'future of', 'powered by ai', 'ai-powered', 'effortless', 'effortlessly', 'delightful', 'magical',
];

export function emptyWordsIn(text: string): string[] {
  const t = text.toLowerCase();
  return EMPTY_WORDS.filter((w) => t.includes(w));
}

/** Words that look like something a machine wrote. The design guard fails new pages on these. */
export const AI_TELLS = [
  "in today's fast-paced", 'in the ever-evolving', 'ever-changing landscape', 'delve', 'tapestry', 'testament to', "it's important to note", 'look no further', 'unlock the power', 'unleash the power', 'harness the power', 'take your business to the next level', 'whether you are a', "whether you're a", 'navigate the complexities', 'elevate your', 'game-changer', 'seamlessly integrate', 'a wide range of', 'rest assured', 'embark on', 'dive into', 'dive deep', "in conclusion,", 'at the end of the day', 'not only', 'more than just',
];

export function titleCaseName(s: string): string {
  return s.replace(/\b\w/g, (c) => c.toUpperCase());
}
