/**
 * A page the way an AI answer uses it. Nobody quotes a page: they quote a few lines of it, lifted out from under their
 * heading and set beside lines from somebody else. This cuts a page into those pieces.
 */
export type PassageKind = 'text' | 'list' | 'steps' | 'table' | 'code';

export interface Passage {
  i: number;
  /** where it stands on the page, 0 at the top and 1 at the bottom */
  at: number;
  /** the nearest heading above it, '' when there is none */
  head: string;
  text: string;
  kind: PassageKind;
  words: number;
  /** the first thing said under its heading */
  first: boolean;
}

/** Longer than this and a passage is cut at a sentence. Passages AI answers were traced to ran from 30 to 110 words. */
export const MOST_WORDS = 110;
const LITTLE = 45;
const ROWS = 8;

const wordCount = (s: string): number => (s.trim() ? s.trim().split(/\s+/).length : 0);

/** Markdown's own signs, taken away. */
export function unmarked(s: string): string {
  return s
    .replace(/!\[[^\]]*\]\([^)]*\)/g, '')
    .replace(/\[([^\]]*)\]\([^)]*\)/g, '$1')
    .replace(/(\*\*|__|`)/g, '')
    .replace(/(^|\s)\*(\S[^*]*)\*(?=\W|$)/g, '$1$2')
    .replace(/\s+/g, ' ')
    .trim();
}

/** Sentences, near enough to cut at: not at "e.g. for" or "$1.50". */
export const sentencesIn = (s: string): string[] =>
  s.split(/(?<=[.!?。！？])(?:\s+(?=[\p{Lu}\p{Lo}"“'(\d$€£₹•-])|(?<=[。！？]))/u).map((x) => x.trim()).filter(Boolean);

const LIST = /^\s*(?:[-*+]|\d+[.)])\s/;
const STEP = /^\s*\d+[.)]\s/;

/** Takes Markdown: a draft, or a page through asMarkdown(). */
export function passagesOf(markdown: string, most = MOST_WORDS): Passage[] {
  const out: Passage[] = [];
  let head = '';
  let fresh = true;
  let open: Passage | null = null;

  const put = (kind: PassageKind, text: string) => {
    const words = wordCount(text);
    if (!words) return;
    // Short neighbours of one kind stand together, as they are read together.
    if (open && open.kind === kind && open.words < LITTLE && open.words + words <= most) {
      open.text += ` ${text}`;
      open.words += words;
      return;
    }
    open = { i: 0, at: 0, head, text, kind, words, first: fresh };
    fresh = false;
    out.push(open);
  };
  /** Fills passages up to `most` words from pieces that must not be cut themselves. */
  const fill = (kind: PassageKind, pieces: string[], glue: string) => {
    let hold = '';
    for (const piece of pieces) {
      if (hold && wordCount(hold) + wordCount(piece) > most) {
        open = null;
        put(kind, hold);
        hold = '';
      }
      hold += (hold ? glue : '') + piece;
    }
    if (wordCount(hold) > LITTLE) open = null;
    put(kind, hold);
  };

  for (const raw of markdown.replace(/\r\n?/g, '\n').split(/\n{2,}/)) {
    let block = raw.trim();
    // A draft may have its paragraph right under the heading, with no empty line between.
    const heading = /^#{1,6}\s+(.*)(?:\n([\s\S]*))?$/.exec(block);
    if (heading) {
      head = unmarked(heading[1]!.replace(/\s#+$/, ''));
      fresh = true;
      open = null;
      block = (heading[2] ?? '').trim();
      if (!block) continue;
    }
    if (block.startsWith('```')) put('code', unmarked(block.replace(/```\w*/g, '')));
    else if (block.startsWith('|')) {
      const rows = block.split('\n').filter((r) => !/^\s*\|?[\s:|-]+\|?\s*$/.test(r)).map((r) => unmarked(r).replace(/^\||\|$/g, '').trim());
      for (let k = 1; k < Math.max(2, rows.length); k += ROWS) {
        open = null;
        put('table', [rows[0] ?? '', ...rows.slice(k, k + ROWS)].join(' ; '));
      }
      open = null;
    } else if (LIST.test(block)) fill(STEP.test(block) ? 'steps' : 'list', block.split(/\n(?=\s*(?:[-*+]|\d+[.)])\s)/).map((t) => unmarked(t.replace(LIST, ''))), ' · ');
    else fill('text', sentencesIn(unmarked(block)), ' ');
  }

  // "Home", "Read more", "12 min": not something anybody lifts.
  const kept = out.filter((p) => p.words >= 5);
  return kept.map((p, i) => ({ ...p, i, at: kept.length > 1 ? i / (kept.length - 1) : 0 }));
}
