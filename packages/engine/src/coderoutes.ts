/**
 * Addresses that live in code. An app made with Lovable, Bolt or Vite has one HTML file, and its pages are lines like
 * `<Route path="/pricing" element={<Pricing />} />`. There the name of a page's file says nothing: rename Pricing.tsx and
 * nothing moves, change that one line and the page is gone from Google.
 *
 * Read here: React Router (in JSX, as objects, and its routes.ts), Wouter, Vue Router and TanStack Router. What can't be
 * read for sure (`path={ROUTES.prices}`) makes the answer `sure: false`, and then nobody is stopped over it.
 */
export interface CodeRoute {
  /** "/pricing". For one line that answers many addresses, the pattern it stands for. */
  address: string;
  many: RegExp | null;
  file: string;
  line: number;
  /** the components it shows, and the files they are imported from, as written */
  shows: string[];
  /** it only sends on: `<Navigate to="/plans" />`, `redirect: '/plans'` */
  sendsTo: string | null;
}
export interface CodeRoutes {
  routes: CodeRoute[];
  sure: boolean;
}

/** Words that stand in a file with addresses in it. The gate asks git for them. */
export const ROUTE_WORDS = ['<Route', 'createBrowserRouter', 'useRoutes(', 'createRouter(', 'RouteRecordRaw', 'RouteObject', 'createFileRoute(', '@react-router/dev/routes'];
/** Frameworks where the file is the address. Whatever says `<Route` in there is something else. */
const BY_FILE = /(^|\/)(next|astro|nuxt|svelte|gatsby|docusaurus|remix)[-.]config\.\w+$/;
export const mayRoute = (path: string): boolean => /\.(tsx|jsx|ts|js|mjs|vue)$/i.test(path) && !/\.(test|spec|stories|d|gen)\.\w+$|(^|\/)(node_modules|dist|build|tests?|__tests__|examples?|docs)\//i.test(path);
export const filesDecide = (files: string[]): boolean => files.some((f) => BY_FILE.test(f));

const blank = (s: string) => s.replace(/[^\n]/g, ' ');
/** Where a string that opens here ends. An apostrophe in a sentence opens none: those end on their own line. */
function stringEnd(text: string, from: number): number {
  const q = text[from]!;
  for (let i = from + 1; i < text.length; i++) {
    if (text[i] === '\\') i++;
    else if (text[i] === q) return i;
    else if (text[i] === '\n' && q !== '`') return from;
  }
  return from;
}
/** The code without its comments, every line where it was. "/app/*" in a string is an address, not the start of one. */
function noComments(text: string): string {
  let out = '';
  for (let i = 0; i < text.length; i++) {
    const [ch, two] = [text[i]!, text.slice(i, i + 2)];
    if (ch === '"' || ch === "'" || ch === '`') {
      const end = stringEnd(text, i);
      out += text.slice(i, end + 1);
      i = end;
    } else if (two === '/*' || two === '//') {
      const to = two === '/*' ? text.indexOf('*/', i + 2) + 2 : text.indexOf('\n', i);
      const end = to < 2 ? text.length : to;
      out += blank(text.slice(i, end));
      i = end - 1;
    } else out += ch;
  }
  return out;
}
const lineAt = (text: string, i: number) => text.slice(0, i).split('\n').length;

/** Where one address stands under another: "/docs" and "start", or "/docs" and "/docs/start". */
function join(parent: string, child: string): string {
  const c = child.trim();
  const full = c.startsWith('/') ? c : `${parent.replace(/\/\*?$/, '')}/${c}`;
  return full.replace(/\/{2,}/g, '/').replace(/(.)\/+$/, '$1') || '/';
}
const SPLAT = /(^|\/)(\*|\$|:\w+\(\.\*\)\*?|:\w+\*)$/;
function made(address: string, rest: Omit<CodeRoute, 'address' | 'many'>): CodeRoute | null {
  // The line that catches everything else is the page that says "not found".
  if (/^\/?(\*|\$|:\w+\(\.\*\)\*?)$/.test(address)) return null;
  const dynamic = /[:$*]/.test(address);
  const re = address.replace(SPLAT, '$1\u0000').split('/').map((x) => (x === '\u0000' ? '\u0000' : /^[:$]/.test(x) ? (x.endsWith('?') ? '\u0001' : '[^/]+') : x.replace(/[.*+?^${}()|[\]\\]/g, '\\$&'))).join('/').replace(/\/\u0000/g, '(?:/.*)?').replace(/\/\u0001/g, '(?:/[^/]+)?');
  return { address, many: dynamic ? new RegExp(`^${re}/?$`, 'i') : null, ...rest };
}

/** From `<Route` to the end of that tag, over whatever stands inside its braces. */
function tagEnd(text: string, from: number): number {
  let depth = 0;
  for (let i = from; i < text.length; i++) {
    const ch = text[i]!;
    if (ch === '"' || ch === "'" || ch === '`') i = stringEnd(text, i);
    else if (ch === '{') depth++;
    else if (ch === '}') depth--;
    else if (ch === '>' && depth === 0) return i;
  }
  return -1;
}

