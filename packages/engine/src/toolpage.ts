import { NodeType, parse, type HTMLElement, type Node } from 'node-html-parser';
import { calm } from './calm';
import { every, textOf } from './html';
import { TOOL_PAGES } from './pageone-counts';
import { wishOf } from './tools';
import { wordsOf } from './traffic';

/**
 * Is this tool page as good as the ones Google shows, and where can it be better?
 *
 * It reads the page's HTML as it arrives, before any script runs, the way a search engine meets it first and some bots
 * meet it at all. Two kinds of test. A must is what nearly every tool on Google's first page has; without it the page
 * isn't ready. An edge is what more than half of them lack: that is where a small site can have the better page. The
 * same code counted both, on 314 of those pages (studies/page-one/README.md). What can't be seen in the HTML is
 * "unmeasured", never "pass".
 */

export type ToolTestId = 'works' | 'first' | 'open' | 'name' | 'next' | 'found' | 'labels' | 'filled' | 'example' | 'method';
export type ToolVerdict = 'pass' | 'fix' | 'unmeasured';

export interface ToolTest {
  id: ToolTestId;
  kind: 'must' | 'edge';
  name: string;
  verdict: ToolVerdict;
  /** one plain sentence: what was seen */
  says: string;
  /** why this test exists, with its source */
  why: string;
}

export interface ToolFacts {
  /** things to fill in, press or drop on, that belong to the tool */
  fields: number;
  /** of them, how many have a name a person can read */
  labelled: number;
  /** of them that can hold a start value, how many arrive with one */
  filled: number;
  fillable: number;
  /** words a reader passes before the first of them; null when there is none */
  before: number | null;
  /** all the words of the page's own part */
  words: number;
  /** what stands between a person and the answer: "password", "email" */
  wall: string | null;
  /** the page arrives without its words: a script draws it */
  empty: boolean;
  /** whether its title says what it does, and what for */
  title: { does: boolean; about: boolean };
}

export interface ToolReport {
  /** ready: every must that could be tested passes */
  verdict: 'ready' | 'fix';
  tests: ToolTest[];
  facts: ToolFacts;
  /** the first line says what to do; one line for each must that fails follows, then one for each edge still open */
  summary: string;
}

const attr = (el: HTMLElement, name: string): string => (el.getAttribute(name) ?? '').trim();
const has = (el: HTMLElement, name: string): boolean => el.hasAttribute(name);
const tagOf = (el: HTMLElement): string => (el.rawTagName ?? '').toLowerCase();
const short = (s: string) => (s.length > 70 ? `${s.slice(0, 69).trimEnd()}…` : s);
const wordCount = (s: string) => s.split(/\s+/).filter((w) => /[\p{L}\p{N}]/u.test(w)).length;

const NOT_FIELDS = new Set(['hidden', 'submit', 'button', 'reset', 'image', 'search', 'password']);
const SEARCH_BOX = /\b(search|query|suche|buscar|recherche)\b|^[qs]$/i;
const MAIL = /e-?mail|newsletter|subscribe/i;
const DO_IT = /\b(calculate|convert|generate|check|create|make|roll|spin|start|try|upload|choose file|select file|drop|scan|analy[sz]e|compress|resize|translate|test|estimate|find|draw|randomi[sz]e|copy)\b/i;
const OUTSIDE = new Set(['nav', 'footer', 'aside']);
const UNSEEN = new Set(['script', 'style', 'noscript', 'template', 'svg', 'head']);

interface Seen {
  el: HTMLElement;
  tag: string;
  /** words before it, inside the page's own part */
  before: number;
}

