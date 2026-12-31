import { NodeType, parse, type HTMLElement, type Node } from 'node-html-parser';
import { calm } from './calm';
import { urlOf } from './hosts';

/**
 * A page as an AI tool likes to read it: its own words in Markdown, without the menu, the footer, the code and the
 * drawings. The same page, about a tenth of the size.
 */

const LEFT_OUT = new Set('script style noscript template svg nav footer form input select textarea iframe canvas video audio dialog head'.split(' '));
const INLINE = new Set('a abbr b bdi bdo cite code data del dfn em i ins kbd mark q s samp small span strong sub sup time u var br img label output button'.split(' '));

const tagOf = (n: Node): string => (n.nodeType === NodeType.ELEMENT_NODE ? ((n as HTMLElement).rawTagName?.toLowerCase() ?? '') : '');
const shown = (n: Node): boolean => {
  if (n.nodeType !== NodeType.ELEMENT_NODE) return n.nodeType === NodeType.TEXT_NODE;
  const el = n as HTMLElement;
  // "Copy" and "Menu" are for a hand. A question that opens its answer when pressed is part of the page.
  if (tagOf(n) === 'button' && !/\?\s*$/.test(n.text) && n.text.trim().split(/\s+/).length < 4) return false;
  return !LEFT_OUT.has(tagOf(n)) && el.getAttribute('hidden') === undefined && el.getAttribute('aria-hidden') !== 'true';
};