/** The components a piece of code shows, in capitals as React wants them, and the files it loads by itself. */
const shown = (code: string): string[] => [...new Set([...[...code.matchAll(/<([A-Z]\w*)/g)].map((m) => m[1]!), ...[...code.matchAll(/\b(?:component|Component)["']?\s*[:=]\s*\{?\s*([A-Z]\w*)/g)].map((m) => m[1]!), ...[...code.matchAll(/import\(\s*["'`]([^"'`]+)["'`]/g)].map((m) => m[1]!)])];

function inJsx(file: string, text: string): CodeRoutes {
  const routes: CodeRoute[] = [];
  let sure = true;
  const above: string[] = [];
  for (const m of text.matchAll(/<Route\b|<\/Route>/g)) {
    if (m[0] === '</Route>') {
      above.pop();
      continue;
    }
    const end = tagEnd(text, m.index + 6);
    if (end < 0) return { routes, sure: false };
    const tag = text.slice(m.index + 6, end);
    const closed = tag.trimEnd().endsWith('/');
    const said = /(?:^|\s)path=(?:"([^"]*)"|'([^']*)'|\{\s*(["'`])([^"'`$]*)\3\s*\})/.exec(tag);
    const path = said ? (said[1] ?? said[2] ?? said[4]!) : null;
    const parent = above[above.length - 1] ?? '';
    if (path === null && /(?:^|\s)path=/.test(tag)) sure = false;
    const own = path === null ? parent : join(parent, path);
    if (!closed) above.push(own);
    const inside = closed ? '' : text.slice(end + 1, text.indexOf('</Route>', end));
    // With pages inside it, this one is only the frame around them, unless a page says it is the first (index).
    const frame = /<Route\b/.test(inside);
    if (path === null && !/(?:^|\s)index\b/.test(tag)) continue;
    if (frame && /<Route\b[^>]*\sindex\b/.test(inside)) continue;
    const r = made(own || '/', { file, line: lineAt(text, m.index), shows: shown(tag + (frame ? '' : inside)), sendsTo: /<Navigate\b[^>]*\bto=\{?["'`]([^"'`]+)/.exec(tag)?.[1] ?? null });
    if (r) routes.push(r);
  }
  return { routes, sure };
}