/** The page's own part, once, in order: its words, its fields and its buttons. Menus, footers and sign-in forms are walked past. */
function walk(root: HTMLElement): { fields: Seen[]; buttons: Seen[]; walls: Seen[]; words: number } {
  const fields: Seen[] = [];
  const buttons: Seen[] = [];
  const walls: Seen[] = [];
  let words = 0;
  const signs = new Set(every(root, (el, tag) => tag === 'form' && every(el, (f, t) => t === 'input' && attr(f, 'type').toLowerCase() === 'password').length > 0));
  const left: Node[] = [...root.childNodes].reverse();
  while (left.length) {
    const n = left.pop()!;
    if (n.nodeType === NodeType.TEXT_NODE) {
      words += wordCount(n.text);
      continue;
    }
    if (n.nodeType !== NodeType.ELEMENT_NODE) continue;
    const el = n as HTMLElement;
    const tag = tagOf(el);
    if (UNSEEN.has(tag) || OUTSIDE.has(tag) || attr(el, 'role') === 'navigation' || attr(el, 'role') === 'search' || attr(el, 'aria-hidden').toLowerCase() === 'true' || has(el, 'hidden')) continue;
    // Many sites wrap their opening in <header>. Only one without the heading is a menu.
    if (tag === 'header' && !every(el, (_, t) => t === 'h1').length) continue;
    if (signs.has(el)) {
      walls.push({ el, tag, before: words });
      continue;
    }
    const at: Seen = { el, tag, before: words };
    if (tag === 'input' || tag === 'select' || tag === 'textarea') {
      const type = tag === 'input' ? attr(el, 'type').toLowerCase() : '';
      const called = [attr(el, 'name'), attr(el, 'id'), attr(el, 'placeholder'), attr(el, 'aria-label')];
      if (NOT_FIELDS.has(type) || called.some((c) => SEARCH_BOX.test(c)) || (type === 'checkbox' && called.some((c) => /cookie|consent|menu|toggle|nav/i.test(c)))) {
        if (type === 'password') walls.push(at);
      } else if (type === 'email' || (type !== 'file' && called.some((c) => MAIL.test(c)))) walls.push(at);
      else fields.push(at);
      if (tag !== 'select') continue;
    } else if (['slider', 'spinbutton', 'combobox', 'textbox'].includes(attr(el, 'role')) || /^(true|)$/.test(el.getAttribute('contenteditable') ?? 'no')) {
      fields.push(at);
      continue;
    } else if (tag === 'button' || (tag === 'input' && /submit|button/.test(attr(el, 'type'))) || attr(el, 'role') === 'button') buttons.push(at);
    if (tag === 'select') continue; // its options are not words a reader passes
    for (let i = el.childNodes.length - 1; i >= 0; i--) left.push(el.childNodes[i]!);
  }
  return { fields, buttons, walls, words };
}

const T = TOOL_PAGES;
const HC = 'developers.google.com/search/docs/fundamentals/creating-helpful-content';

const WHY = {
  works: `Google counts what works on a page as its main content, and names calculators and online tools (${HC}). ${T.inHtml} of the ${T.read} tools we read on its first page have it in the page itself.`,
  first: `People came to use it. On half of the tools on Google's first page at most ${T.before.half} words stand before it, on three in four at most ${T.before.most}.`,
  open: `On ${T.open.pass} of ${T.open.of} tools on Google's first page, no sign-in stands in front.`,
  name: `${T.named.what} of ${T.named.of} tools on Google's first page say in their title what they do, and ${T.named.both} also for what. Google asks for the words people would use, in the title and the main heading (${HC}).`,
  next: `Somebody who just used your tool is as warm as a visitor gets. ${T.next.pass} of ${T.next.of} link on to the rest of their site.`,
  found: 'A page that tells Google to leave it out, or that another address is the real one, is never shown.',
  labels: `A field without a name can't be used with a screen reader, and an AI can't tell what it asks for (WCAG 3.3.2, w3.org/WAI/WCAG22/Understanding/labels-or-instructions). ${T.labels.of - T.labels.pass} of ${T.labels.of} tools on Google's first page have one.`,
  filled: `With an example already in it, a person sees what the tool does before typing anything. ${T.filled.of - T.filled.pass} of ${T.filled.of} on Google's first page arrive empty.`,
  example: `A worked example shows the sums are right, and it is a part an AI answer can quote. ${T.example.of - T.example.pass} of ${T.example.of} on Google's first page have none.`,
  method: `People believe a number they can follow, and Google asks for "clear sourcing" (${HC}). ${T.method.of - T.method.pass} of ${T.method.of} on its first page don't say how theirs is worked out.`,
} as const satisfies Record<ToolTestId, string>;

