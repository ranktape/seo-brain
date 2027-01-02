import { existsSync, mkdirSync, readdirSync, readFileSync, writeFileSync } from 'node:fs';
import { dirname, join } from 'node:path';
import { readDeps } from './install';
import { tell } from '@ranktape/engine';

/**
 * AI apps read pages without running scripts, so the tag can't see them. A small file on the site's own server can:
 * it looks at who is asking, and only for AI and search bots it tells RankTape which page they read.
 * People never reach that step, so the site isn't slower for them. The server keeps known bots only and checks their
 * addresses, so the check here can stay short and generous.
 *
 * It does one thing for people. Some websites (Claude, ChatGPT for work) send you someone and hide that they did. The
 * browser still tells the site's server that a link on another website opened the page (Sec-Fetch-Site), and tells no
 * script. So the file passes that one word on to the tag, in a response header made for it. Nothing is sent anywhere,
 * and nobody is told which website it was: the browser never says.
 */

export interface ReadsPlan {
  /** where the site runs, in words */
  platform: string;
  /** the file to add, relative to the project */
  file?: string;
  content?: string;
  /** our file is already there, with nothing to change */
  already?: boolean;
  /** we can't add a file here: what to do instead */
  manual?: string;
}

const NOTE = `// Added by RankTape (ranktape reads): tells your dashboard when an AI or search bot reads a page.
// People never reach the request below, so your site isn't slower for them. When a link on another website opened the
// page but hides its name, it says so to the RankTape tag on that page, in one header. Safe to delete.`;
const READERS = `const READERS = /bot|crawl|spider|slurp|gpt|claude|anthropic|perplexity|google-|meta-|cohere|mistral|duckassist|ranktape-check/i;`;
/** Pages only: not images, scripts, robots.txt or the site's own API (webhooks must never pass through this). */
const PAGES = `/((?!api/|_next/|_vercel/|assets/|.*\\\\.(?:js|mjs|css|map|png|jpe?g|gif|svg|webp|avif|ico|woff2?|ttf|pdf|txt|xml|json)$).*)`;

function send(server: string, domain: string, ip: string): string {
  return `fetch(${JSON.stringify(`${server.replace(/\/+$/, '')}/api/bot`)}, {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({ s: ${JSON.stringify(domain)}, u: request.url, a: ua, i: ${ip} }),
    signal: AbortSignal.timeout(2000),
  }).catch(() => {})`;
}

/** A page opened from a link on another website that hides its name. A visit that says where it came from needs no help. */
const SENT = `const sent = (h) => h.get('sec-fetch-site') === 'cross-site' && h.get('sec-fetch-dest') === 'document' && !h.get('referer');`;

const FORWARDED = `(request.headers.get('x-forwarded-for') || '').split(',')[0].trim()`;

/** Vercel (any framework) and Next.js: a middleware file. Next 16 renamed it to proxy. */
function vercelFile(server: string, domain: string): string {
  return `${NOTE}
${READERS}
${SENT}

export const config = { matcher: '${PAGES}' };

export default function middleware(request, context) {
  const ua = request.headers.get('user-agent') || '';
  // "x-middleware-next" is how a middleware says: carry on to the page, and add these headers to it.
  if (!READERS.test(ua)) return sent(request.headers) ? new Response(null, { headers: { 'x-middleware-next': '1', 'Server-Timing': 'rt-sent' } }) : undefined;
  const report = ${send(server, domain, FORWARDED)};
  return context && context.waitUntil ? context.waitUntil(report) : report.then(() => undefined);
}
`;
}

