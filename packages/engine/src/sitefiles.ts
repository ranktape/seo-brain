/**
 * Which file is which page. Every framework has its own way to turn a file into an address; when a file could be several
 * addresses, or its address is set somewhere we can't see, the answer is null: nothing is guessed.
 */

/** A page someone can open: content files and route files, never components, layouts, APIs or tests. */
export function isPageFile(path: string): boolean {
  const p = path.replace(/\\/g, '/');
  if (/(^|\/)(node_modules|\.next|dist|build|out|components?|layouts?|lib|utils|hooks|styles|api|public|test|tests|__tests__)\//i.test(p)) return false;
  if (/(^|\/)(_app|_document|_layout|layout|loading|error|not-found|template|middleware|\[\.\.\.)/i.test(p) || /\.(test|spec|stories)\./i.test(p)) return false;
  if (/(^|\/)(content|posts|blog|articles|guides|news|docs|learn|resources)\/.+\.(mdx?|html?|markdoc)$/i.test(p)) return true;
  if (/(^|\/)app\/(.+\/)?page\.(tsx|jsx|mdx|ts|js)$/i.test(p)) return true;
  // Remix and TanStack Start: every file with JSX in routes/ is an address, but for the frames (__root, _layout).
  if (/(^|\/)(app|src)\/routes\/.+\.(tsx|jsx|mdx)$/i.test(p)) return !/(^|\/)_{1,2}(root|layout|app)\.\w+$/i.test(p);
  return /(^|\/)(src\/)?pages\/.+\.(tsx|jsx|mdx?|astro|svelte|vue|html?)$/i.test(p) || /(^|\/)src\/routes\/.+\+page\.(svelte|md)$/i.test(p);
}

/** A page written as plain HTML, which isn't in one of the folders above: a site's own index.html and about.html. */
export const isHtmlPage = (path: string): boolean =>
  /\.html?$/i.test(path) && !/(^|\/)(node_modules|\.next|dist|build|out|components?|layouts?|_includes|_layouts|partials?|templates?|snippets?|tests?|__tests__|coverage|email|emails)\//i.test(path);

/** What every page is built from: a mistake here is a mistake on all of them. */
export const isShared = (path: string): boolean =>
  /(^|\/)(layout|_app|_document|root|__root|theme|app)\.(tsx|jsx|ts|js|html|vue|svelte|liquid)$/i.test(path) ||
  /(^|\/)(layouts?|_layouts|_includes)\/[^/]+\.(astro|tsx|jsx|vue|svelte|html?|njk|liquid|hbs)$/i.test(path) ||
  /(^|\/)(src\/routes\/(.+\/)?\+layout\.svelte|base[\w-]*\.(astro|html|njk))$/i.test(path);

const clean = (parts: string[]): string | null => {
  const kept = parts.filter((x) => x && !/^\(.*\)$/.test(x) && !x.startsWith('@'));
  // [slug], $slug, :slug and _private: one file for many addresses, or for none.
  if (kept.some((x) => /[[\]$]/.test(x) || x.startsWith(':') || x.startsWith('_'))) return null;
  return `/${kept.join('/')}`.replace(/\/index$/i, '') || '/';
};

/** The address of the page this file makes, or null when that can't be said for sure. */
export function addressOf(path: string): string | null {
  const p = path.replace(/\\/g, '/').replace(/^\.\//, '');
  let m = /(?:^|\/)app\/((?:.+\/)?)page\.(?:tsx|jsx|mdx|ts|js)$/i.exec(p);
  if (m) return clean(m[1]!.split('/'));
  m = /(?:^|\/)src\/routes\/((?:.+\/)?)\+page\.(?:svelte|md)$/i.exec(p);
  if (m) return clean(m[1]!.split('/'));
  m = /(?:^|\/)app\/routes\/([^/]+)\.(?:tsx|jsx|mdx)$/i.exec(p);
  // Remix writes a folder as a dot, and _index for the page itself.
  if (m) return clean(m[1]!.replace(/(^|\.)_index$/, '').split('.').filter((x) => !x.startsWith('_')));
  // At the top, or the top of one app among several. A folder called pages deeper down is somebody's own order, not addresses.
  m = /^(?:(?:apps|packages|sites|examples)\/[^/]+\/|[\w.-]+\/)?(?:src\/)?pages\/(.+)\.(?:tsx|jsx|mdx?|astro|vue|html?)$/i.exec(p);
  if (m) return /^(api\/|_|404$|500$)/.test(m[1]!) ? null : clean(m[1]!.split('/'));
  m = /^(?:public\/|static\/|www\/|site\/)?((?:[\w.-]+\/)*[\w.-]+)\.html?$/i.exec(p);
  if (m && isHtmlPage(p)) return /(^|\/)(404|500|google[0-9a-f]{12,})$/.test(m[1]!) ? null : clean(m[1]!.split('/'));
  return null;
}

/** One file that makes many addresses: a page that went away may live on in here. */
export function takesOver(path: string, address: string): boolean {
  const p = path.replace(/\\/g, '/');
  if (!/[[$]/.test(p) || !isPageFileOrRoute(p)) return false;
  // Remix: app/routes/blog.$slug.tsx, where a dot is a folder and a lone $ is everything below.
  const dots = /(?:^|\/)app\/routes\/([^/]+)\.\w+$/i.exec(p);
  if (dots) {
    const parts = dots[1]!.split('.').filter((x) => !x.startsWith('_'));
    return new RegExp(`^${parts.map((x) => (x === '$' ? '/.*' : x.startsWith('$') ? '/[^/]+' : `/${x.replace(/[*+?^${}()|[\]\\]/g, '\\$&')}`)).join('')}/?$`, 'i').test(address);
  }
  const m = /(?:^|\/)(?:app|pages|src\/routes)\/(.+?)(?:\/(?:page|\+page|index))?\.\w+$/i.exec(p);
  if (!m) return false;
  const parts = m[1]!.split('/').filter((x) => !/^\(.*\)$/.test(x) && !x.startsWith('@'));
  // Next's [[...all]] answers at its own folder too, and so does [...all] in Astro and SvelteKit.
  const alsoAtHome = (x: string) => x.startsWith('[[...') || (x.startsWith('[...') && /\.(astro|svelte)$/i.test(p));
  const re = parts.map((x) => (alsoAtHome(x) ? '(/.*)?' : `/${/^\[\.\.\.|^\$$/.test(x) ? '.*' : /[[$]/.test(x) ? '[^/]+' : x.replace(/[.*+?^${}()|\\]/g, '\\$&')}`)).join('');
  return new RegExp(`^${re}/?$`, 'i').test(address);
}
const isPageFileOrRoute = (p: string) => /(^|\/)(app|pages|src\/routes)\//.test(p) && /\.(tsx|jsx|ts|js|mdx?|astro|vue|svelte)$/i.test(p);

/** Files that can say "this address moved there", in any framework or host we know. */
export const saysMoves = (path: string): boolean =>
  /(^|\/)(next\.config\.\w+|vercel\.(json|ts|js)|netlify\.toml|_redirects|_headers|\.htaccess|astro\.config\.\w+|nuxt\.config\.\w+|svelte\.config\.\w+|gatsby-(node|config)\.\w+|firebase\.json|staticwebapp\.config\.json|wrangler\.\w+|nginx[\w.-]*|docusaurus\.config\.\w+|hugo\.(toml|yaml|json)|config\.(toml|yaml|yml)|_config\.yml|middleware\.(ts|js)|proxy\.(ts|js)|hooks\.server\.(ts|js)|docs\.json|mint\.json|[\w-]*redirects?[\w-]*\.(ts|js|mjs|cjs|json|csv|toml|yaml|yml))$/i.test(path);

/** True when one of those files names this address, by itself or with a pattern that covers it. */
export function moveOf(address: string, files: Iterable<{ path: string; text: string }>): string | null {
  const plain = address.replace(/\/+$/, '').toLowerCase();
  if (!plain) return null;
  for (const { path, text } of files) {
    for (const m of text.matchAll(/(?<=^|["'`\s=(,])(\/[^\s"'`,)]*)/gm)) {
      const said = m[1]!.toLowerCase().replace(/\.html?$/, '').replace(/\/+$/, '');
      if (said === plain) return path;
      if (!/[:*(]/.test(said) || said.length < 4) continue;
      // "/blog/:slug*", "/old/*", "/docs/(.*)": the fixed start has to be a real folder, or "/:path*" would cover everything.
      const start = said.split(/[:*(]/)[0]!.replace(/\/+$/, '');
      if (start.length > 1 && (plain === start || plain.startsWith(`${start}/`))) return path;
    }
  }
  return null;
}