export function asMarkdown(html: string, url: string): string {
  const root = parse(calm(html), { comment: false, blockTextElements: { script: true, style: true, noscript: true } });
  const from = root.querySelector('main') ?? root.querySelector('body') ?? root;
  const out: string[] = [];
  const block = (text: string) => {
    if (text.trim()) out.push(text.trim());
  };

  const inline = (n: Node): string => {
    if (n.nodeType === NodeType.TEXT_NODE) return n.text.replace(/\s+/g, ' ');
    if (!shown(n)) return '';
    const el = n as HTMLElement;
    const tag = tagOf(n);
    if (tag === 'br') return '\n';
    if (tag === 'img') return '';
    if (tag === 'code') return `\`${el.text.replace(/\s+/g, ' ').trim()}\``;
    const text = el.childNodes.map(inline).join('');
    const bare = text.trim();
    if (!bare) return text ? ' ' : '';
    const wrap = (sign: string) => `${/^\s/.test(text) ? ' ' : ''}${sign}${bare}${sign}${/\s$/.test(text) ? ' ' : ''}`;
    if (tag === 'strong' || tag === 'b') return wrap('**');
    if (tag === 'em') return wrap('*');
    if (tag === 'a') {
      const href = el.getAttribute('href') ?? '';
      const to = /^(#|javascript:|$)/i.test(href) ? null : urlOf(href, url);
      return to ? `${/^\s/.test(text) ? ' ' : ''}[${bare.replace(/\s+/g, ' ')}](${to.href})${/\s$/.test(text) ? ' ' : ''}` : text;
    }
    return text;
  };
  // Two pieces a style sheet sets apart ("86% fewer" over "Google views a day") need a space in plain text. Each bold part
  // is taken whole, one after another: the end of one was once read as the start of the next, and "** safe**" came out.
  const apart = (text: string) => text.replace(/(\*\*(?:[^*\n]|\*(?!\*))+\*\*)([\p{L}\p{N}])?/gu, (_, bold: string, next?: string) => (next ? `${bold} ${next}` : bold));
  const line = (n: Node) => apart((n as HTMLElement).childNodes.map(inline).join('')).replace(/[ \t]+/g, ' ').replace(/ ?\n ?/g, '\n').trim();
  const flat = (n: Node) => line(n).replace(/\s*\n\s*/g, ' ');
  const cell = (n: Node) => (hasBlocks(n) ? (n as HTMLElement).childNodes.map((c) => (tagOf(c) ? flat(c) : inline(c))).join(' ') : flat(n)).replace(/\s+/g, ' ').replace(/\|/g, '\\|').trim();
  function hasBlocks(n: Node): boolean {
    return n.childNodes.some((c) => c.nodeType === NodeType.ELEMENT_NODE && shown(c) && (!INLINE.has(tagOf(c)) || hasBlocks(c)));
  }

  const list = (el: HTMLElement, deep: number): string => {
    const numbered = tagOf(el) === 'ol';
    let n = 0;
    return el.childNodes
      .filter((c) => tagOf(c) === 'li' && shown(c))
      .map((li) => {
        const inner = li.childNodes.filter((c) => /^[uo]l$/.test(tagOf(c)) && shown(c)) as HTMLElement[];
        const own = li.childNodes.filter((c) => !/^[uo]l$/.test(tagOf(c))).map((c) => (tagOf(c) && !INLINE.has(tagOf(c)) ? ` ${shown(c) ? cell(c) : ''} ` : inline(c))).join('').replace(/\s+/g, ' ').trim();
        return own || inner.length ? [`${'  '.repeat(deep)}${numbered ? `${++n}.` : '-'} ${own}`, ...inner.map((l) => list(l, deep + 1))].join('\n') : '';
      })
      .filter(Boolean)
      .join('\n');
  };
  /** Apps often draw a table out of plain boxes, and say so in their roles. */
  const roleOf = (n: Node): string => (n.nodeType === NodeType.ELEMENT_NODE ? ((n as HTMLElement).getAttribute('role') ?? '') : '');
  const drawn = (n: Node): boolean => /^(?:table|grid)$/.test(roleOf(n)) && (n as HTMLElement).querySelectorAll('[role=row]').some((r) => r.querySelectorAll('[role=cell],[role=gridcell]').length > 0);
  const table = (el: HTMLElement): string => {
    const lines = tagOf(el) === 'table' ? el.querySelectorAll('tr').map((tr) => tr.childNodes.filter((c) => /^t[hd]$/.test(tagOf(c)))) : el.querySelectorAll('[role=row]').map((r) => r.querySelectorAll('[role=cell],[role=gridcell],[role=columnheader],[role=rowheader]'));
    const rows = lines.map((r) => r.map(cell)).filter((r) => r.some(Boolean));
    if (!rows.length) return '';
    const wide = Math.max(...rows.map((r) => r.length));
    const row = (r: string[]) => `| ${Array.from({ length: wide }, (_, i) => r[i] ?? '').join(' | ')} |`;
    return [row(rows[0]!), `|${' --- |'.repeat(wide)}`, ...rows.slice(1).map(row)].join('\n');
  };

  /** A term and what stands beside it, one pair a line: "- Search: 26.6". */
  const pairs = (el: HTMLElement): string => {
    const rows: Array<{ term: string; says: string[] }> = [];
    const read = (n: Node) => {
      for (const c of n.childNodes) {
        const tag = tagOf(c);
        if (!tag || !shown(c)) continue;
        const text = tag === 'dt' || tag === 'dd' ? cell(c).replace(/\\\|/g, '|') : '';
        if (tag === 'dt') rows.push({ term: text, says: [] });
        else if (tag !== 'dd') read(c);
        else if (text) (rows.at(-1) ?? rows[rows.push({ term: '', says: [] }) - 1]!).says.push(text);
      }
    };
    read(el);
    return rows.map(({ term, says }) => [term, says.join('; ')].filter(Boolean).join(': ')).filter(Boolean).map((row) => `- ${row}`).join('\n');
  };

  const walk = (n: Node) => {
    let run = '';
    const flush = () => {
      block(apart(run).replace(/[ \t]+/g, ' '));
      run = '';
    };
    for (const c of n.childNodes) {
      if (!shown(c)) continue;
      const tag = tagOf(c);
      // A link drawn as a card holds whole paragraphs: read like any other box.
      if (!tag || (INLINE.has(tag) && !hasBlocks(c))) {
        run += inline(c);
        continue;
      }
      flush();
      const el = c as HTMLElement;
      if (/^h[1-6]$/.test(tag)) block(flat(el) && `${'#'.repeat(Number(tag[1]))} ${flat(el)}`);
      else if (tag === 'summary') block(flat(el) && `### ${flat(el)}`);
      else if (tag === 'p' || tag === 'figcaption' || tag === 'caption') block(line(el));
      else if (tag === 'ul' || tag === 'ol') block(list(el, 0));
      else if (tag === 'pre') block(`\`\`\`\n${el.text.replace(/^\n|\s+$/g, '')}\n\`\`\``);
      else if (tag === 'table' || drawn(el)) block(table(el));
      else if (tag === 'dl') block(pairs(el));
      else if (tag === 'details') {
        const at = out.length;
        walk(el);
        // A menu that only jumps about the page leaves nothing behind but its own name.
        if (out.length === at + 1 && el.childNodes.some((c) => tagOf(c) === 'summary')) out.length = at;
      }
      else if (tag === 'hr') continue;
      else if (tag === 'blockquote') {
        const at = out.length;
        walk(el);
        const said = out.splice(at);
        if (said.length) out.push(said.join('\n\n').replace(/^/gm, '> '));
      } else walk(el);
    }
    flush();
  };
  walk(from);
  return `${out.join('\n\n')}\n`;
}
