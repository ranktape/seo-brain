/**
 * A page read once, from its first letter to its last: its words, the tags that open, the tags that close.
 *
 * Nothing here goes back, and nothing is looked for again once it wasn't there. So a broken page, or one made to keep
 * a server busy, costs what any other page of its size does. (Read with patterns, two million letters of "<h1>" stood
 * still for six minutes: found on 25 December 2026, before anybody sent one.) What a page doesn't show is left out:
 * comments, scripts, styles, drawings. It builds nothing, so it is ten times quicker than a whole tree of the page.
 */
export interface Piece {
  is: 'words' | 'open' | 'close';
  /** the tag's name in small letters; nothing for words */
  tag: string;
  /** the words, or what the tag holds after its name, from here to there in the page */
  from: number;
  to: number;
}

const SILENT = new Set(['script', 'style', 'noscript', 'svg', 'template', 'textarea']);
/** Tags that never have an inside. */
const ALONE = new Set('area base br col embed hr img input link meta param source track wbr'.split(' '));

/** Where a tag ends: the first ">" that isn't inside one of its values (class="[&>svg]:size-4"). -1: nowhere. */
function endOf(html: string, from: number): number {
  const stop = /["'>]/g;
  for (stop.lastIndex = from; ; ) {
    const m = stop.exec(html);
    if (!m) return -1;
    if (m[0] === '>') return m.index;
    let before = m.index - 1;
    while (before > from && html.charCodeAt(before) <= 32) before--;
    if (html[before] !== '=') continue; // a mark on its own, not the start of a value
    const close = html.indexOf(m[0], m.index + 1);
    if (close < 0) return -1;
    stop.lastIndex = close + 1;
  }
}

/** Has this tag an inside? "<br>" and "<path/>" don't. */
export const hasInside = (html: string, p: Piece): boolean => !ALONE.has(p.tag) && html[p.to - 1] !== '/';

/** The pieces of a page, in order. */
export function* onePass(html: string): Generator<Piece, void, undefined> {
  /** tags that are not closed any more from here on */
  const never = new Set<string>();
  /** Every value is closed. Once one isn't, a tag ends at the first ">", whatever it is in. */
  let tidy = true;
  const name = /[a-z][a-z0-9:-]*/iy;
  let at = 0;
  let said = 0; // words not handed over yet start here
  for (;;) {
    const lt = html.indexOf('<', at);
    if (lt < 0) break;
    const next = html.charCodeAt(lt + 1);
    if (next === 33 || next === 63) {
      // "<!-- a note -->", "<!doctype html>", "<?xml version="1.0"?>"
      if (lt > said) yield { is: 'words', tag: '', from: said, to: lt };
      const note = html.startsWith('!--', lt + 1);
      const end = note ? html.indexOf('-->', lt + 4) : html.indexOf('>', lt);
      if (end < 0) return;
      said = at = end + (note ? 3 : 1);
      continue;
    }
    const closes = next === 47; // "/"
    name.lastIndex = lt + (closes ? 2 : 1);
    const tag = name.exec(html)?.[0].toLowerCase();
    if (!tag) {
      at = lt + 1; // only a "<" in the text
      continue;
    }
    const inside = name.lastIndex;
    let gt = tidy ? endOf(html, inside) : -1;
    if (gt < 0) {
      tidy = false;
      gt = html.indexOf('>', inside);
    }
    if (lt > said) yield { is: 'words', tag: '', from: said, to: lt };
    if (gt < 0) return;
    said = at = gt + 1;
    if (closes) {
      yield { is: 'close', tag, from: inside, to: gt };
      continue;
    }
    yield { is: 'open', tag, from: inside, to: gt };
    // Inside a title nothing is a tag; inside the silent ones nothing is for reading.
    if ((tag !== 'title' && !SILENT.has(tag)) || html[gt - 1] === '/' || never.has(tag)) continue;
    const close = new RegExp(`</${tag}\\s*>`, 'gi');
    close.lastIndex = at;
    const end = close.exec(html);
    if (!end) {
      never.add(tag);
      continue;
    }
    if (tag === 'title' && end.index > at) yield { is: 'words', tag: '', from: at, to: end.index };
    said = at = end.index + end[0].length;
    yield { is: 'close', tag, from: said, to: said };
  }
  if (html.length > said) yield { is: 'words', tag: '', from: said, to: html.length };
}

/** How many words the page shows. */
export function wordsOn(html: string): number {
  const body = html.search(/<body\b/i);
  const page = body > 0 ? html.slice(body) : html;
  let n = 0;
  for (const p of onePass(page)) if (p.is === 'words') n += page.slice(p.from, p.to).match(/\S+/g)?.length ?? 0;
  return n;
}