const NAMES: Record<ToolTestId, string> = {
  works: 'It works on the page',
  first: 'The tool comes first',
  open: 'No sign-in in front of it',
  name: 'Its title says what it does',
  next: 'One way on to your product',
  found: 'Google may show it',
  labels: 'Every field says what it wants',
  filled: 'It arrives with an example in it',
  example: 'A worked example in words',
  method: 'How it is worked out',
};
const MUST = new Set<ToolTestId>(['works', 'first', 'open', 'name', 'next', 'found']);

/** Words before the tool that are still "near the top": three in four tools on page one have no more. */
export const WORDS_BEFORE = TOOL_PAGES.before.most;

/** What a page that does something calls itself. */
const DOES_IT = /\b(?:calculat|calc\b|estimat|convert|check|validat|analy[sz]|detect|simulat|compress|resiz|generat|mak(?:e|er|ing)\b|creat|build|plann|edit|find|track|test|count|timer|pick|writ|scan|look ?up|extract|quiz|remov|tool)/i;

/** Does a title or a heading name the tool: what it does, and at least half of what it is about? "free late fee calculator online" → "Late Fee Calculator". */
export function namesTool(search: string, text: string): { does: boolean; about: boolean } {
  const about = wishOf(search)?.about ?? wordsOf(search);
  const have = new Set(wordsOf(text));
  return { does: DOES_IT.test(text), about: about.filter((w) => have.has(w)).length >= Math.ceil(about.length / 2) };
}

