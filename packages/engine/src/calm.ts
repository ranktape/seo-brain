/**
 * A page can be broken in a way that makes every reader go over the same text again and again: ten thousand titles
 * that open and never close, or as many boxes inside each other. A hundred thousand letters of that took the test
 * three seconds and a half, and a page of three million would take most of an hour, with a whole server standing still.
 *
 * So every page that comes in from outside passes here first, once, from its first letter to its last. A page that a
 * reader gets through in good time is handed on exactly as it came. Any other is cut where the trouble starts, the way
 * a page is cut that never ends: what comes before is still read.
 */

/** Letters a reader may go over because of one kind of tag. It does about 1.5 billion a second, and there are a few. */
const MOST_STEPS = 60_000_000;
/** The same for tags that honest pages leave open by the thousand, and for those a script seems to hold ("i<a"). */
const MOST_STEPS_LOOSE = 400_000_000;
/** Tags open at once. The deepest real pages have a few hundred. */
const MOST_OPEN = 4000;

const ALONE = new Set('area base br col embed hr img input link meta param source track wbr path'.split(' '));
/** Tags people may leave open, by the rules of HTML: the next one closes them. */
const CLOSED_BY_THE_NEXT = new Set('li p td th'.split(' '));
const LOOSE = new Set([...CLOSED_BY_THE_NEXT, ...'tr dt dd option optgroup thead tbody tfoot a b i s u q'.split(' ')]);
/** What is inside is not the page's own tags, though a reader looking for a title still finds one there. */
const RAW = new Set(['script', 'style', 'textarea', 'title']);
/** Tags a reader looks for from their start to their end, in a page or a feed. Nobody looks for the end of a <circle>. */
const SOUGHT = new Set('a article aside b body button code div em footer form h1 h2 h3 h4 h5 h6 head header html i iframe label li main nav noscript ol option p pre s script section select span strong style svg table td template textarea th title tr u ul loc url entry item'.split(' '));

interface Open {
  /** opened since the last time one was closed */
  times: number;
  /** where the first of those is */
  first: number;
  /** open now, as far as counting tells */
  now: number;
}

/** Where a reader would start going round in circles, or -1 on a page like any other. */
function trouble(html: string, code: boolean): number {
  const end = html.length;
  const ease = code ? 10 : 1;
  const tags = new Map<string, Open>();
  const name = /[a-z][a-z0-9:-]{0,40}/iy;
  let open = 0;
  let gt = -2; // where the next ">" is, looked up once and kept until we are past it; -1 when there is none
  let raw = code ? end : 0; // up to here we are inside a script or a style
  const never = new Set<string>(); // scripts and styles that are not closed any more from here on
  let waiting = 0; // "<" met since the last ">"
  let waitingFrom = 0;
  let notes = 0; // "<!--" met since the last "-->"
  let notesFrom = 0;
  let noteEnd = -2;

  for (let at = html.indexOf('<'); at >= 0; at = html.indexOf('<', at + 1)) {
    if (gt !== -1 && gt < at) {
      gt = html.indexOf('>', at);
      waiting = 0;
      waitingFrom = at;
    }
    // Every "<" reads on to the ">" they all share: this many times this far.
    if (++waiting * ((gt < 0 ? end : gt) - waitingFrom) > MOST_STEPS * ease) return waitingFrom;

    if (html.startsWith('!--', at + 1)) {
      if (noteEnd !== -1 && noteEnd < at) {
        noteEnd = html.indexOf('-->', at);
        notes = 0;
      }
      if (noteEnd === -1) {
        if (!notes++) notesFrom = at;
        if (notes * (end - notesFrom) > MOST_STEPS * ease) return notesFrom;
      }
      continue;
    }
    const closing = html.charCodeAt(at + 1) === 47;
    name.lastIndex = at + (closing ? 2 : 1);
    const tag = name.exec(html)?.[0].toLowerCase();
    if (!tag || ALONE.has(tag)) continue;
    const inside = at < raw;
    if (inside && !SOUGHT.has(tag)) continue;
    let t = tags.get(tag);
    if (!t) tags.set(tag, (t = { times: 0, first: at, now: 0 }));
    if (closing) {
      t.times = 0;
      if (!inside && t.now) {
        t.now--;
        open--;
      }
      continue;
    }
    if (!t.times) t.first = at;
    // In a script "i<a;" is a sum far more often than a link: ten of them weigh as much as one.
    t.times += inside && tag.length === 1 && !/[\s>]/.test(html[at + 2] ?? '') ? 0.1 : 1;
    if (inside || (gt > 0 && html.charCodeAt(gt - 1) === 47)) continue;
    if (RAW.has(tag) && !never.has(tag)) {
      const close = new RegExp(`</${tag}`, 'gi');
      close.lastIndex = at;
      const found = close.exec(html);
      if (found) raw = found.index;
      else never.add(tag);
      continue;
    }
    if (CLOSED_BY_THE_NEXT.has(tag)) continue;
    t.now++;
    if (++open > MOST_OPEN) return at;
  }
  // A tag that is never closed again: each one reads on to the end of the page, looking.
  let cut = -1;
  for (const [tag, t] of tags) if (SOUGHT.has(tag) && t.times * (end - t.first) > (LOOSE.has(tag) ? MOST_STEPS_LOOSE : MOST_STEPS) * ease && (cut < 0 || t.first < cut)) cut = t.first;
  return cut;
}

/**
 * The page as it came, or cut where it would keep a reader going round in circles. Code and data (a script, a list in
 * JSON) hold "a<b" and pieces of pages in their text, and are no use cut in half: they are given ten times the room.
 */
export function calm(text: string, contentType = 'text/html'): string {
  if (text.length < 20_000) return text;
  const at = trouble(text, /javascript|ecmascript|json|css/i.test(contentType));
  return at < 0 ? text : text.slice(0, at);
}
