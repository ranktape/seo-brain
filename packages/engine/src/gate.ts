import { oneTemplate } from './templates';
import { filesDecide, fileShown, mayRoute, ROUTE_WORDS, routesIn, type CodeRoute } from './coderoutes';
import { guardText } from './guard';
import { madeCheck } from './made';
import { PACE_WHY, type PaceReport } from './pace';
import { allowed, parseRobots } from './robots';
import { isList, isToml, neverRuns, rulesIn } from './neverruns';
import { addressOf, isHtmlPage, isPageFile, isShared, moveOf, saysMoves, takesOver } from './sitefiles';
import type { Theme } from './theme';

/**
 * The gate: what does this change do to the site's place on Google? Every other check looks at a page as it is. This one
 * looks at the difference between what is live and what is about to be, because the costly mistakes are made there: a
 * page taken away with nothing in its place, a noindex that was only for a test, one canonical address for every page.
 *
 * It stops only for what it can prove from the files, and says the rest as notes. It never opens the network, so an AI
 * can run it after every change.
 */
export interface GateChange {
  path: string;
  /** its path before, when it was renamed */
  from?: string;
  /** what is live (null: a new file) and what is here now (null: the file is gone) */
  was: string | null;
  now: string | null;
}
export interface GateInput {
  changes: GateChange[];
  /** every file of the site as it is now */
  files: string[];
  read: (path: string) => string;
  /** files that hold these words, letter by letter */
  grep: (words: string) => string[];
  theme?: Theme | null;
  /** how many new pages may go live, when somebody counted (pace.ts) */
  pace?: PaceReport | null;
}
export type GateId = 'gone' | 'asleep' | 'house' | 'hidden' | 'shut' | 'wrong-main' | 'untitled' | 'twin' | 'double' | 'schema' | 'rating' | 'no-map' | 'fresh-date' | 'copies' | 'burst' | 'made-up' | 'dead-link' | 'unlinked' | 'tells';
export interface GateFinding {
  id: GateId;
  /** what is asked for by name in `ranktape gate ok <key>` */
  key: string;
  /** true: the work isn't done while this stands. false: worth a look */
  stop: boolean;
  file: string;
  line: number;
  what: string;
  fix: string;
  /** the rule it rests on, in rulebook.ts */
  claim?: string;
}
export interface GateReport {
  ok: boolean;
  /** pages that are new, changed or gone */
  pages: number;
  stops: GateFinding[];
  notes: GateFinding[];
}

