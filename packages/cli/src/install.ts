import { existsSync, readdirSync, readFileSync, statSync } from 'node:fs';
import { join, relative } from 'node:path';
import { tell } from '@ranktape/engine';

/**
 * Puts the tracking tag into a project's code. Reads the project, finds the one place every page shares, and
 * changes as little as possible. It never touches generated folders, and running it twice changes nothing.
 */

export interface TagInfo {
  src: string;
  site: string;
  /** the address visits are sent to, when it isn't the same place the script came from */
  api?: string;
  attribution?: boolean;
}

export interface Change {
  file: string;
  what: string;
  before: string;
  after: string;
}

export interface InstallPlan {
  /** what the project is built with, in words */
  framework: string;
  /** the folder we worked in, relative to where the command ran */
  dir: string;
  changes: Change[];
  /** already installed, nothing to do */
  already: string[];
  /** a person or agent has to do this part */
  manual?: string;
  warnings: string[];
  /** pages left alone on purpose: their security header lets nothing load from the internet */
  left_out?: string[];
  /** pages left alone because the site keeps them free of trackers (a QR code page, say), or the owner listed them */
  kept_clean?: string[];
}

/** Any analytics or tag on a page, ours included. A site that tracks most pages left the others clean for a reason. */
const TRACKED = /googletagmanager\.com|google-analytics\.com|gtag\(|plausible\.io|simplytics|umami|fathom|posthog|clarity\.ms|hotjar|segment\.(com|io)|mixpanel|\/omh\.js|\/s\.js/i;
const WRITES_PAGES = /(writeFile|writeFileSync|Bun\.write|\.write\()[\s\S]{0,4000}\.html\b|\.html\b[\s\S]{0,4000}(writeFile|writeFileSync|Bun\.write|\.write\()/;

/** A script that writes the pages: the next build throws away whatever was added to them by hand. */
export function pageWriters(dir: string): string[] {
  return walk(dir, (n) => /\.(m?[jt]s|cjs|py|rb|sh)$/.test(n) && !/\.(test|spec|min)\./.test(n), 400, 3)
    .filter((f) => !/(^|[\\/])(dist|build|out|coverage|vendor|tests?|__tests__)[\\/]/.test(relative(dir, f)))
    .filter((f) => {
      const text = read(f) ?? '';
      return text.length < 400_000 && WRITES_PAGES.test(text) && /<\/head\s*>|<head\b/i.test(text) && !/omh\.js|data-site=/.test(text);
    })
    .map((f) => relative(dir, f));
}

export const tagFor = (t: TagInfo): string => `<script defer src="${t.src}"${t.api ? ` data-api="${t.api}"` : ''} data-site="${t.site}"${t.attribution ? ' data-attribution="true"' : ''}></script>`;

const SKIP_DIRS = new Set(['node_modules', '.git', 'dist', 'build', 'out', '.next', '.nuxt', '.output', '.svelte-kit', '.vercel', '.netlify', '.cache', '.turbo', 'coverage', 'vendor', 'tmp', 'temp', '_site', '.ranktape', '.agents', '.claude', '.cursor', 'target', '__pycache__', '.venv', 'venv', 'storybook-static', 'test', 'tests', '__tests__', 'fixtures', 'examples']);

function read(file: string): string | null {
  try {
    return readFileSync(file, 'utf8');
  } catch (e) {
    tell('[install] reading a file', file, e);
    return null;
  }
}

export function walk(dir: string, match: (name: string) => boolean, limit = 3000, depth = 8): string[] {
  const out: string[] = [];
  const go = (d: string, level: number) => {
    if (out.length >= limit || level > depth) return;
    let names: string[];
    try {
      names = readdirSync(d).sort();
    } catch (e) {
      tell('[install] listing a folder', d, e);
      return;
    }
    for (const name of names) {
      if (out.length >= limit) return;
      const full = join(d, name);
      let st;
      try {
        st = statSync(full);
      } catch (e) {
        tell('[install] looking at a file', full, e);
        continue;
      }
      if (st.isDirectory()) {
        if (!SKIP_DIRS.has(name) && !name.startsWith('.')) go(full, level + 1);
      } else if (st.size < 3_000_000 && match(name)) out.push(full);
    }
  };
  go(dir, 0);
  return out;
}

interface PackageJson {
  dependencies?: Record<string, string>;
  devDependencies?: Record<string, string>;
  workspaces?: unknown;
}

export function readDeps(dir: string): Record<string, string> | null {
  const raw = read(join(dir, 'package.json'));
  if (!raw) return null;
  try {
    const p = JSON.parse(raw) as PackageJson;
    return { ...p.dependencies, ...p.devDependencies };
  } catch {
    return null;
  }
}

const has = (deps: Record<string, string> | null, re: RegExp) => Boolean(deps && Object.keys(deps).some((k) => re.test(k)));

/** The first of these that exists. */
function first(dir: string, names: string[]): string | null {
  for (const n of names) {
    const p = join(dir, n);
    if (existsSync(p)) return p;
  }
  return null;
}

// ---- changing one file ----------------------------------------------------------------------------

const OUR_SRC = /(["'`])[^"'`\s]*\/(?:tape|js\/omh)\.js\1/;

/** The tag is here already. If it points at an old address (like localhost), update it. */
function updateExisting(text: string, t: TagInfo): string | null {
  if (!OUR_SRC.test(text)) return null;
  let next = text.replace(OUR_SRC, `"${t.src}"`);
  next = next.replace(/data-site=(["'`])[^"'`]*\1/, `data-site="${t.site}"`);
  return next;
}

function indentOf(line: string): string {
  return line.match(/^\s*/)?.[0] ?? '';
}

/** Right before </head>, at the same depth as what's above it. */
export function beforeHeadEnd(text: string, tag: string): string | null {
  const at = text.search(/<\/head\s*>/i);
  if (at < 0) return null;
  const lineStart = text.lastIndexOf('\n', at) + 1;
  const onOwnLine = text.slice(lineStart, at).trim() === '';
  if (!onOwnLine) return `${text.slice(0, at)}${tag}${text.slice(at)}`;
  const closing = text.slice(lineStart, at);
  const prev = text.slice(text.lastIndexOf('\n', lineStart - 2) + 1, lineStart - 1);
  const indent = prev.trim() ? indentOf(prev) : `${closing}  `;
  return `${text.slice(0, lineStart)}${indent}${tag}\n${text.slice(lineStart)}`;
}

/** Inside a <head> in JSX (a layout), or a new one right after <html>. */
export function intoJsxHead(text: string, tag: string): string | null {
  const open = text.match(/^([ \t]*)<(head|Head)(\s[^>]*)?>[ \t]*$/m);
  if (open && open.index !== undefined) {
    const end = open.index + open[0].length;
    return `${text.slice(0, end)}\n${open[1]}  ${tag}${text.slice(end)}`;
  }
  const inline = text.match(/<(head|Head)(\s[^>]*)?>/);
  if (inline && inline.index !== undefined && !/\/>$/.test(inline[0])) {
    const end = inline.index + inline[0].length;
    return `${text.slice(0, end)}${tag}${text.slice(end)}`;
  }
  const html = text.match(/^([ \t]*)<html(\s[^>]*)?>[ \t]*$/m);
  if (html && html.index !== undefined) {
    const end = html.index + html[0].length;
    const i = html[1]!;
    return `${text.slice(0, end)}\n${i}  <head>\n${i}    ${tag}\n${i}  </head>${text.slice(end)}`;
  }
  return null;
}

// ---- security headers ------------------------------------------------------------------------------

/**
 * A policy that lets the page load and send nothing beyond itself: default-src 'none', with no address for scripts or
 * for sending data. Pages like that (an app's built-in panel, a printable view) are sealed on purpose, so they
 * get no tag and their policy stays as it is.
 */
export function sealedPolicy(policy: string): boolean {
  const parts = policy.split(';').map((p) => p.trim().toLowerCase()).filter(Boolean);
  const values = (name: string) => parts.find((p) => p.split(/\s+/)[0] === name)?.split(/\s+/).slice(1);
  if (!values('default-src')?.includes("'none'")) return false;
  const reaches = (v?: string[]) => Boolean(v?.some((x) => /^(https?:|\*|'self'|wss?:)/.test(x) || /^[a-z0-9.-]+\.[a-z]{2,}/.test(x)));
  return !reaches(values('connect-src')) && !reaches(values('script-src')) && !reaches(values('script-src-elem'));
}

/** A page's own policy, from <meta http-equiv="Content-Security-Policy" content="…"> in either order. */
function metaPolicy(html: string): string | undefined {
  return (
    html.match(/<meta[^>]+http-equiv=["']Content-Security-Policy["'][^>]*content=["']([^"']+)["']/i)?.[1] ??
    html.match(/<meta[^>]+content=["']([^"']+)["'][^>]*http-equiv=["']Content-Security-Policy["']/i)?.[1]
  );
}

/** A route pattern from vercel.json ("/app/(.*)", "/docs/:path*") as a regular expression. */
function routeRegex(source: string): RegExp {
  const pieces = source.split(/(\(\.\*\)|:\w+\*|:\w+|\*)/);
  const body = pieces.map((p) => (/^(\(\.\*\)|:\w+\*|\*)$/.test(p) ? '.*' : /^:\w+$/.test(p) ? '[^/]+' : p.replace(/[.*+?^${}()|[\]\\]/g, '\\$&'))).join('');
  return new RegExp(`^${body}$`);
}

/** The routes a vercel.json seals with its headers. */
function sealedRoutes(root: string): RegExp[] {
  const text = read(join(root, 'vercel.json'));
  if (!text) return [];
  try {
    const j = JSON.parse(text) as { headers?: Array<{ source?: string; headers?: Array<{ key?: string; value?: string }> }> };
    return (j.headers ?? []).flatMap((h) => {
      const csp = h.headers?.find((x) => /^content-security-policy$/i.test(x.key ?? ''))?.value;
      return h.source && csp && sealedPolicy(csp) ? [routeRegex(h.source)] : [];
    });
  } catch {
    return [];
  }
}

/** Lets one more address through a Content-Security-Policy, for scripts and for sending data. Returns the same text if nothing is needed. */
export function allowInPolicy(policy: string, origin: string): string {
  if (sealedPolicy(policy)) return policy;
  const parts = policy.split(';').map((p) => p.trim()).filter(Boolean);
  const names = parts.map((p) => p.split(/\s+/)[0]!.toLowerCase());
  const def = names.indexOf('default-src');
  const covered = (values: string[]) => values.includes(origin) || values.includes('*') || values.includes('https:');
  const out = [...parts];
  for (const name of ['script-src', 'script-src-elem', 'connect-src']) {
    const i = names.indexOf(name);
    if (i >= 0) {
      const values = out[i]!.split(/\s+/).slice(1);
      if (!covered(values)) out[i] = `${out[i]} ${origin}`;
    } else if (def >= 0 && name !== 'script-src-elem') {
      const values = parts[def]!.split(/\s+/).slice(1);
      if (!covered(values)) out.push(`${name} ${values.join(' ')} ${origin}`.replace(/\s+/g, ' '));
    }
  }
  const next = out.join('; ');
  const had = policy.trim().endsWith(';');
  return next === parts.join('; ') ? policy : `${next}${had ? ';' : ''}`;
}

/** Finds the policies in one file's text and lets the address through. */
export function patchPolicies(text: string, origin: string): string {
  // "default-src 'self'; script-src …" inside quotes (vercel.json, next.config, firebase.json, netlify.toml)
  let next = text.replace(/"((?:[^"\\\n]|\\.)*\b(?:script-src|default-src)\b(?:[^"\\\n]|\\.)*)"/g, (whole, policy: string) => `"${allowInPolicy(policy, origin)}"`);
  next = next.replace(/`([^`\n]*\b(?:script-src|default-src)\b[^`\n]*)`/g, (whole, policy: string) => `\`${allowInPolicy(policy, origin)}\``);
  // Content-Security-Policy: … on its own line (_headers, nginx-style)
  next = next.replace(/^(\s*Content-Security-Policy:[ \t]*)([^\n"'`]*(?:'[^'\n]*'[^\n"'`]*)*)$/gim, (whole, head: string, policy: string) => (/(script-src|default-src)/.test(policy) ? `${head}${allowInPolicy(policy, origin)}` : whole));
  return next;
}

const POLICY_FILES = ['vercel.json', 'netlify.toml', '_headers', 'public/_headers', 'static/_headers', 'firebase.json', 'next.config.js', 'next.config.mjs', 'next.config.ts', 'nuxt.config.ts', 'astro.config.mjs', 'svelte.config.js', 'middleware.ts', 'middleware.js', 'src/middleware.ts', 'src/middleware.js'];

function planPolicies(root: string, cwd: string, origin: string, already: Change[]): { changes: Change[]; warnings: string[] } {
  const changes: Change[] = [];
  const warnings: string[] = [];
  const seen = new Set(already.map((c) => c.file));
  for (const name of POLICY_FILES) {
    const file = join(root, name);
    const before = read(file);
    if (!before || !/content-security-policy|script-src/i.test(before)) continue;
    const after = patchPolicies(before, origin);
    const rel = relative(cwd, file);
    if (after !== before) {
      changes.push({ file: rel, what: `Allowed ${origin} in the security header`, before, after });
    } else if (!after.includes(origin) && !sealedRoutes(join(file, '..')).length) {
      warnings.push(`${rel} sets a security header we couldn't change automatically. Allow ${origin} in script-src and connect-src there.`);
    }
    if (/'strict-dynamic'/.test(before)) warnings.push(`${rel} uses 'strict-dynamic', so the tag also needs your nonce.`);
    seen.add(rel);
  }
  // A policy written into the page itself travels with the tag's own change.
  for (const c of already) {
    if (/http-equiv=["']Content-Security-Policy/i.test(c.after)) c.after = patchPolicies(c.after, origin);
  }
  return { changes, warnings };
}

// ---- working out where it goes ------------------------------------------------------------------------

interface Found {
  framework: string;
  dir: string;
  /** more than one folder could be the website, so nothing should be changed until someone says which */
  several?: string[];
}

function detectIn(dir: string): string | null {
  const deps = readDeps(dir);
  if (has(deps, /^next$/)) return 'Next.js';
  if (has(deps, /^astro$/)) return 'Astro';
  if (has(deps, /^nuxt3?$/)) return 'Nuxt';
  if (has(deps, /^@sveltejs\/kit$/)) return 'SvelteKit';
  if (has(deps, /^@remix-run\//) || has(deps, /^@react-router\/(dev|node|serve)$/)) return 'Remix';
  if (has(deps, /^gatsby$/)) return 'Gatsby';
  if (has(deps, /^@docusaurus\/core$/)) return 'Docusaurus';
  if (has(deps, /^(vite|react-scripts|parcel|@vue\/cli-service|@angular\/core)$/)) return 'Vite or similar';
  if (existsSync(join(dir, 'wp-config.php')) || existsSync(join(dir, 'wp-content'))) return 'WordPress';
  if (existsSync(join(dir, 'layout', 'theme.liquid'))) return 'Shopify theme';
  if (first(dir, ['hugo.toml', 'hugo.yaml', 'config.toml'])) return 'Hugo';
  if (existsSync(join(dir, '_config.yml'))) return 'Jekyll';
  if (first(dir, ['.eleventy.js', 'eleventy.config.js', 'eleventy.config.mjs'])) return 'Eleventy';
  return null;
}

/** Files that say "this folder gets deployed as a website". */
const HOSTING = ['vercel.json', 'netlify.toml', 'firebase.json', 'wrangler.toml', 'wrangler.json', 'CNAME', '_redirects', '_headers', '.htaccess'];
const SITE_NAME = /(^|[-_.])(web|www|site|website|landing|marketing|frontend|homepage|public)($|[-_.])/i;
/** Never the website, whatever is in them: someone else's pages, samples, and a project's own tools. */
const NOT_THE_SITE = /^(design-refs?|designs?|references?|refs?|examples?|samples?|demos?|tests?|__tests__|e2e|spec|specs|fixtures?|mocks?|vendor|third[-_]?party|scripts?|tools?|docs?|storybook|backups?|old|archive|tmp|temp|packaging|snapshots?|coverage)$/i;

interface Candidate {
  dir: string;
  framework: string | null;
  score: number;
}

const TEMPLATE = /\.(html?|njk|liquid|hbs|handlebars|ejs|erb|twig|php|astro|mustache)$/i;

/** How much a folder looks like the website, from what's actually in it. Zero means it can't be one. */
function judge(dir: string): Candidate {
  const framework = detectIn(dir);
  const index = read(join(dir, 'index.html'));
  const hasPage = index !== null && /<\/head\s*>/i.test(index);
  if (!framework && !hasPage) return { dir, framework, score: 0 };
  let score = 1;
  if (framework) score += 3;
  if (HOSTING.some((f) => existsSync(join(dir, f)))) score += 4;
  if (SITE_NAME.test(dir.split('/').pop() ?? '')) score += 2;
  if (existsSync(join(dir, 'robots.txt')) || existsSync(join(dir, 'sitemap.xml'))) score += 1;
  return { dir, framework, score };
}

/**
 * This folder, or the website inside a bigger project (apps/web, frontend, site…).
 * Picking wrong would put a tracking tag in pages that aren't the website, so when nothing clearly wins we don't guess.
 */
export function findProject(cwd: string): Found {
  const here = detectIn(cwd);
  if (here) return { framework: here, dir: cwd };

  const folders: string[] = [];
  const list = (d: string) => {
    try {
      return readdirSync(d)
        .sort()
        .filter((name) => !SKIP_DIRS.has(name) && !name.startsWith('.') && !NOT_THE_SITE.test(name))
        .map((name) => join(d, name))
        .filter((p) => statSync(p).isDirectory());
    } catch (e) {
      tell('[install] listing a folder', d, e);
      return [];
    }
  };
  for (const top of list(cwd)) {
    folders.push(top);
    if (/^(apps|packages|sites|projects)$/.test(top.split('/').pop() ?? '')) folders.push(...list(top));
  }

  const inside = folders.map(judge).filter((c) => c.score > 0);
  // A page right here beats a plain subfolder like about/, but not one that's clearly the deployed website.
  const root = judge(cwd);
  if (root.score > 0) root.score += 1;
  const all = root.score > 0 ? [root, ...inside] : inside;
  const best = Math.max(0, ...all.map((c) => c.score));
  const winners = all.filter((c) => c.score === best);
  if (winners.length === 1) return { framework: winners[0]!.framework ?? 'HTML', dir: winners[0]!.dir };
  if (winners.length > 1) return { framework: 'HTML', dir: cwd, several: winners.map((c) => relative(cwd, c.dir) || '.') };

  // No index page anywhere. Loose pages in this folder are fine; pages scattered through subfolders are a guess.
  const pages = walk(cwd, (n) => TEMPLATE.test(n)).filter((f) => !blocked(f, cwd) && /<\/head\s*>/i.test(read(f) ?? ''));
  const tops = [...new Set(pages.map((f) => relative(cwd, f).split('/')[0]!).filter((part, _, a) => a.length > 0 && !/\.\w+$/.test(part)))];
  if (tops.length > 1) return { framework: 'HTML', dir: cwd, several: tops };
  return { framework: 'HTML', dir: cwd };
}

/** Is this file inside a folder that's never the website? A docs/ section of a website still counts as the website. */
function blocked(file: string, base: string): boolean {
  return relative(base, file)
    .split('/')
    .slice(0, -1)
    .some((part) => NOT_THE_SITE.test(part) && !/^docs?$/i.test(part));
}

function planOne(file: string, cwd: string, t: TagInfo, insert: (text: string, tag: string) => string | null): { change?: Change; already?: string; failed?: boolean } {
  const before = read(file);
  const rel = relative(cwd, file);
  if (before === null) return { failed: true };
  const updated = updateExisting(before, t);
  if (updated !== null) return updated === before ? { already: rel } : { change: { file: rel, what: 'Updated the tag to the current address', before, after: updated } };
  const after = insert(before, tagFor(t));
  return after === null ? { failed: true } : { change: { file: rel, what: 'Added the tag', before, after } };
}

/** Which files to change, without changing anything. */
export function planInstall(cwd: string, t: TagInfo, opts: { dir?: string; policies?: boolean; allPages?: boolean; skip?: string[] } = {}): InstallPlan {
  const found: Found = opts.dir ? { framework: detectIn(join(cwd, opts.dir)) ?? 'HTML', dir: join(cwd, opts.dir) } : findProject(cwd);
  const { framework, dir } = found;
  const plan: InstallPlan = { framework, dir: relative(cwd, dir) || '.', changes: [], already: [], warnings: [] };
  if (found.several?.length) {
    plan.manual = `This project could be any of these websites: ${found.several.join(', ')}. Run it again with --dir <the one that is your website>, or add this to the <head> of its pages:\n${tagFor(t)}`;
    return plan;
  }
  const origin = new URL(t.src).origin;
  const sealed = [...sealedRoutes(dir), ...(dir !== cwd ? sealedRoutes(cwd) : [])];
  const isSealed = (f: string): boolean => {
    const meta = metaPolicy(read(f) ?? '');
    if (meta && sealedPolicy(meta)) return true;
    const route = `/${relative(dir, f).split(/[\\/]/).join('/')}`;
    return sealed.some((re) => re.test(route) || re.test(route.replace(/\.html?$/, '')) || re.test(route.replace(/(^|\/)index\.html?$/, '/')));
  };
  const addAll = (files: string[], insert: (text: string, tag: string) => string | null) => {
    let added = 0;
    for (const f of files) {
      const rel = relative(cwd, f).split(/[\\/]/).join('/');
      if (!opts.allPages && opts.skip?.some((s) => rel === s || (s.endsWith('*') && rel.startsWith(s.slice(0, -1))))) {
        (plan.kept_clean ??= []).push(rel);
        continue;
      }
      if (isSealed(f)) {
        (plan.left_out ??= []).push(relative(cwd, f));
        continue;
      }
      const r = planOne(f, cwd, t, insert);
      if (r.change) {
        plan.changes.push(r.change);
        added++;
      } else if (r.already) {
        plan.already.push(r.already);
        added++;
      }
    }
    return added;
  };

  const tag = tagFor(t);
  const manualTag = (where: string) => {
    plan.manual = `Add this ${where}:\n${tag}`;
  };

  switch (framework) {
    case 'Next.js': {
      const layout = first(dir, ['app/layout.tsx', 'app/layout.jsx', 'app/layout.js', 'src/app/layout.tsx', 'src/app/layout.jsx', 'src/app/layout.js']);
      const doc = first(dir, ['pages/_document.tsx', 'pages/_document.jsx', 'pages/_document.js', 'src/pages/_document.tsx', 'src/pages/_document.jsx', 'src/pages/_document.js']);
      const target = layout ?? doc;
      if (!target || !addAll([target], intoJsxHead)) manualTag(layout ? `inside <head> in ${relative(cwd, layout)}` : 'to your root layout (app/layout.tsx) or pages/_document');
      break;
    }
    case 'Remix': {
      const root = first(dir, ['app/root.tsx', 'app/root.jsx', 'src/root.tsx']);
      if (!root || !addAll([root], intoJsxHead)) manualTag('inside <head> in app/root.tsx');
      break;
    }
    case 'SvelteKit': {
      const html = first(dir, ['src/app.html']);
      if (!html || !addAll([html], beforeHeadEnd)) manualTag('inside <head> in src/app.html');
      break;
    }
    case 'Astro': {
      const layouts = walk(join(dir, 'src/layouts'), (n) => n.endsWith('.astro')).filter((f) => /<\/head>/i.test(read(f) ?? ''));
      const pages = layouts.length ? layouts : walk(join(dir, 'src'), (n) => n.endsWith('.astro')).filter((f) => /<\/head>/i.test(read(f) ?? ''));
      if (!addAll(pages, beforeHeadEnd)) manualTag('inside <head> in your base layout');
      break;
    }
    case 'Nuxt':
      manualTag('to nuxt.config under app.head.script as { src, defer: true, "data-site": … }, or inside <head> in app.vue');
      break;
    case 'Gatsby':
      manualTag('with setHeadComponents in gatsby-ssr.js');
      break;
    case 'Docusaurus':
      manualTag('to docusaurus.config.js under scripts');
      break;
    case 'Vite or similar': {
      const html = first(dir, ['index.html', 'public/index.html', 'src/index.html']);
      if (!html || !addAll([html], beforeHeadEnd)) manualTag('inside <head> in index.html');
      break;
    }
    case 'WordPress':
      plan.manual = `Install the RankTape WordPress plugin, or paste this into any "header scripts" plugin:\n${tag}`;
      break;
    default: {
      // Plain files, or a template-based generator: every file with its own </head>.
      const pagesFound = walk(dir, (n) => TEMPLATE.test(n)).filter((f) => !blocked(f, dir) && /<\/head\s*>/i.test(read(f) ?? ''));
      const tracked = pagesFound.filter((f) => TRACKED.test(read(f) ?? ''));
      const keepClean = !opts.allPages && pagesFound.length >= 3 && tracked.length * 2 >= pagesFound.length;
      const pages = keepClean ? tracked : pagesFound;
      if (keepClean && pages.length < pagesFound.length) (plan.kept_clean ??= []).push(...pagesFound.filter((f) => !tracked.includes(f)).map((f) => relative(cwd, f).split(/[\\/]/).join('/')));
      if (!pages.length || (!addAll(pages, beforeHeadEnd) && !plan.left_out?.length && !plan.kept_clean?.length)) manualTag('inside the <head> of every page');
      const writers = pageWriters(dir);
      if (writers.length) plan.warnings.push(`Your pages are written by ${writers.slice(0, 2).join(' and ')}. Put the tag there too, or the next build removes it: ${tagFor(t)}`);
    }
  }

  if (opts.policies !== false) {
    const p = planPolicies(dir, cwd, origin, plan.changes);
    plan.changes.push(...p.changes);
    plan.warnings.push(...p.warnings);
    if (dir !== cwd) {
      const q = planPolicies(cwd, cwd, origin, plan.changes);
      plan.changes.push(...q.changes);
      plan.warnings.push(...q.warnings);
    }
  }
  return plan;
}