function inObjects(file: string, text: string): CodeRoutes {
  const routes: CodeRoute[] = [];
  let sure = true;
  interface Open { start: number; path: string | null; index: boolean; at: number }
  const above: Open[] = [];
  const base = () => above.reduce((p, o) => (o.path === null ? p : join(p, o.path)), '');
  for (let i = 0; i < text.length; i++) {
    const ch = text[i]!;
    if (ch === '"' || ch === "'" || ch === '`') i = stringEnd(text, i);
    else if (ch === '{') above.push({ start: i, path: null, index: false, at: i });
    else if (ch === '}') {
      const o = above.pop();
      if (!o || (o.path === null && !o.index)) continue;
      const code = text.slice(o.start, i);
      const own = code.split(/\bchildren\s*:/)[0]!;
      const address = o.path === null ? base() || '/' : join(base(), o.path);
      if (/\bchildren\s*:/.test(code) && (/\bindex\s*:\s*true|\bpath\s*:\s*(["'`])\1/.test(code.slice(own.length)))) continue;
      const r = made(address, { file, line: lineAt(text, o.at), shows: shown(own), sendsTo: /\bredirect\s*:\s*(?:\{[^}]*path\s*:\s*)?["'`]([^"'`]+)/.exec(own)?.[1] ?? /<Navigate\b[^>]*\bto=\{?["'`]([^"'`]+)/.exec(own)?.[1] ?? null });
      if (r) routes.push(r);
    } else if (/[\w$]/.test(ch) && !/[\w$.]/.test(text[i - 1] ?? '')) {
      const word = /^[\w$]+/.exec(text.slice(i, i + 40))![0];
      const top = above[above.length - 1];
      if (top && word === 'path') {
        const v = /^path\s*:\s*(["'`])([^"'`$]*)\1/.exec(text.slice(i, i + 200));
        if (v) {
          top.path = v[2]!;
          top.at = i;
        } else if (/^path\s*:/.test(text.slice(i, i + 20))) sure = false;
      }
      if (top && /^index\s*:\s*true/.test(text.slice(i, i + 20))) {
        top.index = true;
        top.at = i;
      }
      i += word.length - 1;
    }
  }
  return { routes, sure };
}

/** `createFileRoute('/blog/$slug')`: one address in each file. `_app` and `(shop)` are only folders. */
function inTanstack(file: string, text: string): CodeRoute[] {
  return [...text.matchAll(/createFileRoute\(\s*["'`]([^"'`]+)["'`]/g)].flatMap((m) => {
    const address = `/${m[1]!.split('/').filter((x) => x && !x.startsWith('_') && !/^\(.*\)$/.test(x)).join('/')}`;
    // The page itself: when the file moves, this is what moved. `throw redirect({ to })` at the start sends everybody on.
    const code = text.slice(m.index);
    return made(address, { file, line: lineAt(text, m.index), shows: [], sendsTo: /beforeLoad\s*:\s*(?:async\s*)?\(\s*\)\s*=>\s*\{?\s*(?:throw\s+)?(?:Route\.)?redirect\(\{[^}]*\b(?:to|href)\s*:\s*["'`]([^"'`]+)/.exec(code)?.[1] ?? null }) ?? [];
  });
}

/** `route("prices", "./prices.tsx")` in React Router's own routes.ts, with `index(…)`, `layout(…)` and `prefix(…)`. */
function inRoutesFile(file: string, text: string): CodeRoutes {
  const routes: CodeRoute[] = [];
  let sure = true;
  const above: Array<{ close: number; at: string }> = [];
  for (const m of text.matchAll(/(?<!\w|\w\.)(route|index|layout|prefix)\(\s*(?:(["'`])([^"'`]*)\2)?\s*(,\s*(["'`])([^"'`]*)\5)?/g)) {
    while (above.length && above[above.length - 1]!.close < m.index) above.pop();
    const parent = above[above.length - 1]?.at ?? '';
    const [kind, first, second] = [m[1]!, m[3], m[6]];
    if (first === undefined) {
      sure = false;
      continue;
    }
    const own = kind === 'route' || kind === 'prefix' ? join(parent, first) : parent || '/';
    let depth = 0;
    let close = m.index;
    for (let i = m.index + kind.length; i < text.length; i++) {
      if (text[i] === '(') depth++;
      else if (text[i] === ')' && --depth === 0) {
        close = i;
        break;
      }
    }
    if (kind !== 'index') above.push({ close, at: own === '/' ? '' : own });
    if (kind === 'prefix' || kind === 'layout') continue;
    const r = made(own, { file, line: lineAt(text, m.index), shows: [kind === 'index' ? first : (second ?? '')].filter(Boolean), sendsTo: null });
    if (r) routes.push(r);
  }
  return { routes, sure };
}

/** Every address these files name. */
export function routesIn(files: Iterable<{ path: string; text: string }>): CodeRoutes {
  const routes: CodeRoute[] = [];
  let sure = true;
  for (const { path, text: raw } of files) {
    const text = noComments(raw);
    // Everything after a # is one page to Google: such an app has no addresses at all.
    if (/\b(HashRouter|createHashRouter|createWebHashHistory|useHashLocation)\b/.test(text)) return { routes: [], sure: false };
    const parts: CodeRoutes[] = [];
    if (/<Route\b/.test(text)) parts.push(inJsx(path, text));
    if (/@react-router\/dev\/routes/.test(text)) parts.push(inRoutesFile(path, text));
    else if (/\b(createBrowserRouter|useRoutes|createRouter|RouteRecordRaw|RouteObject)\b/.test(text) && /\bpath\s*:/.test(text)) parts.push(inObjects(path, text));
    if (/createFileRoute\(/.test(text)) parts.push({ routes: inTanstack(path, text), sure: true });
    for (const p of parts) {
      routes.push(...p.routes);
      sure &&= p.sure;
    }
  }
  return { routes, sure };
}

/** The file a route's component comes from: `Pricing` through its import, or the path it is loaded by. */
export function fileShown(route: CodeRoute, text: string, files: string[]): string | null {
  const from = route.shows.flatMap((name) => {
    if (/[./]/.test(name)) return [name];
    const m = new RegExp(`\\bimport\\s+(?:[\\w$]+\\s*,\\s*)?(?:${name}\\b|\\{[^}]*\\b${name}\\b[^}]*\\})\\s*(?:,\\s*\\{[^}]*\\}\\s*)?from\\s*["']([^"']+)["']|\\b(?:const|let|var)\\s+${name}\\s*=[^;]*?import\\(\\s*["'\`]([^"'\`]+)`).exec(text);
    return m ? [m[1] ?? m[2]!] : [];
  });
  const found = from.flatMap((said) => {
    const tail = said.replace(/^(?:[@~]\/|(?:\.{1,2}\/)+|\/)/, '').replace(/\.(tsx|jsx|ts|js|vue)$/, '');
    return files.find((f) => { const bare = f.replace(/\.(tsx|jsx|ts|js|vue)$/, ''); return bare !== f && (bare === tail || bare.endsWith(`/${tail}`) || bare.endsWith(`/${tail}/index`)); }) ?? [];
  });
  // <Layout><Pricing /></Layout>: the page is the one that lives with the pages.
  return found.find((f) => /(^|\/)(pages|views|routes|screens)\//i.test(f)) ?? found[found.length - 1] ?? null;
}