const PRIVATE = /(^|\/)(log-?in|sign-?(in|up|out)|register|account|dashboard|admin|app|checkout|cart|basket|thank[\w-]*|success|confirm|verify|reset|unsubscribe|preview|drafts?|staging|internal|private|test|search|settings|profile|auth|404|500|error)(\/|\.|$)/i;
/** Written for a copy that isn't the live one: a preview, a test server. */
const ENV = /process\.env|import\.meta\.env|NODE_ENV|VERCEL_ENV|CONTEXT|\bpreview\b|\bstaging\b|isProd|production|vercel\.app|netlify\.app|pages\.dev/i;
const COMMENT = /^\s*(\/\/|\*|\/\*|#(?!\s*\w+:)|<!--|\{\/\*)/;

const linesOf = (text: string) => text.split('\n');
/** The lines that weren't there before, numbered from 1. */
function newLines(was: string | null, now: string): Map<number, string> {
  const before = new Map<string, number>();
  for (const l of linesOf(was ?? '')) before.set(l.trim(), (before.get(l.trim()) ?? 0) + 1);
  const out = new Map<number, string>();
  linesOf(now).forEach((l, i) => {
    const t = l.trim();
    const n = before.get(t) ?? 0;
    if (n > 0) before.set(t, n - 1);
    else if (t) out.set(i + 1, l);
  });
  return out;
}
/** This line only counts for some hosts: `if (host is staging)`, `has: [{ type: 'host' }]`. Then it isn't the live site by accident. */
function onlySome(text: string, line: number): boolean {
  const above = linesOf(text).slice(Math.max(0, line - 9), line);
  for (let i = above.length - 1; i >= 0; i--) {
    if (/\bif\s*\(.*(host|env|stag|preview|prod)/i.test(above[i]!) || /\bhas\s*:.*['"]host['"]/.test(above[i]!)) return true;
    // Here this rule or function begins: what stands above is about something else.
    if (/^\s*(export\b|(async\s+)?function\b)|["']?\bsource["']?\s*:/.test(above[i]!)) return false;
  }
  return false;
}
/** A switch in a shared file, `{noindex && <meta …>}`: it hides only the pages that ask for it, unless it is on by itself. */
function switched(text: string, line: number): boolean {
  const upTo = linesOf(text).slice(Math.max(0, line - 3), line).join('\n').replace(/\bnoindex\b(?![\s\S]*\bnoindex\b)[\s\S]*$/i, '');
  const name = /(?:\{\s*|=\s*\{?\s*)!{0,2}([\w.]+)\s*(?:&&|\?)[^{}]*$/.exec(upTo)?.[1] ?? /(?:\{[#@%]\s*if\s+|\{\{#if\s+|\bv-if=["'])!{0,2}([\w.]+)[^/]*$/.exec(upTo)?.[1];
  return Boolean(name) && !new RegExp(`\\b${name!.split('.').pop()}\\s*=\\s*true\\b`).test(text);
}
const near = (text: string, line: number, by = 4): string => linesOf(text).slice(Math.max(0, line - 1 - by), line + by).join('\n');

/** The few lines on top of a Markdown page, and what stands under them. */
export function headAndBody(text: string): { head: Map<string, string>; body: string } | null {
  const m = /^\uFEFF?---\r?\n([\s\S]*?)\r?\n---\r?\n?([\s\S]*)$/.exec(text);
  if (!m) return null;
  const head = new Map<string, string>();
  for (const l of m[1]!.split(/\r?\n/)) {
    const kv = /^([\w-]+)\s*:\s*(.*)$/.exec(l);
    if (kv) head.set(kv[1]!.toLowerCase(), kv[2]!.trim().replace(/^(["'])(.*)\1$/, '$2'));
  }
  return { head, body: m[2]! };
}
/** The title somebody wrote into this file, when it stands there in plain words. */
export function titleIn(text: string): string | null {
  const t =
    headAndBody(text)?.head.get('title') ??
    /<title>([^<{]{3,200})<\/title>/i.exec(text)?.[1] ??
    /\bmetadata\b[^=]*=\s*\{[\s\S]{0,400}?\btitle\s*:\s*(["'`])([^"'`$]{3,200})\1/.exec(text)?.[2];
  return t?.trim() || null;
}
const hasTitle = (text: string): boolean => /<title[\s>]|\btitle\s*[:=](?!\s*(?:true|false|string|boolean|z\.|text\()\b)|generateMetadata|<(seo|nextseo|head|helmet|basehead)\b|^#\s+\S/im.test(text);
const plain = (text: string): string =>
  (headAndBody(text)?.body ?? text)
    .replace(/<(script|style)[\s\S]*?<\/\1>/gi, ' ')
    .replace(/^(import|export)\s.*$/gm, ' ')
    .replace(/<[^>]+>|\{[^{}]*\}/g, ' ')
    .replace(/\s+/g, ' ')
    .trim();
/** What a reader sees of it, line by line where it was: no comments, and no code samples, where example.com is the right name. */
function onPage(path: string, text: string): string {
  const blank = (m: string) => m.replace(/[^\n]/g, ' ');
  // "Set it with `TODO`" is a forgotten one, wherever it stands. "It finds `// TODO: rename`" talks about code.
  const sample = (m: string) => (/\b(TODO|FIXME)\b/.test(m) && !/(\/\/|\/\*|#|--)\s*(TODO|FIXME)\b/.test(m) ? m : blank(m));
  // Most of what a component is given nobody reads. These are read. An example in a form field ("you@example.com") is help, not a leftover.
  const unread = (a: string, k: string) => (/^(href|src|alt|title|subtitle|heading|content|text|quote|name|author|label|aria-label|caption|description)$/i.test(k) ? a : blank(a));
  const given = (m: string) => m.replace(/([\w:-]+)=("[^"]*"|'[^']*')/g, (a, k: string) => (k === 'name' && /^<[a-z]/.test(m) ? blank(a) : unread(a, k)));
  const t = text.replace(/\bplaceholder["']?\s*:\s*("[^"\n]*"|'[^'\n]*')/g, blank).replace(/([\w:-]+)=\{\s*("(?:\\.|[^"\\\n])*"|'(?:\\.|[^'\\\n])*'|`(?:\\.|[^`\\])*`)\s*\}/g, unread)
    .replace(/<!--[\s\S]*?-->/g, blank).replace(/\{?\/\*[\s\S]*?\*\/\}?/g, blank).replace(/<(pre|code)\b[\s\S]*?<\/\1>/gi, sample).replace(/<[A-Za-z][^<>]*>/g, given);
  if (/\.(mdx?|markdown)$/i.test(path)) return t.replace(/^([ \t]*)(```+|~~~+)[\s\S]*?(^[ \t]*\2|(?![\s\S]))/gm, blank).replace(/`[^`\n]+`/g, sample);
  return t.replace(/(^|\s)\/\/.*$/gm, blank);
}
const nice = (list: string[], most = 3): string => (list.length <= most ? list.join(', ') : `${list.slice(0, most).join(', ')} and ${list.length - most} more`);
const drafty = (text: string | null): boolean => /^(true|yes)$/i.test(headAndBody(text ?? '')?.head.get('draft') ?? '') || /^false$/i.test(headAndBody(text ?? '')?.head.get('published') ?? '');

/** Where a page moved is written in one of these, whichever the site has. */
function redirectWords(files: string[], read: (path: string) => string, from: string, to: string): string {
  const has = (re: RegExp) => files.find((f) => re.test(f));
  const next = has(/(^|\/)next\.config\.\w+$/);
  if (next) return `In ${next}, under redirects(): { source: '${from}', destination: '${to}', permanent: true }`;
  const astro = has(/(^|\/)astro\.config\.\w+$/);
  if (astro) return `In ${astro}: redirects: { '${from}': '${to}' }`;
  const nuxt = has(/(^|\/)nuxt\.config\.\w+$/);
  if (nuxt) return `In ${nuxt}: routeRules: { '${from}': { redirect: { to: '${to}', statusCode: 301 } } }`;
  const list = has(/(^|\/)_redirects$/) ?? (has(/(^|\/)netlify\.toml$/) ? 'public/_redirects' : undefined);
  const taker = list && files.includes(list) ? rulesIn(list, read(list)).find((x) => x.all) : undefined;
  if (list) return `In ${list}${taker ? `, above the line “${taker.text}”, or it never runs` : ''}: ${from} ${to} 301`;
  const vercel = has(/(^|\/)vercel\.json$/);
  if (vercel) return `In ${vercel}, under "redirects": { "source": "${from}", "destination": "${to}", "permanent": true }`;
  return `Add a permanent (301) redirect from ${from} to ${to} where your host keeps them`;
}
/** The page that says most of the same in its address. Never the home page: Google reads that as "gone". */
function closest(gone: string, there: Iterable<string>): string | null {
  const parts = (a: string) => new Set(a.toLowerCase().split(/[/\-_.]+/).filter((x) => x.length > 2));
  const mine = parts(gone);
  let best: [number, string] | null = null;
  for (const a of there) {
    if (a === '/' || a === gone) continue;
    const theirs = parts(a);
    const same = [...theirs].filter((x) => mine.has(x)).length;
    const score = same / Math.max(1, Math.min(mine.size, theirs.size));
    if (same && (!best || score > best[0])) best = [score, a];
  }
  return best && best[0] >= 0.5 ? best[1] : null;
}

export function gate(input: GateInput): GateReport {
  const out: GateFinding[] = [];
  const { files, read, grep } = input;
  const add = (f: Omit<GateFinding, 'key' | 'line'> & { key?: string; line?: number }) => {
    const key = f.key ?? `${f.id}:${f.file}`;
    if (!out.some((x) => x.key === key)) out.push({ ...f, key, line: f.line ?? 1 });
  };
  const there = new Set(files);
  // app/…/page.tsx is an address in Next.js. In another framework it is a file somebody called page.
  const notNext = files.some((f) => /(^|\/)package\.json$/.test(f)) && !files.some((f) => /(^|\/)next\.config\.\w+$/.test(f)) && !['"next"', '"vinext"'].some((w) => grep(w).some((f) => /(^|\/)package\.json$/.test(f)));
  // In an app with a router the address is a line of code, and index.html is around every page.
  const routing = filesDecide(files) ? [] : [...new Set(ROUTE_WORDS.flatMap((w) => grep(w)))].filter(mayRoute);
  const routingWas = filesDecide(files) ? [] : [...routing.filter((f) => !input.changes.some((c) => c.path === f)).map((path) => ({ path, text: read(path) })), ...input.changes.filter((c) => c.was && mayRoute(c.from ?? c.path) && ROUTE_WORDS.some((w) => c.was!.includes(w))).map((c) => ({ path: c.path, text: c.was! }))];
  const coded = routing.length + routingWas.length > 0;
  const routes = routesIn(routing.map((path) => ({ path, text: read(path) })));
  const shell = (f: string) => coded && /(^|\/)index\.html$/.test(f) && !/(^|\/)(public|static)\//.test(f);
  const routeOf = new Map<string, string>();
  for (const r of routes.routes) {
    const f = r.many ? null : r.shows.length ? fileShown(r, read(r.file), files) : r.file;
    if (f && !routeOf.has(f)) routeOf.set(f, r.address);
  }
  const at = (f: string): string | null => (shell(f) || (notNext && /(^|\/)app\/(.+\/)?page\.\w+$/.test(f)) ? null : coded && CODE_FILE.test(f) ? (routeOf.get(f) ?? null) : addressOf(f));
  const addresses = new Map<string, string>();
  for (const f of files) {
    const a = at(f);
    if (a) addresses.set(a.toLowerCase(), f);
  }
  for (const r of routes.routes) if (!r.many) addresses.set(r.address.toLowerCase(), addresses.get(r.address.toLowerCase()) ?? r.file);
  const moving = files.filter(saysMoves).map((path) => ({ path, text: read(path) }));
  const isPage = (p: string) => (isPageFile(p) || isHtmlPage(p)) && !shell(p);
  const changed = input.changes.filter((c) => c.was !== c.now || c.from);
  const pages = changed.filter((c) => isPage(c.path) || (c.from && isPage(c.from)));
  const fresh = pages.filter((c) => c.was === null && c.now !== null && !drafty(c.now));

  /** Does this file link to it? Where addresses are written down, the line that makes the page is no link. */
  const links = (f: string, address: string) => new RegExp(`${routing.includes(f) ? '\\b(?:to|href)["\']?\\s*[=:]\\s*\\{?\\s*' : ''}["'\`]${address.replace(/[.*+?^${}()|[\]\\]/g, '\\$&')}["'\`#?/]`).test(read(f));

  // ---- a page that is live and won't be --------------------------------------------------------------------------------
  for (const c of pages) {
    const old = c.from ?? c.path;
    if (c.was === null || (c.now !== null && !c.from) || !isPage(old) || drafty(c.was) || (coded && CODE_FILE.test(old))) continue;
    const address = at(old);
    const now = c.now === null ? null : at(c.path);
    // The same address from another file (page.jsx became page.tsx, a folder in brackets was added): nothing moved.
    if (address && (addresses.has(address.toLowerCase()) || address === now)) continue;
    // It went along with its whole folder, to where we can't say the address: a project was put in order, no page was taken away.
    const tail = old.split('/').slice(-2).join('/');
    if (files.some((f) => f !== old && f.endsWith(`/${tail}`) && isPage(f) && !at(f))) continue;
    const slug = (address ?? old.replace(/\.\w+$/, '').replace(/\/(index|page)$/, '')).split('/').pop()!.replace(/^\d{4}-\d\d-\d\d-/, '');
    if (!slug) continue;
    if (address ? moveOf(address, moving) || moveOf(address, htaccess(moving)) : moving.some((m) => new RegExp(`[/"'\\s]${slug.replace(/[.*+?^${}()|[\]\\]/g, '\\$&')}(?![\\w-])`, 'i').test(m.text))) continue;
    if (grep(address ?? `/${slug}`).some((f) => /\b(aliases|redirect_from|redirects?)\b/.test(read(f)) && !saysMoves(f) && /\.(mdx?|html?|ya?ml|json|toml)$/i.test(f) && inAliases(read(f), slug))) continue;
    // One file that makes many pages may make this one now, and a Markdown page's address is set in a config we can't be sure of.
    const taken = address ? files.find((f) => takesOver(f, address)) : undefined;
    const same = address ? null : files.find((f) => f !== old && isPage(f) && f.replace(/\.\w+$/, '').split('/').pop() === old.replace(/\.\w+$/, '').split('/').pop());
    if (same) continue;
    const left = grep(address && address.length > 1 ? address : `/${slug}`).filter((f) => f !== c.path && /\.(tsx|jsx|ts|js|mdx?|astro|vue|svelte|html?|liquid|json|ya?ml)$/i.test(f) && !saysMoves(f) && !/(^|\/)(CHANGELOG|package(-lock)?)\b/i.test(f));
    const to = now ?? closest(address ?? `/${slug}`, addresses.keys()) ?? '/the-page-that-answers-the-same';
    add({
      id: 'gone',
      stop: Boolean(address) && !taken,
      file: old,
      what: `${address ?? old} is ${now ? `at ${now} now` : 'gone'}, and nothing sends its visitors on. Google drops it, with every link it earned.${left.length ? ` ${left.length === 1 ? 'One file still links' : `${left.length} files still link`} to it: ${nice(left)}.` : ''}${taken ? ` ${taken} may answer in its place: open it to be sure.` : ''}`,
      fix: `${redirectWords(files, read, address ?? `/${slug}`, to)}. Pick the page that answers the same question, not the home page.`,
      claim: 'g-permanent-redirect',
    });
  }

  // The same, where the address is a line of code.
  const before = routesIn(routingWas);
  for (const r of routes.sure && coded ? before.routes : []) {
    if (r.sendsTo || PRIVATE.test(r.address) || routes.routes.some((x) => x.address.toLowerCase() === r.address.toLowerCase())) continue;
    // One address it stood for, to hold against the patterns: "/blog/x" for "/blog/:slug".
    const one = r.address.replace(/[:$]\w+\??/g, 'x').replace(/\/[*$]$/, '/x');
    if (moveOf(one, sending(moving)) || routes.routes.some((x) => x.many?.test(one))) continue;
    // The same page at another address: the component it showed, or the file that was moved.
    const itself = input.changes.find((c) => c.path === r.file);
    const heir = routes.routes.find((x) => !x.sendsTo && !before.routes.some((b) => b.address === x.address) && (x.shows.length ? x.shows.join() === r.shows.join() : x.file === r.file && Boolean(itself?.now)))?.address;
    const to = heir ?? closest(r.address, addresses.keys()) ?? '/the-page-that-answers-the-same';
    const left = r.many ? [] : grep(r.address).filter((f) => CODE_FILE.test(f) && !/\.gen\.\w+$/.test(f) && links(f, r.address));
    const inApp = (x: CodeRoute) => {
      if (!x.shows.length && routesTold(x, routingWas)) return `Or, where the host can't (Lovable can't), in ${itself?.from ?? x.file}: createFileRoute('${x.address}')({ beforeLoad: () => { throw redirect({ to: '${to}', statusCode: 301 }); } })`;
      const keep = /\bvue-router\b/.test(read(x.file)) ? `{ path: '${x.address}', redirect: '${to}' }` : `<Route path="${x.address}" element={<Navigate to="${to}" replace />} />`;
      return `If the host can't do that (Lovable can't), keep the old address in ${x.file}: ${keep}`;
    };
    add({
      id: 'gone',
      key: `gone:${r.address}`,
      stop: true,
      file: r.file,
      line: heir ? routes.routes.find((x) => x.address === heir)!.line : 1,
      what: `${r.address} is ${heir ? `at ${heir} now` : 'gone'}, and nothing sends its visitors on. Google drops it, with every link it earned.${left.length ? ` ${left.length === 1 ? 'One file still links' : `${left.length} files still link`} to it: ${nice(left)}.` : ''}`,
      fix: `${redirectWords(files, read, r.address, to)}. ${inApp(r)}. Pick the page that answers the same question, not the home page.`,
      claim: 'g-permanent-redirect',
    });
  }

  // ---- a redirect that never runs --------------------------------------------------------------------------------------
  if (changed.some((c) => isList(c.path) || isToml(c.path))) {
    const now = moving.filter((m) => isList(m.path) || isToml(m.path));
    const was = now.map((m) => { const c = input.changes.find((x) => x.path === m.path); return { path: m.path, text: c ? (c.was ?? '') : m.text }; });
    const slept = new Set(neverRuns(was).map((x) => `${x.path} ${x.from}`));
    for (const x of neverRuns(now)) {
      // It slept before this change, or the app itself sends that address on.
      if (slept.has(`${x.path} ${x.from}`) || routes.routes.some((y) => y.sendsTo && y.address.toLowerCase() === x.from.toLowerCase())) continue;
      add({
        id: 'asleep',
        key: `asleep:${x.from}`,
        stop: true,
        file: x.path,
        line: x.line,
        what: `The redirect for ${x.from} never runs: “${x.under.text}” in ${x.under.path} takes every address first.`,
        fix: x.path === x.under.path ? 'Put it above that line.' : `Netlify reads ${x.under.path} before ${x.path}. Write it there, above that line: ${x.text}`,
        claim: 'g-permanent-redirect',
      });
    }
  }

  // ---- the whole site at another address --------------------------------------------------------------------------------
  const pairs = new Map<string, { to: string; file: string; line: number }>();
  for (const c of changed) {
    if (!c.was || !c.now || !(isShared(c.path) || saysMoves(c.path) || OWN_ADDRESS.test(c.path))) continue;
    const [before, after] = [ownHosts(c.was, c.path), ownHosts(c.now, c.path)];
    const lost = [...before.keys()].filter((h) => !after.has(h) && !NOT_HOME.test(h));
    const won = [...after.keys()].filter((h) => !before.has(h) && !NOT_HOME.test(h));
    // One out, one in, on the lines where a site says its own name.
    if (lost.length === 1 && won.length === 1 && bare(lost[0]!) !== bare(won[0]!) && !pairs.has(lost[0]!)) pairs.set(lost[0]!, { to: won[0]!, file: c.path, line: after.get(won[0]!)! });
  }
  for (const [from, p] of pairs) {
    if (moving.some((m) => m.text.includes(from) || m.text.includes(from.replace(/\./g, '\\.')))) continue;
    const next = files.find((f) => /(^|\/)next\.config\.\w+$/.test(f));
    add({
      id: 'house',
      key: `house:${from}`,
      stop: true,
      file: p.file,
      line: p.line,
      what: `The site says it lives at ${p.to} now, and nothing here sends the visitors of ${from} on. Every link and every place it earned stays behind.`,
      fix: `${next ? `In ${next}, under redirects(): { source: '/:path*', has: [{ type: 'host', value: '${from}' }], destination: 'https://${p.to}/:path*', permanent: true }` : `Send every address of ${from} to the same one on ${p.to}, for good (301 or 308)`}. If it is done where the site is hosted instead, tell the owner exactly that, and keep it on their word.`,
      claim: 'g-permanent-redirect',
    });
  }

  // ---- what a change hides ---------------------------------------------------------------------------------------------
  for (const c of changed) {
    if (c.now === null) continue;
    const text = c.now;
    const page = isPage(c.path);
    const shared = isShared(c.path) || shell(c.path);
    const config = saysMoves(c.path);
    const added = newLines(c.was, text);
    const address = page ? at(c.path) : null;
    const covers = shared ? 'every page that uses this file' : (address ?? 'this page');
    // The folder that holds every page is called app/ or pages/, which says nothing about this one.
    const apart = PRIVATE.test(address ?? c.path.replace(/^(.*\/)?(app|pages|routes|content)\//i, '')) || drafty(text);

    if (/(^|\/)robots\.txt$/i.test(c.path)) {
      const [before, after] = [parseRobots(c.was ?? ''), parseRobots(text)];
      const shut = [...addresses.keys()].filter((a) => !PRIVATE.test(a) && allowed(before, 'Googlebot', a) && !allowed(after, 'Googlebot', a));
      if (allowed(before, 'Googlebot', '/') && !allowed(after, 'Googlebot', '/')) {
        add({ id: 'shut', stop: true, file: c.path, line: lineOf(text, /^\s*disallow:\s*\/\s*$/im), what: 'robots.txt now tells Google to read nothing on this site.', fix: 'Take out "Disallow: /". Name only the folders nobody should find.', claim: 'g-robots-not-hiding' });
      } else if (shut.length) {
        add({ id: 'shut', stop: true, file: c.path, what: `robots.txt now keeps Google from reading ${nice(shut)}.`, fix: 'Make the rule narrower, so these pages can be read again.', claim: 'g-robots-not-hiding' });
      }
      continue;
    }
    for (const [n, l] of added) {
      if (COMMENT.test(l)) continue;
      const round = near(text, n);
      if (/(^|\/)robots\.(ts|js)$/i.test(c.path) && /disallow['"]?\s*:\s*(\[\s*)?(['"`])\/\2/i.test(l) && !ENV.test(text)) {
        add({ id: 'shut', stop: true, file: c.path, line: n, what: 'This robots file now tells every search engine to read nothing on this site.', fix: "Take out disallow: '/'. Name only the folders nobody should find.", claim: 'g-robots-not-hiding' });
      }
      const hides =
        /<meta[^>]*\bnoindex\b/i.test(l) || /\b(robots|googlebot)\b[^\n]{0,60}\bnoindex\b/i.test(l) || (/\bindex['"]?\s*:\s*false\b/.test(l) && /\b(robots|googlebot|googleBot)\b/.test(round)) || /^\s*noindex\s*[:=]\s*["'{]?true/i.test(l) || (page && (/<\w+\b[^>]*\snoindex\b(?!\s*=\s*\{?["']?false)/i.test(l) || /^\s*noindex\s*\/?>?\s*$/i.test(l))) || (config && /\bnoindex\b/i.test(l) && /x-robots-tag/i.test(round));
      if (hides && (page || shared || config) && !ENV.test(round) && !onlySome(text, n) && !(page && apart) && !(shared && switched(text, n))) {
        const fresh = page && c.was === null && !c.from;
        add({
          id: 'hidden',
          stop: !fresh && (!config || !/"?(source|for|key)"?/.test(round) || /\(\.\*\)|\/\*|:path\*/.test(round)),
          file: c.path,
          line: n,
          what: fresh ? `${covers} is new and says noindex: Google will not show it.` : `A noindex went in: ${covers} will leave Google.`,
          fix: 'Take it out. If the owner asked for this page to be hidden, say so to them and keep it.',
          claim: 'g-noindex-needs-crawl',
        });
      }
      const main = /rel=["']canonical["'][^>]*href=["']([^"'{}$]+)["']|href=["']([^"'{}$]+)["'][^>]*rel=["']canonical["']/i.exec(l) ?? /\bcanonical(?:_?url)?['"]?\s*[:=]\s*["'`]([^"'`${}]+)["'`]/i.exec(l);
      const said = main?.[1] ?? main?.[2];
      if (said && (page || shared)) {
        const path = said.replace(/^https?:\/\/[^/]+/i, '').replace(/[?#].*$/, '').replace(/\.html?$/i, '').replace(/\/index$/, '').replace(/\/+$/, '') || '/';
        const home = path === '/' && !said.startsWith('.');
        if (shared && home) {
          add({ id: 'wrong-main', stop: true, file: c.path, line: n, what: `Every page that uses ${c.path} now names the home page as its main address. Google may drop all the others as copies of it.`, fix: 'Set the main address page by page, each its own, or take this line out.', claim: 'g-canonical-strong' });
        } else if (page && address && !said.startsWith('.') && path.toLowerCase() !== address.toLowerCase()) {
          add({ id: 'wrong-main', stop: true, file: c.path, line: n, what: `${address} now names ${path} as its main address, so Google shows that one instead.`, fix: `Point it at itself: ${said.replace(/^(https?:\/\/[^/]+)?.*$/i, '$1')}${address}`, claim: 'g-canonical-strong' });
        }
      }
      if (/\bratingValue\b|\baggregateRating\b/.test(l) && !/\bratingValue\b|\baggregateRating\b/.test(c.was ?? '') && /ratingValue["']?\s*:\s*["']?\d/.test(near(text, n, 8))) {
        add({ id: 'rating', stop: true, file: c.path, line: n, what: 'A star rating was written into the code by hand.', fix: 'Ask the owner where it comes from. Real, and shown on this page: keep it. Otherwise take it out.', claim: 'g-sd-no-fake-reviews' });
      }
    }

    if ((page || shell(c.path)) && c.was !== null && !c.from && hasTitle(c.was) && !hasTitle(text) && text.trim().length > 40) {
      add({ id: 'untitled', stop: true, file: c.path, what: `${address ?? c.path} had a title and has none now.`, fix: 'Put its title back.' });
    }
    for (const m of text.matchAll(/<script[^>]*application\/ld\+json[^>]*>([\s\S]*?)<\/script>/gi)) {
      const block = m[1]!.trim();
      if (!block.startsWith('{') && !block.startsWith('[')) continue;
      if (/\$\{|\{\{|\{%|<%|<\?|^\{[\w.`(]/.test(block) || (c.was ?? '').includes(block)) continue;
      try {
        JSON.parse(block);
      } catch (e) {
        add({ id: 'schema', stop: true, file: c.path, line: linesOf(text.slice(0, m.index)).length, what: `The structured data here can't be read: ${(e as Error).message.replace(/^JSON Parse error: /, '')}.`, fix: 'Repair the JSON. A comma or a quote is wrong.' });
      }
    }

    // A new date on old words.
    const [a, b] = [headAndBody(c.was ?? ''), headAndBody(text)];
    if (page && a && b && !drafty(c.was)) {
      const years = (s: string) => s.replace(/\b20\d\d\b/g, 'YEAR').replace(/\s+/g, ' ').trim();
      const sameWords = years(a.body) === years(b.body);
      const dates = [...b.head].filter(([k, v]) => /^(date|updated|lastmod|last_?modified|last-modified|modified|updated_?at|updated_?date|pub_?date|published|publish_?date|published_?at)$/.test(k) && a.head.has(k) && Date.parse(v) - Date.parse(a.head.get(k)!) > A_MONTH);
      const others = [...b.head].some(([k, v]) => !dates.some(([d]) => d === k) && years(a.head.get(k) ?? '') !== years(v));
      const title = /\b20\d\d\b/.test(b.head.get('title') ?? '') && a.head.get('title') !== b.head.get('title');
      if (sameWords && !others && (dates.length || title)) {
        add({ id: 'fresh-date', stop: true, file: c.path, line: lineOf(text, new RegExp(`^${title ? 'title' : dates[0]![0]}\\s*:`, 'im')), what: `${title ? 'The year in the title' : 'The date'} is new and the words under it are not.`, fix: 'Put the old one back, or update what the page says first.', claim: 'g-hc-no-fake-dates' });
      }
    }

    // What reads as made up: only on lines this change brought.
    if (page || isPage(c.path)) {
      const before = new Set(guardText(c.path, onPage(c.path, c.was ?? ''), input.theme ?? null).map((g) => g.found));
      for (const g of guardText(c.path, onPage(c.path, text), input.theme ?? null)) {
        if (!added.has(g.line) || before.has(g.found)) continue;
        if (g.severity === 'fail' && (g.kind === 'placeholder' || g.kind === 'fake')) add({ id: 'made-up', key: `made-up:${c.path}:${g.found}`, stop: true, file: c.path, line: g.line, what: `"${g.found}" stands on this page.`, fix: g.why });
        else if (g.kind === 'words' && g.severity === 'fail') add({ id: 'tells', key: `tells:${c.path}:${g.found}`, stop: false, file: c.path, line: g.line, what: `"${g.found}" reads as written by a machine.`, fix: "Say it the way you'd say it to a customer." });
      }
      for (const [n, l] of added) {
        for (const m of l.matchAll(/(?:href|to)=["'](\/[^"'#?{}$]*)["']|(?<!!\[[^\]]*)\]\((\/[^)\s#?]*)\)/g)) {
          const to = (m[1] ?? m[2])!.replace(/\.html?$/i, '').replace(/\/+$/, '') || '/';
          if (reaches(to, { addresses, files, there, moving }) || routes.routes.some((r) => r.many?.test(to)) || (coded && !routes.sure)) continue;
          add({ id: 'dead-link', key: `dead-link:${to}`, stop: false, file: c.path, line: n, what: `This links to ${to}, and ${coded ? 'no route here answers it' : 'no file here makes that page'}.`, fix: 'Check the address.' });
        }
      }
    }
  }

  const maps = changed.filter((c) => c.now === null && /(^|\/)sitemap(-index)?\.(xml|ts|js|tsx)$/i.test(c.path));
  if (maps[0] && !files.some((f) => /(^|\/)(sitemap[\w-]*\.\w+|[\w-]*sitemap[\w-]*\.(config\.\w+|xml\.\w+|ts|js|mjs))$/i.test(f)) && !grep('@astrojs/sitemap').length && !grep('next-sitemap').length)
    add({ id: 'no-map', stop: true, file: maps[0].path, what: 'The sitemap is gone.', fix: 'Put it back, or make it another way: it is how search engines find new pages.', claim: 'g-sitemap-discover' });

  // ---- pages that are new ------------------------------------------------------------------------------------------------
  const titles = new Map<string, string>();
  for (const c of fresh) {
    const address = at(c.path);
    const title = titleIn(c.now!);
    if (title && title.length > 7) {
      const twin = titles.get(title.toLowerCase()) ?? grep(title).find((f) => f !== c.path && isPage(f) && titleIn(read(f))?.toLowerCase() === title.toLowerCase());
      titles.set(title.toLowerCase(), c.path);
      // A page in another language, or a second version of the docs, keeps the title on purpose.
      if (twin && !otherShelf(twin, c.path)) add({ id: 'twin', key: `twin:${title.toLowerCase()}`, stop: true, file: c.path, what: `It has the same title as ${twin}: "${title}".`, fix: 'Say in the title what only this page has. If both answer the same question, keep one.', claim: 'g-one-address' });
    }
    if (address && address !== '/' && !grep(address).some((f) => f !== c.path && !/sitemap/i.test(f) && !/\.gen\.\w+$/.test(f) && (!routing.includes(f) || links(f, address))))
      add({ id: 'unlinked', stop: false, file: c.path, what: `No page links to ${address} yet.`, fix: 'Link to it from the page people read just before they need it.' });
  }
  // One new page that says what an old one says, and the old one is still open: two of ours for one question.
  for (const c of fresh) {
    const address = at(c.path);
    if (!address || address === '/') continue;
    const mine = new Set(fours(plain(c.now!)));
    if (mine.size < 12) continue;
    const lines = [...new Set(proseIn(c.now!))].sort((x, y) => y.length - x.length).slice(0, 12);
    const others = new Set(lines.flatMap((l) => grep(l)).filter((f) => f !== c.path && isPage(f) && at(f) && !otherShelf(f, c.path) && !changed.some((x) => x.path === f && x.was === null)));
    const same = [...others].filter((f) => {
      const text = read(f);
      const theirs = fours(plain(text));
      return theirs.length >= 12 && theirs.filter((x) => mine.has(x)).length / theirs.length >= 0.7 && !moveOf(at(f)!, moving) && !drafty(text) && !/canonical/i.test(`${text}${c.now}`);
    });
    if (!same.length) continue;
    const old = same.map((f) => at(f)!);
    add({
      id: 'double',
      stop: true,
      file: c.path,
      what: `${address} says what ${nice(old)} already ${old.length === 1 ? 'says' : 'say'}, and ${old.length === 1 ? 'both are' : 'all of them are'} open. Google shows one of them, and it may be the old one.`,
      fix: `If ${address} takes ${old.length === 1 ? 'its' : 'their'} place: ${redirectWords(files, read, old[0]!, address)}${old.length > 1 ? ', and the same for the others' : ''}. Then take the old ${old.length === 1 ? 'address' : 'addresses'} out of the sitemap and the links. If each should stay, say in each what only it can say.`,
      claim: 'g-one-address',
    });
  }
  if (fresh.length >= 3) {
    const made = madeCheck(fresh.map((c) => ({ url: c.path, title: titleIn(c.now!) ?? c.path, text: `${heads(c.now!)} ${plain(c.now!)}` })));
    for (const g of made.groups.filter((x) => !x.pages.every((p, _, all) => p === all[0] || otherShelf(p.url, all[0]!.url))))
      add({ id: 'copies', key: `copies:${g.shared}`, stop: true, file: g.pages[0]!.url, what: `${g.pages.length} new pages are one page with a word swapped (${nice(g.pages.map((p) => p.swap || p.url))}). ${Math.round(g.same * 100)}% of their words are the same.`, fix: 'Keep the ones where you can say something only true there, and drop the rest.', claim: 'g-no-mass-ai-pages' });
  }
  // One file that makes many pages, new, or with new rows in its list.
  const wasOf = new Map(input.changes.map((c) => [c.path, c.was ?? '']));
  const manyFrom = (f: string) => (/[[$]/.test(f) && (isPageFile(f) || takesOverAny(f))) || (coded && CODE_FILE.test(f) && routes.routes.some((r) => r.many && fileShown(r, read(r.file), files) === f)) || routes.routes.some((r) => r.many && !r.shows.length && r.file === f);
  const lists = changed.filter((c) => c.now !== null && /\.(ts|js|mjs|json)$/i.test(c.path) && !manyFrom(c.path)).flatMap((c) => grep(c.path.split('/').pop()!.replace(/\.\w+$/, '')).filter((f) => manyFrom(f)));
  for (const f of new Set([...changed.filter((c) => c.now !== null && manyFrom(c.path)).map((c) => c.path), ...lists])) {
    const look = (text: string, reads: (path: string) => string) => oneTemplate({ path: f, text, read: reads, files, prose: plain });
    const now = look(read(f), read);
    if (!now || now.own >= OWN_WORDS || now.shared < 20) continue;
    const then = wasOf.get(f) === '' ? null : look(wasOf.get(f) ?? read(f), (x) => wasOf.get(x) ?? read(x));
    if (now.rows - (then?.rows ?? 0) < 3) continue;
    add({
      id: 'copies',
      key: `copies:${f}`,
      stop: true,
      file: f,
      what: `${now.rows} pages from one template (${nice(now.names)}), and each has ${now.own} ${now.own === 1 ? 'word' : 'words'} of its own. The other ${now.shared} are the same on all of them.`,
      fix: 'Google calls these doorways and drops them together. Make one page that names them all. A page of its own only where the owner gives you something true only there: how to get there, who works there, what it costs there. Ask them for it.',
      claim: 'g-no-doorways',
    });
  }
  const p = input.pace;
  if (p && p.verdict === 'slow' && fresh.length >= 10 && fresh.length > p.weekCap)
    add({ id: 'burst', key: 'burst', stop: true, file: fresh[0]!.path, what: `${fresh.length} new pages at once. ${p.says}`, fix: `Ship the best ${Math.max(1, p.allowed)} and keep the rest as drafts. ${PACE_WHY.split('.')[0]}.` });

  const stops = out.filter((f) => f.stop);
  return { ok: !stops.length, pages: pages.length, stops, notes: out.filter((f) => !f.stop) };
}

const routesTold = (r: CodeRoute, files: Array<{ path: string; text: string }>) => files.some((f) => f.path === r.file && /createFileRoute\(/.test(f.text));
/** Fewer words of its own than this, and a page is the others with a name swapped. One true sentence has about a dozen. */
const OWN_WORDS = 8;
/** What a page says about itself on its frame, `<Base title="…" description="…">`: on a short page that is half of it. */
const heads = (text: string): string => [...text.matchAll(/\b(?:title|description)=\{?["'`]([^"'`]+)/g)].map((m) => m[1]!).join(' ');
/** A file in brackets or with a $ that makes pages: app/[town]/page.tsx is one, and so is its content. */
const takesOverAny = (f: string): boolean => /(^|\/)(app|pages|routes)\/(.*\/)?(\[[^/]+\](\/page)?|[^/]*\$[^/]*)\.(tsx|jsx|ts|js|astro|vue|svelte|mdx?)$|\[[^/]+\]\/\+page\.svelte$/i.test(f) && !/(^|\/)api\//.test(f);
/** A file that is part of the app: where addresses live in code, its name says nothing about its address. */
const CODE_FILE = /\.(tsx|jsx|ts|js|mjs|vue)$/i;
/** "Every address gets index.html" is how such an app is served at all. It sends nobody on. */
const sending = (files: Array<{ path: string; text: string }>) => files.map((f) => ({ path: f.path, text: f.text.replace(/^.*\/index\.html.*$/gm, '') }));
/** Two days later is a date put right; months later is an old page made to look new. */
const A_MONTH = 28 * 86_400_000;
/** Four words in a row, all of them: how two texts are held against each other. */
const fours = (text: string): string[] => {
  const w = text.toLowerCase().match(/[\p{L}\p{N}]+/gu) ?? [];
  return w.slice(3).map((_, i) => w.slice(i, i + 4).join(' '));
};
/** The start of each sentence a page has in plain words, as it stands in the file, so git can look it up. */
const proseIn = (text: string): string[] =>
  linesOf(text)
    .flatMap((l) => l.split(/<[^>]+>|\{[^{}]*\}/))
    .map((l) => l.trim().replace(/^[#>*\-\d.\s]+/, ''))
    .filter((l) => l.length >= 40 && /^[\p{L}\p{N}"'“‘]/u.test(l) && (l.match(/ /g)?.length ?? 0) >= 6 && !/^(import|export|const|let|return)\b/.test(l))
    .map((l) => l.slice(0, 60));

/** The files where a site writes down its own address, besides layouts and settings. */
const OWN_ADDRESS = /(^|\/)(robots|sitemap|site|seo|metadata|constants|site[-_.]?(config|metadata|data)|config\/(site|seo|index))\.\w+$/i;
const SAYS_OWN = /\b(metadataBase|site_?url|base_?url|app_?url|canonical\w*|sitemap|domain|host)\b|\bsite\s*[:=]/i;
/** In a list of a site's own pages every `url` is its own; anywhere else it may be a partner's. */
const OWN_PAGES = /(^|\/)(robots|sitemap)\.\w+$/i;
/** A copy for testing, a made-up name, or somebody else's house. */
const NOT_HOME = /(^|\.)(localhost|example\.\w+|vercel\.app|netlify\.app|pages\.dev|workers\.dev|herokuapp\.com|github\.io|lovable\.app|schema\.org|w3\.org|sitemaps\.org|googleapis\.com|gstatic\.com|google\.com|githubusercontent\.com|github\.com|twitter\.com|x\.com|linkedin\.com|youtube\.com|npmjs\.com)$|^(127|10|192\.168)\.|your-?(site|domain|app)/i;
const bare = (host: string) => host.replace(/^www\./, '');
function ownHosts(text: string, path: string): Map<string, number> {
  const out = new Map<string, number>();
  linesOf(text).forEach((l, i) => {
    if (COMMENT.test(l) || !(SAYS_OWN.test(l.replace(/https?:\/\/\S+/g, '')) || (OWN_PAGES.test(path) && /\burl\b|<loc>/i.test(l)))) return;
    for (const m of l.matchAll(/https?:\/\/([a-z0-9.-]+\.[a-z]{2,})/gi)) if (!out.has(m[1]!.toLowerCase())) out.set(m[1]!.toLowerCase(), i + 1);
  });
  return out;
}
const lineOf = (text: string, re: RegExp): number => {
  const at = text.search(re);
  return at < 0 ? 1 : linesOf(text.slice(0, at)).length;
};
/** Apache writes an address without its first slash, between ^ and $. */
const htaccess = (files: Array<{ path: string; text: string }>) => files.filter((f) => /htaccess$/.test(f.path)).map((f) => ({ path: f.path, text: f.text.replace(/\^\/?([\w-]+(?:\/[\w-]+)*)(?:\\?\.html?)?\/?\??\$/g, ' /$1 ') }));
const inAliases = (text: string, slug: string): boolean => {
  const at = text.search(/\b(aliases|redirect_from|redirects?)\b/);
  return at >= 0 && text.slice(at, at + 600).includes(slug);
};
/** Two pages on different shelves: another language, another version. */
function otherShelf(a: string, b: string): boolean {
  const shelf = (p: string) => p.split('/').filter((x) => /^([a-z]{2}(-[a-z]{2,4})?|v?\d+(\.[\dx]+)*(\.x)?|versioned_docs|version-.+|next|latest)$/i.test(x)).join('/');
  return shelf(a) !== shelf(b);
}
function reaches(to: string, w: { addresses: Map<string, string>; files: string[]; there: Set<string>; moving: Array<{ path: string; text: string }> }): boolean {
  if (to === '/' || w.addresses.has(to.toLowerCase()) || /\.\w{2,5}$/.test(to)) return true;
  if (w.files.some((f) => takesOver(f, to)) || moveOf(to, w.moving)) return true;
  // Markdown pages get their address from a config: a file by that name is enough to stay quiet.
  const last = to.split('/').pop()!.toLowerCase();
  return w.files.some((f) => f.toLowerCase().replace(/\.\w+$/, '').replace(/\/(index|page|\+page|readme)$/, '').split('/').pop()!.replace(/^\d{4}-\d\d-\d\d-|^\d+-/, '') === last);
}