function netlifyFile(server: string, domain: string): string {
  return `${NOTE}
${READERS}
${SENT}

export default async (request, context) => {
  const ua = request.headers.get('user-agent') || '';
  if (!READERS.test(ua)) {
    if (!sent(request.headers)) return;
    const page = await context.next();
    page.headers.append('Server-Timing', 'rt-sent');
    return page;
  }
  const report = ${send(server, domain, `context.ip || ''`)};
  if (context.waitUntil) context.waitUntil(report);
  else await report;
};

export const config = {
  path: '/*',
  excludedPath: ['/api/*', '/.netlify/*', '/assets/*', '/*.js', '/*.mjs', '/*.css', '/*.map', '/*.png', '/*.jpg', '/*.jpeg', '/*.gif', '/*.svg', '/*.webp', '/*.avif', '/*.ico', '/*.woff', '/*.woff2', '/*.pdf', '/*.txt', '/*.xml', '/*.json'],
};
`;
}

function cloudflareFile(server: string, domain: string): string {
  return `${NOTE}
${READERS}
${SENT}
const FILES = /\\.(?:js|mjs|css|map|png|jpe?g|gif|svg|webp|avif|ico|woff2?|ttf|pdf|txt|xml|json)$/i;

export async function onRequest(context) {
  const request = context.request;
  const ua = request.headers.get('user-agent') || '';
  const path = new URL(request.url).pathname;
  if (READERS.test(ua) && !path.startsWith('/api/') && !FILES.test(path)) {
    context.waitUntil(${send(server, domain, `request.headers.get('cf-connecting-ip') || ''`)});
  }
  const page = await context.next();
  if (READERS.test(ua) || !sent(request.headers)) return page;
  const told = new Response(page.body, page);
  told.headers.append('Server-Timing', 'rt-sent');
  return told;
}
`;
}

