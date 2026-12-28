/**
 * Redirects that never run. Netlify and Cloudflare Pages take the first line that fits, from top to bottom, and Netlify
 * reads all of _redirects before netlify.toml ("Rules in the _redirects file are always processed first", docs.netlify.com,
 * Redirects, read on 27 December 2026). An app that draws itself has the line that sends every address to index.html, so a
 * redirect written under it looks right and does nothing.
 */
export interface Rule {
  path: string;
  line: number;
  from: string;
  to: string;
  /** the rule as it stands there */
  text: string;
  /** it fits every address, without asking for a country, a cookie or a word in the address */
  all: boolean;
}
export interface Asleep extends Rule {
  /** the rule that takes everything before it */
  under: Rule;
}

export const isList = (path: string): boolean => /(^|\/)_redirects$/.test(path);
export const isToml = (path: string): boolean => /(^|\/)netlify\.toml$/.test(path);
const folder = (path: string): string => path.replace(/[^/]*$/, '');

/** The rules of one file, in the order they are tried. */
export function rulesIn(path: string, text: string): Rule[] {
  const out: Rule[] = [];
  const lines = text.split('\n');
  if (isList(path)) {
    lines.forEach((l, i) => {
      const words = l.replace(/(^|\s)#.*$/, '').trim().split(/\s+/);
      if (!/^(\/|https?:\/\/)/.test(words[0] ?? '') || words.length < 2) return;
      const asks = words.slice(1).filter((w) => /^[\w-]+=/.test(w));
      const to = words.slice(1).find((w) => /^(\/|https?:\/\/)/.test(w));
      if (to) out.push({ path, line: i + 1, from: words[0]!, to, text: words.join(' '), all: words[0] === '/*' && !asks.length });
    });
  } else if (isToml(path)) {
    let at = -1;
    const close = (end: number) => {
      if (at < 0) return;
      const block = lines.slice(at, end).filter((l) => !/^\s*#/.test(l)).join('\n');
      const get = (k: string) => new RegExp(`^\\s*${k}\\s*=\\s*["']?([^"'\\n]+)`, 'm').exec(block)?.[1]?.trim();
      const [from, to, status] = [get('from'), get('to'), get('status')];
      if (from && to) out.push({ path, line: at + 1, from, to, text: `${from} ${to}${status ? ` ${status}` : ''}`, all: from === '/*' && !/^\s*(conditions|query|signed)\s*=|\[redirects\.(conditions|query)\]/m.test(block) });
      at = -1;
    };
    lines.forEach((l, i) => {
      if (!/^\s*\[/.test(l) || /^\s*\[redirects\./.test(l)) return;
      close(i);
      if (/^\s*\[\[\s*redirects\s*\]\]/.test(l)) at = i;
    });
    close(lines.length);
  }
  return out;
}

/** Every rule that stands under one that takes every address. */
export function neverRuns(files: Array<{ path: string; text: string }>): Asleep[] {
  const out: Asleep[] = [];
  const lists = files.filter((f) => isList(f.path)).map((f) => ({ path: f.path, rules: rulesIn(f.path, f.text) }));
  const under = (rules: Rule[], first: Rule | undefined) => {
    let taker = first;
    for (const r of rules) {
      if (taker) out.push({ ...r, under: taker });
      else if (r.all) taker = r;
    }
  };
  for (const l of lists) under(l.rules, undefined);
  for (const f of files) {
    if (!isToml(f.path)) continue;
    // The one list this file goes with. With several we can't say which site is which.
    const mine = lists.filter((l) => l.path.startsWith(folder(f.path)));
    under(rulesIn(f.path, f.text), mine.length === 1 ? mine[0]!.rules.find((r) => r.all) : undefined);
  }
  // A second line that takes everything loses nothing by standing there.
  return out.filter((r) => !r.all);
}
