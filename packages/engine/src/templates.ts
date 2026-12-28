/**
 * One file that makes many pages, and what each of them says that the others don't.
 *
 * `[town].astro` over a list of six towns is six pages. Read apart, no file is a copy of another, so nothing looks wrong
 * until Google drops all six as doorways. The list tells: when a row brings hardly a word of its own, the pages are one
 * page with a name swapped. A template that fetches what it shows is left alone: from here nobody can see what comes.
 */
export interface OneTemplate {
  rows: number;
  /** what each row is called, as the owner would say it */
  names: string[];
  /** words a page has that hardly any other row has (the middle one of all rows) */
  own: number;
  /** words that stand on all of them */
  shared: number;
}

/** From the bracket at `from` to the one that closes it. */
function closing(text: string, from: number): number {
  const pairs: Record<string, string> = { '[': ']', '{': '}', '(': ')' };
  const open: string[] = [];
  for (let i = from; i < text.length; i++) {
    const ch = text[i]!;
    if (ch === '"' || ch === "'" || ch === '`') {
      let j = i + 1;
      while (j < text.length && text[j] !== ch && !(text[j] === '\n' && ch !== '`')) j += text[j] === '\\' ? 2 : 1;
      if (text[j] === ch) i = j;
    } else if (pairs[ch]) open.push(pairs[ch]!);
    else if (ch === open[open.length - 1]) {
      open.pop();
      if (!open.length) return i;
    }
  }
  return -1;
}
/** What stands between the commas of a list, or the values of an object. */
function parts(list: string): string[] {
  const out: string[] = [];
  let from = 1;
  for (let i = 1; i < list.length; i++) {
    const ch = list[i]!;
    if (ch === '[' || ch === '{' || ch === '(') i = Math.max(i, closing(list, i));
    else if (ch === '"' || ch === "'" || ch === '`') {
      const end = list.indexOf(ch, i + 1);
      i = end < 0 ? i : end;
    } else if (ch === ',' || i === list.length - 1) {
      out.push(list.slice(from, i));
      from = i + 1;
    }
  }
  return out.map((x) => x.trim()).filter(Boolean);
}
const noComments = (s: string) => s.replace(/\/\*[\s\S]*?\*\//g, ' ').replace(/(^|\s)\/\/[^\n]*/g, ' ');
const wordsOf = (s: string): string[] => s.toLowerCase().match(/[\p{L}\p{N}]+/gu) ?? [];
/** What a row says: its strings, without the names of its fields, addresses and pictures. */
const says = (row: string): string[] => [...row.replace(/(["'])[\w-]+\1\s*:/g, ' ').matchAll(/"((?:\\.|[^"\\])*)"|'((?:\\.|[^'\\\n])*)'|`((?:\\.|[^`\\])*)`/g)].map((m) => (m[1] ?? m[2] ?? m[3])!).filter((x) => x && !/^(https?:|\/|#|\.{1,2}\/)|\.(png|jpe?g|webp|svg|avif)$/i.test(x));

/** The list by this name in a file, or the whole file when it is JSON. */
function listIn(text: string, name: string | null): string | null {
  const t = noComments(text);
  const at = name === null ? t.search(/[[{]/) : new RegExp(`\\b(?:const|let|var)\\s+${name}\\b[^=]*=\\s*(?=[\\[{])|(?<=[{,\\s])["']?${name}["']?\\s*:\\s*(?=\\[)`).exec(t);
  if (at === null || at === -1) return null;
  const from = typeof at === 'number' ? at : at.index + at[0].length;
  const end = closing(t, from);
  return end < 0 ? null : t.slice(from, end + 1);
}
const rowsOf = (list: string): string[] => {
  const all = parts(list);
  // { ashby: { … }, birkdale: 'Birkdale' }: each value is a row.
  return list.startsWith('{') ? (all.every((x) => /^[\w"'-]+\s*:\s*[{"'`]/.test(x)) ? all : []) : all.filter((x) => /^[{"'`]/.test(x));
};

const LANGUAGE = /^[a-z]{2}(-[a-z]{2,4})?$/i;
/** It gets its words from somewhere we can't look: a database, files, another list held against this one. */
const FETCHES = /\bfetch\(|\bgetCollection\b|\bgetEntry\b|\brender\(|\bimport\(|\bprisma\b|\bsupabase\b|\bsql`|\bdb\.|\breadFile|\bgraphql\b|\buseQuery\b|<Content\b|<MDX/;

/** What the pages of this template have of their own, or null when it isn't one, or when that can't be said. */
export function oneTemplate(o: { path: string; text: string; read: (path: string) => string; files: string[]; prose: (text: string) => string }): OneTemplate | null {
  const text = noComments(o.text);
  if (FETCHES.test(text)) return null;
  // Which list makes the pages: named where the addresses are made, or where the row for this address is looked up.
  const made = /\b(?:getStaticPaths|generateStaticParams|entries|prerender)\b[\s\S]{0,900}/.exec(text)?.[0] ?? '';
  const names = [...new Set([...[...made.matchAll(/\bObject\.(?:entries|keys|values)\(\s*([A-Za-z_$][\w$.]*)\s*\)|\b((?!Object\b)[A-Za-z_$][\w$]*(?:\.[A-Za-z_$][\w$]*)?)\.(?:map|flatMap|forEach)\(/g)].map((m) => (m[1] ?? m[2])!), ...[...text.matchAll(/\b([A-Za-z_$][\w$]*(?:\.[A-Za-z_$][\w$]*)?)\.find\(/g)].map((m) => m[1]!), ...[...text.matchAll(/\b([A-Za-z_$][\w$]*)\[\s*(?:\w+\.)*(?:params\.)?\w*(?:slug|town|city|id|name|key)\w*\s*(?:as [^\]]+|!)?\]/gi)].map((m) => m[1]!)])];
  const bare = /\breturn\s*(\[)/.exec(made);
  const lists: string[] = [];
  for (const said of names) {
    // `data.towns`: the list is a field of what was imported.
    const [name, field] = said.split('.') as [string, string | undefined];
    const inside = (list: string | null) => (list && field ? listIn(list, field) : list);
    const here = inside(listIn(o.text, name));
    if (here) {
      lists.push(here);
      continue;
    }
    const from = new RegExp(`\\bimport\\s+(?:([\\w$]+)\\s*,?\\s*)?(?:\\{([^}]*)\\})?\\s*from\\s*["']([^"']+)["']`, 'g');
    for (const m of o.text.matchAll(from)) {
      const inBraces = (m[2] ?? '').split(',').map((x) => x.trim().split(/\s+as\s+/)).find((x) => (x[1] ?? x[0]) === name);
      if (m[1] !== name && !inBraces) continue;
      const tail = m[3]!.replace(/^(?:[@~$]\w*\/|(?:\.{1,2}\/)+|\/)/, '');
      const file = o.files.find((f) => [tail, `${tail}.ts`, `${tail}.tsx`, `${tail}.js`, `${tail}.mjs`, `${tail}.json`, `${tail}/index.ts`].some((t) => f === t || f.endsWith(`/${t}`)));
      if (!file) continue;
      const there = listIn(o.read(file), /\.json$/.test(file) ? null : inBraces ? inBraces[0]! : name) ?? (m[1] === name ? listIn(o.read(file).replace(/export\s+default\s+(?=\[)/, `const ${name} = `), name) : null);
      const list = inside(there);
      if (list) lists.push(list);
    }
  }
  if (!lists.length && bare) {
    const from = made.indexOf('[', bare.index);
    const end = closing(made, from);
    if (end > 0) lists.push(made.slice(from, end + 1));
  }
  const rows = lists.map(rowsOf).sort((a, b) => b.length - a.length)[0] ?? [];
  if (rows.length < 3) return null;
  const said = rows.map(says);
  // One page in six languages is six pages, and right.
  if (said.every((s) => s.some((x) => LANGUAGE.test(x)))) return null;
  // A word most rows have ("Many of our patients come from …") is no row's own.
  const count = new Map<string, number>();
  for (const s of said) for (const w of new Set(s.flatMap(wordsOf))) count.set(w, (count.get(w) ?? 0) + 1);
  const own = said.map((s) => [...new Set(s.flatMap(wordsOf))].filter((w) => count.get(w)! <= Math.max(1, rows.length * 0.3)).length).sort((a, b) => a - b);
  const nice = (s: string[]) => s.filter((x) => /\s|^[A-Z]/.test(x))[0] ?? s[0] ?? '';
  return { rows: rows.length, names: said.map((s) => nice(s).slice(0, 40)), own: own[Math.floor(own.length / 2)]!, shared: wordsOf(o.prose(o.text)).length };
}