const EXAMPLE = /\b(for example|for instance|e\.g\.|example|let'?s say|say you|suppose|imagine)\b/i;
const METHOD = /\b(how (?:it|this|the \w+|we) (?:works?|calculates?|is calculated|is worked out|works? out|do(?:es)? it|work it out)|how (?:to|do you|is|are) (?:calculate|work out|worked out|calculated|it calculated)|formula|method(?:ology)?|the maths?|worked out|we (?:use|take|multiply|divide|add|check|look)|calculated (?:by|as|from))\b/i;

export function checkTool(input: { html: string; url: string; search?: string }): ToolReport {
  const root = parse(calm(input.html), { comment: false });
  const body = root.querySelector('body') ?? root;
  const main = root.querySelector('main') ?? body;
  let seen = walk(main);
  // Some sites close <main> before the part that works.
  if (main !== body && !seen.fields.length) seen = walk(body);
  const { fields, walls } = seen;
  const does = seen.buttons.filter((b) => DO_IT.test(`${textOf(b.el)} ${attr(b.el, 'value')} ${attr(b.el, 'aria-label')}`));
  const first = fields[0] ?? does[0] ?? null;
  const labels = new Set(every(root, (el, tag) => tag === 'label' && has(el, 'for')).map((el) => attr(el, 'for')));
  const named = (el: HTMLElement): boolean => {
    if (attr(el, 'aria-label') || attr(el, 'aria-labelledby') || attr(el, 'title') || labels.has(attr(el, 'id'))) return true;
    for (let p = el.parentNode as HTMLElement | null; p; p = p.parentNode as HTMLElement | null) if (tagOf(p) === 'label') return true;
    return false;
  };
  const canHold = fields.filter((f) => f.tag === 'textarea' || (f.tag === 'input' && !['checkbox', 'radio', 'file', 'color', 'range'].includes(attr(f.el, 'type').toLowerCase())));
  const text = textOf(body);
  const empty = !first && wordCount(text) < 40 && every(root, (el, tag) => tag === 'script' && has(el, 'src')).length > 0;
  const title = textOf(root.querySelector('title') ?? parse(''));
  const h1 = textOf(root.querySelector('h1') ?? parse(''));
  // Words about signing up say nothing: all 14 pages of the study that had them near a tool needed no account. A field
  // for a password or an e-mail address does, when it stands where the tool should. After the tool it is a newsletter.
  const inFront = fields.length ? undefined : walls[0];
  const wall = !inFront ? null : tagOf(inFront.el) === 'form' || attr(inFront.el, 'type').toLowerCase() === 'password' ? 'a sign-in' : 'an e-mail address';
  const facts: ToolFacts = {
    fields: fields.length,
    labelled: fields.filter((f) => named(f.el)).length,
    fillable: canHold.length,
    filled: canHold.filter((f) => (f.tag === 'textarea' ? textOf(f.el) || attr(f.el, 'value') : attr(f.el, 'value'))).length,
    before: first?.before ?? null,
    words: seen.words,
    wall,
    empty,
    title: namesTool(input.search ?? '', title),
  };

  const test = (id: ToolTestId, verdict: ToolVerdict, says: string): ToolTest => ({ id, kind: MUST.has(id) ? 'must' : 'edge', name: NAMES[id], verdict, says, why: WHY[id] });
  const nameTest = (): ToolTest => {
    if (!title) return test('name', 'fix', 'The page has no title.');
    const says = short(title);
    if (!h1) return test('name', 'fix', `The page has no main heading (h1). Its title says "${says}".`);
    if (!facts.title.does) return test('name', 'fix', `Its title, "${says}", doesn't say that something works here: a calculator, a checker, a template.`);
    if (!input.search) return test('name', 'pass', `"${says}"`);
    if (!facts.title.about) return test('name', 'fix', `Its title, "${says}", doesn't say what people type: "${short(input.search)}".`);
    const heading = namesTool(input.search, h1);
    if (!heading.does && !heading.about) return test('name', 'fix', `Its heading, "${short(h1)}", doesn't say what the title promises.`);
    return test('name', 'pass', `"${says}"`);
  };
  const none = "There is nothing to use in the page's HTML.";
  const robots = every(root, (el, tag) => tag === 'meta' && /^(robots|googlebot)$/i.test(attr(el, 'name'))).map((el) => attr(el, 'content')).join(',');
  const canonical = every(root, (el, tag) => tag === 'link' && attr(el, 'rel').toLowerCase() === 'canonical').map((el) => attr(el, 'href'))[0];
  const elsewhere = canonical ? otherAddress(canonical, input.url) : null;
  const own = linksOn(main, input.url);
  const tests: ToolTest[] = [
    empty
      ? test('works', 'fix', 'The page arrives empty: a script draws it afterwards, and not every bot runs scripts. Send the heading, the fields and the words in the HTML itself.')
      : first
        ? test('works', 'pass', fields.length ? `${fields.length} ${fields.length === 1 ? 'field' : 'fields'} to use, in the HTML itself.` : `A button that does it: "${textOf(does[0]!.el).slice(0, 40)}".`)
        : test('works', 'fix', `${none} If a script adds the tool, put its fields in the HTML first.`),
    !first ? test('first', 'unmeasured', none) : first.before <= WORDS_BEFORE ? test('first', 'pass', `${first.before} words stand before it.`) : test('first', 'fix', `${first.before} words stand before it. Move the tool up, under the heading, and the words below it.`),
    wall ? test('open', 'fix', `It asks for ${wall} first. Show the answer, then ask.`) : first ? test('open', 'pass', 'Nothing asks for an account or an e-mail address first.') : test('open', 'unmeasured', none),
    nameTest(),
    !first ? test('next', 'unmeasured', none) : own ? test('next', 'pass', `It links to ${own === 1 ? 'one page' : `${own} pages`} of yours.`) : test('next', 'fix', "It doesn't lead anywhere on your site. Add one plain line to the page that sells."),
    /\bnoindex\b|\bnone\b/i.test(robots) ? test('found', 'fix', 'It tells Google to leave it out (noindex).') : elsewhere ? test('found', 'fix', `It says its real address is ${elsewhere}.`) : test('found', 'pass', 'Nothing on it tells Google to leave it out.'),
    !fields.length ? test('labels', 'unmeasured', first ? 'It has no fields.' : none) : facts.labelled === facts.fields ? test('labels', 'pass', facts.fields === 1 ? 'Its field has a name.' : `All ${facts.fields} have a name.`) : test('labels', 'fix', `${facts.fields - facts.labelled} of ${facts.fields} ${facts.fields === 1 ? 'field' : 'fields'} ${facts.fields - facts.labelled === 1 ? 'has' : 'have'} no label.`),
    !canHold.length ? test('filled', 'unmeasured', 'It has no field that could arrive filled in.') : facts.filled ? test('filled', 'pass', `${facts.filled} of ${facts.fillable} ${facts.fillable === 1 ? 'field arrives' : 'fields arrive'} with a value.`) : test('filled', 'fix', 'Every field arrives empty. Put a real example in, so the answer stands there at once.'),
    !first ? test('example', 'unmeasured', none) : EXAMPLE.test(text) && /\d/.test(text) ? test('example', 'pass', 'It walks through an example.') : test('example', 'fix', 'No worked example in words. Take one real case and write out what goes in and what comes out.'),
    !first ? test('method', 'unmeasured', none) : METHOD.test(text) ? test('method', 'pass', 'It says how the answer is worked out.') : test('method', 'fix', "It doesn't say how the answer is worked out. Two sentences do, with the page a rule or a rate comes from."),
  ];
  const failed = tests.filter((t) => t.verdict === 'fix' && t.kind === 'must');
  const open = tests.filter((t) => t.verdict === 'fix' && t.kind === 'edge');
  const lines = (ts: ToolTest[]) => ts.map((t) => `- ${t.name}: ${t.says}`);
  const summary = [
    failed.length ? `Fix ${failed.length === 1 ? 'one thing' : `${failed.length} things`} the tools on Google's first page have:` : "Ready: it has what the tools on Google's first page have.",
    ...lines(failed),
    ...(open.length ? ['To be better than most of them:', ...lines(open)] : []),
  ].join('\n');
  return { verdict: failed.length ? 'fix' : 'ready', tests, facts, summary };
}

/** The address a page names as the real one, when it isn't its own. */
function otherAddress(canonical: string, url: string): string | null {
  try {
    const [a, b] = [new URL(canonical, url), new URL(url)];
    const plain = (u: URL) => `${u.hostname.replace(/^www\./, '')}${u.pathname.replace(/\/$/, '')}`;
    return plain(a) === plain(b) ? null : a.href;
  } catch {
    return null;
  }
}

/** How many other pages of the same site the page's own part links to. */
function linksOn(main: HTMLElement, url: string): number {
  let base: URL;
  try {
    base = new URL(url);
  } catch {
    return 0;
  }
  const to = new Set<string>();
  const left: Node[] = [main];
  while (left.length) {
    const n = left.pop()!;
    if (n.nodeType !== NodeType.ELEMENT_NODE) continue;
    const el = n as HTMLElement;
    const tag = tagOf(el);
    if (OUTSIDE.has(tag) || UNSEEN.has(tag) || (tag === 'header' && !every(el, (_, t) => t === 'h1').length)) continue;
    if (tag === 'a') {
      try {
        const u = new URL(attr(el, 'href'), base);
        if (/^https?:$/.test(u.protocol) && u.hostname.replace(/^www\./, '') === base.hostname.replace(/^www\./, '') && u.pathname.replace(/\/$/, '') !== base.pathname.replace(/\/$/, '')) to.add(u.pathname);
      } catch {
        // An address nobody can read leads nowhere.
      }
    }
    for (const c of el.childNodes) left.push(c);
  }
  return to.size;
}