const firstThere = (dir: string, names: string[]): string | undefined => names.find((n) => existsSync(join(dir, n)));
const isOurs = (file: string): boolean => {
  try {
    return readFileSync(file, 'utf8').match(/Added by (?:RankTape \(ranktape|OmHuman \(omhuman) reads\)/) !== null;
  } catch (e) {
    tell('[reads] reading a file', file, e);
    return false;
  }
};

/** A Vercel project can live in a folder of the repo. `vercel pull` writes down which. */
function vercelRoot(cwd: string): string {
  try {
    const root = (JSON.parse(readFileSync(join(cwd, '.vercel/project.json'), 'utf8')) as { settings?: { rootDirectory?: string | null } }).settings?.rootDirectory;
    if (root && !root.includes('..') && existsSync(join(cwd, root))) return root;
  } catch {
    /* not pulled: the project is the folder we're in */
  }
  return '';
}

/** Folders that hold a host's own settings: where a website in a repo (site/, web/, apps/www) really lives. */
const HOST_FILES = ['vercel.json', '.vercel', 'netlify.toml', '.netlify', 'wrangler.toml', 'wrangler.json', 'wrangler.jsonc'];

function websiteFolders(cwd: string): string[] {
  const out: string[] = [];
  const look = (rel: string, depth: number) => {
    let names: string[] = [];
    try {
      names = readdirSync(join(cwd, rel), { withFileTypes: true })
        .filter((e) => e.isDirectory() && !e.name.startsWith('.') && !['node_modules', 'dist', 'build', 'out', 'coverage', 'vendor'].includes(e.name))
        .map((e) => e.name);
    } catch (e) {
      tell('[reads] listing a folder', join(cwd, rel), e);
      return;
    }
    for (const n of names) {
      const sub = rel ? `${rel}/${n}` : n;
      if (HOST_FILES.some((f) => existsSync(join(cwd, sub, f)))) out.push(sub);
      else if (depth > 0) look(sub, depth - 1);
    }
  };
  look('', 1);
  return out;
}

/**
 * Where reads can be seen from, and the file that does it. The folder we're in first; if it isn't a website a host
 * serves, the one folder in the repo that is (ClipFen keeps its site in site/). Two such folders: we don't guess.
 */
export function planReads(cwd: string, t: { server: string; domain: string }): ReadsPlan {
  const here = planReadsAt(cwd, t);
  if (here.platform !== 'this host') return here;
  const homes = websiteFolders(cwd);
  if (homes.length !== 1) return here;
  const there = planReadsAt(join(cwd, homes[0]!), t);
  if (there.platform === 'this host') return here;
  return { ...there, file: there.file ? `${homes[0]}/${there.file}` : undefined };
}

function planReadsAt(cwd: string, t: { server: string; domain: string }): ReadsPlan {
  const deps = readDeps(cwd) ?? {};
  const next = deps.next;
  const wrangler = firstThere(cwd, ['wrangler.toml', 'wrangler.json', 'wrangler.jsonc']);

  if (next) {
    const major = Number(/\d+/.exec(next)?.[0] ?? 0);
    const dir = existsSync(join(cwd, 'src/app')) || existsSync(join(cwd, 'src/pages')) ? 'src/' : '';
    const name = major >= 16 ? 'proxy' : 'middleware';
    return withFile(cwd, 'Next.js', `${dir}${name}.js`, vercelFile(t.server, t.domain), ['middleware', 'proxy'].flatMap((n) => [`${dir}${n}.js`, `${dir}${n}.ts`, `${dir}${n}.mjs`]));
  }
  if (existsSync(join(cwd, 'netlify.toml')) || existsSync(join(cwd, '.netlify'))) {
    // Netlify runs every file in that folder, so one we added under our old name is updated, never joined by a second.
    const names = ['netlify/edge-functions/ranktape-reads.js', 'netlify/edge-functions/omhuman-reads.js'];
    return withFile(cwd, 'Netlify', names[0]!, netlifyFile(t.server, t.domain), names);
  }
  if (wrangler) {
    const pages = /pages_build_output_dir/.test(readFileSync(join(cwd, wrangler), 'utf8')) || existsSync(join(cwd, 'functions'));
    if (pages) return withFile(cwd, 'Cloudflare Pages', 'functions/_middleware.js', cloudflareFile(t.server, t.domain), ['functions/_middleware.js', 'functions/_middleware.ts']);
    return { platform: 'Cloudflare Workers', manual: `In your Worker's fetch handler, for requests whose user-agent looks like a bot, send POST ${t.server.replace(/\/+$/, '')}/api/bot with JSON { "s": "${t.domain}", "u": <page address>, "a": <user-agent>, "i": <visitor address> } inside ctx.waitUntil.` };
  }
  if (existsSync(join(cwd, 'vercel.json')) || existsSync(join(cwd, '.vercel'))) {
    const root = vercelRoot(cwd);
    const at = (n: string) => (root ? `${root}/${n}` : n);
    return withFile(cwd, 'Vercel', at('middleware.js'), vercelFile(t.server, t.domain), ['middleware.js', 'middleware.ts', 'middleware.mjs'].map(at));
  }
  return {
    platform: 'this host',
    manual: `No Vercel, Next.js, Netlify or Cloudflare Pages project here. On any other server, when a page is requested and the user-agent looks like a bot, send POST ${t.server.replace(/\/+$/, '')}/api/bot with JSON { "s": "${t.domain}", "u": <page address>, "a": <user-agent>, "i": <visitor address> }, without making the page wait for it. WordPress: the RankTape plugin does this for you.`,
  };
}

function withFile(cwd: string, platform: string, file: string, content: string, taken: string[]): ReadsPlan {
  const there = taken.find((f) => existsSync(join(cwd, f)));
  if (!there) return { platform, file, content };
  if (!isOurs(join(cwd, there))) {
    return { platform, manual: `${there} already exists and we won't overwrite it. Add this at the start of that file's handler (for known bots only, and without making the page wait):\n\n${content}` };
  }
  // Ours already: only touch it when it would say something different.
  return readFileSync(join(cwd, there), 'utf8') === content ? { platform, file: there, already: true } : { platform, file: there, content };
}

export function writeReads(cwd: string, plan: ReadsPlan): void {
  if (!plan.file || !plan.content || plan.already) return;
  mkdirSync(dirname(join(cwd, plan.file)), { recursive: true });
  writeFileSync(join(cwd, plan.file), plan.content);
}

