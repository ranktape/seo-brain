import { describe, expect, test } from 'bun:test';
import { gate, type GateChange } from './gate';
import { addressOf, isShared, moveOf, takesOver } from './sitefiles';

/** A site as it was and as it is. A file left out of `now` is gone; `moved` renames one. */
function look(was: Record<string, string>, now: Record<string, string>, moved: Record<string, string> = {}) {
  const changes: GateChange[] = [];
  const from = new Set(Object.values(moved));
  for (const [path, text] of Object.entries(now)) {
    if (moved[path]) changes.push({ path, from: moved[path], was: was[moved[path]!] ?? null, now: text });
    else if (was[path] !== text) changes.push({ path, was: was[path] ?? null, now: text });
  }
  for (const path of Object.keys(was)) if (!(path in now) && !from.has(path)) changes.push({ path, was: was[path]!, now: null });
  return gate({ changes, files: Object.keys(now), read: (p) => now[p] ?? '', grep: (w) => Object.entries(now).filter(([, t]) => t.includes(w)).map(([p]) => p) });
}
const stops = (r: ReturnType<typeof look>) => r.stops.map((f) => f.id);
const page = (title: string, more = '') => `export const metadata = { title: '${title}' };\nexport default function Page() {\n  return <main><h1>${title}</h1>${more}</main>;\n}\n`;
const NEXT = { 'next.config.js': 'module.exports = {};', 'app/layout.tsx': 'export default function Layout({ children }) { return children; }', 'app/page.tsx': page('Home', '<a href="/pricing">Prices</a>') };

describe('which file is which page', () => {
  test('every framework we know, and null where it can’t be said', () => {
    const at: Record<string, string | null> = {
      'app/page.tsx': '/', 'src/app/(site)/pricing/page.tsx': '/pricing', 'apps/web/app/blog/[slug]/page.tsx': null, 'app/@modal/photo/page.tsx': '/photo',
      'pages/about.tsx': '/about', 'src/pages/index.astro': '/', 'src/pages/docs/start.md': '/docs/start', 'pages/api/hello.ts': null, 'pages/_app.tsx': null,
      'src/routes/(marketing)/prices/+page.svelte': '/prices', 'app/routes/blog._index.tsx': '/blog', 'app/routes/shop.$id.tsx': null,
      'about.html': '/about', 'public/en/index.html': '/en', 'index.html': '/', '404.html': null, 'content/blog/hello.md': null, 'src/components/Card.tsx': null,
    };
    for (const [file, want] of Object.entries(at)) expect([file, addressOf(file)]).toEqual([file, want]);
    expect([isShared('app/layout.tsx'), isShared('src/layouts/Base.astro'), isShared('app/pricing/page.tsx')]).toEqual([true, true, false]);
    expect([takesOver('app/blog/[slug]/page.tsx', '/blog/hello'), takesOver('app/blog/[slug]/page.tsx', '/blog'), takesOver('app/[...all]/page.tsx', '/a/b')]).toEqual([true, false, true]);
    expect([takesOver('src/app/docs/[[...path]]/page.tsx', '/docs'), takesOver('app/docs/[...path]/page.tsx', '/docs'), takesOver('src/pages/docs/[...slug].astro', '/docs'), takesOver('src/pages/docs/[...slug].astro', '/docsy')]).toEqual([true, false, true, false]);
  });

  test('where an address moved to, in the words of each host', () => {
    const says = (path: string, text: string, a = '/old-page') => moveOf(a, [{ path, text }]);
    expect(says('next.config.js', "{ source: '/old-page', destination: '/new', permanent: true }")).toBe('next.config.js');
    expect(says('public/_redirects', '/old-page /new 301')).toBe('public/_redirects');
    expect(says('vercel.json', '{ "source": "/blog/:slug*", "destination": "/news/:slug*" }', '/blog/hello')).toBe('vercel.json');
    // A pattern over the whole site says nothing about this page.
    expect(says('vercel.json', '{ "source": "/:path*", "destination": "/index.html" }')).toBeNull();
    expect(says('next.config.js', "{ source: '/old-pages', destination: '/new' }")).toBeNull();
  });
});

describe('what costs a site its place', () => {
  test('a TODO people can read is stopped; a comment and example.com in a code sample are not', () => {
    const md = (body: string) => ({ ...NEXT, 'docs/ssh.mdx': `---\ntitle: SSH\n---\n${body}\n` });
    expect(stops(look(NEXT, md('Copy it over:\n\n```sh\nghostty +ssh user@example.com\n```\n\nThe host is `example.com` here.\n<!-- TODO: a picture -->')))).toEqual([]);
    const r = look(NEXT, md('```sh\nssh user@example.com\n```\nThe exact amount is configured with `TODO`.'));
    expect(r.stops.map((f) => [f.id, f.line])).toEqual([['made-up', 7]]);
    expect(stops(look(NEXT, md('Sort your todo list, then write the next todo.')))).toEqual([]);
    expect(stops(look(NEXT, md('It finds `TODO` comments.\n\n<Command run=\'lint --reason="TODO: later"\' />\n\n<Fragment set:html={"<pre class=\\"x\\"><code>name: John Doe</code></pre>"} />')))).toEqual([]);
    expect(stops(look(NEXT, md('See <a href="#TODO">the other page</a>.')))).toEqual(['made-up']);
    // Code a component is given, with whole tags inside, and a code comment that is talked about.
    expect(stops(look(NEXT, md('<Play language="html" code={"<iframe src=\\"https://example.com\\" sandbox=\\"allow-scripts\\"></iframe>\\n"} />')))).toEqual([]);
    expect(stops(look(NEXT, md('Here the rule reports only `// TODO: rename`:')))).toEqual([]);
    expect(stops(look(NEXT, md('<Card title={"John Doe"} />')))).toEqual(['made-up']);
    expect(stops(look(NEXT, md('Write to jane@example.com and we answer the same day.')))).toEqual(['made-up']);
    expect(stops(look(NEXT, { ...NEXT, 'app/page.tsx': `// TODO: faster\n${page('Home', '{/* FIXME later */}<a href="/pricing">Prices</a>')}` }))).toEqual([]);
    expect(stops(look(NEXT, { ...NEXT, 'app/page.tsx': page('Home', '<p>TODO</p><a href="https://a.io/pricing">Prices</a>') }))).toEqual(['made-up']);
  });


  test('an example in a form field is help; an invented customer is not, however it is handed over', () => {
    const says = (body: string) => stops(look(NEXT, { ...NEXT, 'app/page.tsx': page('Home', `<a href="/pricing">Prices</a>\n${body}`) }));
    for (const fine of [
      '<input type="email" placeholder="you@example.com" />', '<Input\n  type="email"\n  placeholder="John Doe"\n/>', "<Input placeholder={'jane@example.com'} />",
      '<Form fields={[{ id: "email", placeholder: "jane@example.com" }]} />', '<input name="John Doe" />', '<label>Your email, for example jane@example.com</label>', '<p>Type an address (e.g. shop.example.com).</p>',
    ]) expect([fine, says(fine)]).toEqual([fine, []]);
    for (const wrong of ['<Testimonial name="John Doe" text="It saved us hours" />', '<Testimonial author={"Jane Smith"} />', '<p>— John Doe</p>', '<p>Write to jane@example.com</p>', '<Hero\n  text="Lorem ipsum dolor"\n/>'])
      expect([wrong, says(wrong)]).toEqual([wrong, ['made-up']]);
  });

  test('an app whose addresses live in code: the line counts, not the name of the file', () => {
    const app = (...lines: string[]) => `import { BrowserRouter, Routes, Route } from "react-router-dom";\nimport Index from "./pages/Index";\nimport Pricing from "./pages/Pricing";\nexport default () => (\n  <BrowserRouter><Routes>\n${lines.join('\n')}\n    <Route path="*" element={<NotFound />} />\n  </Routes></BrowserRouter>\n);\n`;
    const [home, prices] = ['    <Route path="/" element={<Index />} />', '    <Route path="/pricing" element={<Pricing />} />'];
    const shell = (head = '') => `<html><head>${head}<title>Tally</title></head><body><div id="root"></div></body></html>`;
    const was = { 'vite.config.ts': 'export default {}', 'index.html': shell(), 'src/App.tsx': app(home!, prices!), 'src/pages/Index.tsx': '<main><h1>Tally</h1><Link to="/pricing">Prices</Link></main>', 'src/pages/Pricing.tsx': '<main><h1>Prices</h1></main>' };
    const { 'src/pages/Pricing.tsx': page1, ...rest } = was;
    // The file gets another name and the address stays: nothing happened.
    expect(look(was, { ...rest, 'src/pages/Prices.tsx': page1, 'src/App.tsx': was['src/App.tsx'].replace('./pages/Pricing', './pages/Prices') }).stops).toEqual([]);
    // One line changes and the address is gone.
    const moved = look(was, { ...was, 'src/App.tsx': app(home!, '    <Route path="/plans" element={<Pricing />} />') });
    expect(moved.stops.map((f) => [f.id, f.file, f.line, f.what.split('.')[0]])).toEqual([['gone', 'src/App.tsx', 7, '/pricing is at /plans now, and nothing sends its visitors on']]);
    expect(moved.stops[0]!.what).toContain('One file still links to it: src/pages/Index.tsx');
    expect(moved.stops[0]!.fix).toContain('<Route path="/pricing" element={<Navigate to="/plans" replace />} />');
    // Sent on by the host, or kept in the app where the host can't.
    const plans = '    <Route path="/plans" element={<Pricing />} />';
    expect(stops(look(was, { ...was, 'src/App.tsx': app(home!, plans), 'public/_redirects': '/pricing /plans 301\n/* /index.html 200' }))).toEqual([]);
    expect(stops(look(was, { ...was, 'src/App.tsx': app(home!, plans, '    <Route path="/pricing" element={<Navigate to="/plans" replace />} />') }))).toEqual([]);
    // The rule that sends every address to the app sends nobody on.
    expect(stops(look(was, { ...was, 'src/App.tsx': app(home!, plans), 'public/_redirects': '/* /index.html 200' }))).toEqual(['gone']);
    // Many pages from one line.
    const blog = { ...was, 'src/App.tsx': app(home!, prices!, '    <Route path="/blog/:slug" element={<Post />} />') };
    expect(look(blog, { ...blog, 'src/App.tsx': blog['src/App.tsx'].replace('/blog/', '/news/') }).stops.map((f) => f.what.split(',')[0])).toEqual(['/blog/:slug is at /news/:slug now']);
    // Behind a login nobody finds it anyway.
    const inside = { ...was, 'src/App.tsx': app(home!, prices!, '    <Route path="/dashboard" element={<Dashboard />} />') };
    expect(stops(look(inside, was))).toEqual([]);
    // One HTML file for all of them.
    expect(look(was, { ...was, 'index.html': shell('<meta name="robots" content="noindex">') }).stops[0]!.what).toContain('every page that uses this file');
    expect(stops(look(was, { ...was, 'index.html': shell('<link rel="canonical" href="https://t.example/">') }))).toEqual(['wrong-main']);
    // A new page is known by its address, and is linked when somebody links to it.
    const about = { ...was, 'src/pages/About.tsx': '<main><h1>About us</h1></main>', 'src/App.tsx': app(home!, prices!, '    <Route path="/about-us" element={<About />} />').replace('export default', 'import About from "./pages/About";\nexport default') };
    expect(look(was, about).notes.map((f) => f.what)).toEqual(['No page links to /about-us yet.']);
    expect(look(was, { ...about, 'src/pages/Index.tsx': '<main><h1>Tally</h1><Link to="/pricing">Prices</Link><Link to="/about-us">About</Link></main>' })).toMatchObject({ stops: [], notes: [] });
    // A name we can't look up: nobody is stopped over a guess.
    expect(stops(look(was, { ...was, 'src/App.tsx': app(home!, '    <Route path={ROUTES.pricing} element={<Pricing />} />') }))).toEqual([]);
  });

  test('TanStack Start, what Lovable builds on now: a page is a file that says its own address', () => {
    const route = (at: string, body: string, more = '') => `import { createFileRoute, redirect } from '@tanstack/react-router';\n\nexport const Route = createFileRoute('${at}')({\n${more}  component: Page,\n});\n\nfunction Page() {\n  return <main>${body}</main>;\n}\n`;
    const root = (meta = '') => `export const Route = createRootRoute({\n  head: () => ({ meta: [{ charSet: 'utf-8' }${meta}] }),\n  shellComponent: Shell,\n});\n`;
    const was = { 'vite.config.ts': "import { tanstackStart } from '@tanstack/react-start/plugin/vite';", 'src/routeTree.gen.ts': "import { Route as PricingRoute } from './routes/pricing'\nexport interface FileRoutesByFullPath { '/': 1; '/pricing': 1 }", 'src/routes/__root.tsx': root(), 'src/routes/index.tsx': route('/', '<h1>Tally</h1><Link to="/pricing">Prices</Link>'), 'src/routes/pricing.tsx': route('/pricing', '<h1>Prices</h1>'), 'src/routes/blog.$slug.tsx': route('/blog/$slug', '<h1>Post</h1>') };
    const { 'src/routes/pricing.tsx': prices, ...rest } = was;
    const plans = { 'src/routes/plans.tsx': prices.replace("'/pricing'", "'/plans'") };
    const moved = look(was, { ...rest, ...plans }, { 'src/routes/plans.tsx': 'src/routes/pricing.tsx' });
    expect(moved.stops.map((f) => [f.id, f.what])).toEqual([['gone', '/pricing is at /plans now, and nothing sends its visitors on. Google drops it, with every link it earned. One file still links to it: src/routes/index.tsx.']]);
    expect(moved.stops[0]!.fix).toContain("in src/routes/pricing.tsx: createFileRoute('/pricing')({ beforeLoad: () => { throw redirect({ to: '/plans', statusCode: 301 }); } })");
    expect(stops(look(was, { ...rest, ...plans, 'src/routes/pricing.tsx': "export const Route = createFileRoute('/pricing')({ beforeLoad: () => { throw redirect({ to: '/plans', statusCode: 301 }); } });" }))).toEqual([]);
    expect(look(was, { ...was, 'src/routes/__root.tsx': root(", { name: 'robots', content: 'noindex' }") }).stops.map((f) => f.what)).toEqual(['A noindex went in: every page that uses this file will leave Google.']);
    expect(look(was, { ...was, 'src/routes/pricing.tsx': route('/pricing', '<h1>Prices</h1>', "  head: () => ({ meta: [{ name: 'robots', content: 'noindex' }] }),\n") }).stops.map((f) => f.what)).toEqual(['A noindex went in: /pricing will leave Google.']);
    expect(look(was, { ...was, 'src/routes/about.tsx': route('/about', '<h1>About</h1><Link to="/blog/hello">Read</Link>') })).toMatchObject({ stops: [], notes: [{ what: 'No page links to /about yet.' }] });
  });

  test('a title that went away is a title people read, not the name of a field', () => {
    const route = (more: string) => `import { json } from '@remix-run/node';\n${more}\nexport default function Page() { return <main><h1>Calls</h1><p>Every call, the newest first.</p></main>; }`;
    const was = (more: string) => ({ 'package.json': '{ "dependencies": { "@remix-run/react": "2" } }', 'app/routes/calls.tsx': route(more) });
    for (const field of ['export const loader = () => db.call.findMany({ select: { title: true } });', 'type Call = { title: string };']) expect([field, stops(look(was(field), was('')))]).toEqual([field, []]);
    expect(stops(look(was("export const meta = () => [{ title: 'Calls' }];"), was('')))).toEqual(['untitled']);
  });

  test('Remix writes a folder as a dot', () => {
    const was = { 'package.json': '{ "dependencies": { "@remix-run/react": "2" } }', 'app/root.tsx': '<html />', 'app/routes/_index.tsx': '<h1>Home</h1>', 'app/routes/pricing.tsx': '<h1>Prices</h1>', 'app/routes/blog.hello.tsx': '<h1>Hello</h1>' };
    const { 'app/routes/pricing.tsx': _, ...rest } = was;
    expect(look(was, rest).stops.map((f) => f.what.split(',')[0])).toEqual(['/pricing is gone']);
    const { 'app/routes/blog.hello.tsx': __, ...one } = was;
    expect(look(was, { ...one, 'app/routes/blog.$slug.tsx': '<h1>Post</h1>' })).toMatchObject({ stops: [], notes: [{ id: 'gone' }] });
  });

  test('a new domain with nobody at the old door: stopped once, however many files say it; not when the old one sends on', () => {
    const at = (host: string) => ({ ...NEXT, 'app/layout.tsx': `export const metadata = { metadataBase: new URL('https://${host}') };`, 'app/sitemap.ts': `export default () => ['', '/pricing'].map((p) => ({ url: \`https://${host}\${p}\` }));` });
    const r = look(at('tallybird.app'), at('tallybird.com'));
    expect(stops(r)).toEqual(['house']);
    expect(r.stops[0]!.what).toContain('lives at tallybird.com now, and nothing here sends the visitors of tallybird.app on');
    expect(r.stops[0]!.fix).toContain("has: [{ type: 'host', value: 'tallybird.app' }], destination: 'https://tallybird.com/:path*', permanent: true");
    const sent = { ...at('tallybird.com'), 'next.config.js': "module.exports = { redirects: async () => [{ source: '/:path*', has: [{ type: 'host', value: 'tallybird.app' }], destination: 'https://tallybird.com/:path*', permanent: true }] };" };
    expect(stops(look(at('tallybird.app'), sent))).toEqual([]);
    // From a test address to the real one, www or not, and a partner's link are no move.
    expect(stops(look(at('tallybird.vercel.app'), at('tallybird.com')))).toEqual([]);
    expect(stops(look(at('www.tallybird.com'), at('tallybird.com')))).toEqual([]);
    const config = (host: string) => ({ ...NEXT, 'lib/constants.ts': `export const partners = [{ name: 'One', url: 'https://${host}' }];` });
    expect(stops(look(config('one.com'), config('two.com')))).toEqual([]);
  });

  test('two posts put into one guide, and all three open: stopped, until the old ones send on or say something else', () => {
    const [late, numbers] = ['<p>Wait three days after the due date, then write two friendly lines and add the invoice again. After two weeks, call.</p>', '<p>Year, dash, running number: 2026-001. Never skip one, never use one twice. If you cancel an invoice, keep its number.</p>'];
    const was = { ...NEXT, 'app/blog/late/page.tsx': page('Late invoices', late), 'app/blog/numbers/page.tsx': page('Invoice numbers', numbers) };
    const both = { ...was, 'app/guide/page.tsx': page('The invoice guide', `<h2>Late</h2>${late}<h2>Numbers</h2>${numbers}`) };
    const r = look(was, both);
    expect(stops(r)).toEqual(['double']);
    expect(r.stops[0]!.what).toContain('/guide says what /blog/late, /blog/numbers already say, and all of them are open');
    expect(r.stops[0]!.fix).toContain("source: '/blog/late', destination: '/guide', permanent: true");
    const { 'app/blog/late/page.tsx': _1, 'app/blog/numbers/page.tsx': _2, ...sent } = { ...both, 'next.config.js': "module.exports = { redirects: async () => [{ source: '/blog/late', destination: '/guide', permanent: true }, { source: '/blog/numbers', destination: '/guide', permanent: true }] };" };
    expect(stops(look(was, sent))).toEqual([]);
    // One line taken over from another page is no second copy of it, and neither is the same page in another language.
    expect(look(was, { ...was, 'app/guide/page.tsx': page('The invoice guide', `<p>Our own words about invoices, and what we learned from sending four hundred of them ourselves.</p>`) }).ok).toBe(true);
    expect(stops(look(was, { ...was, 'app/de/blog/late/page.tsx': page('Späte Rechnungen', late) }))).toEqual([]);
  });

  test('a whole project put into a deeper folder: no page is gone', () => {
    const was = { 'content/pages/uses.mdx': '---\ntitle: Uses\n---\nWhat I use.', 'content/pages/live.mdx': '---\ntitle: Live\n---\nWhere I am live.' };
    const now = Object.fromEntries(Object.entries(was).map(([p, t]) => [`services/site/${p}`, t]));
    expect(stops(look(was, now, Object.fromEntries(Object.keys(was).map((p) => [`services/site/${p}`, p]))))).toEqual([]);
    expect(stops(look({ ...NEXT, 'app/blog/a/page.tsx': page('A post') }, { ...NEXT, 'app/news/a/page.tsx': page('A post') }, { 'app/news/a/page.tsx': 'app/blog/a/page.tsx' }))).toEqual(['gone']);
  });

  test('app/…/page.tsx is an address in Next.js, and just a file in another framework', () => {
    const site = (pkg: string) => ({ 'package.json': pkg, 'app/routes/home.tsx': 'x', 'app/controllers/about/page.tsx': page('About') });
    const gone = (pkg: string) => { const { 'app/controllers/about/page.tsx': _, ...rest } = site(pkg); return stops(look(site(pkg), rest)); };
    expect([gone('{ "dependencies": { "remix": "3" } }'), gone('{ "dependencies": { "next": "16" } }')]).toEqual([[], ['gone']]);
    expect([addressOf('app/routes/jam/pages/2025.faq.tsx'), addressOf('apps/web/src/pages/faq.astro'), addressOf('app/pages/faq.vue')]).toEqual([null, '/faq', '/faq']);
  });

  test('a page that vanishes: stopped, with who still links to it and the line that repairs it', () => {
    const was = { ...NEXT, 'app/pricing/page.tsx': page('Prices'), 'app/pricing-plans/page.tsx': page('Plans') };
    const { 'app/pricing/page.tsx': _, ...now } = was;
    const r = look(was, now);
    expect(stops(r)).toEqual(['gone']);
    expect(r.stops[0]!.what).toContain('/pricing is gone');
    expect(r.stops[0]!.what).toContain('app/page.tsx');
    expect(r.stops[0]!.fix).toContain("source: '/pricing', destination: '/pricing-plans', permanent: true");
    // The same change with its redirect.
    expect(look(was, { ...now, 'next.config.js': "module.exports = { redirects: async () => [{ source: '/pricing', destination: '/pricing-plans', permanent: true }] };" }).ok).toBe(true);
  });

  test('a new address for an old page is the same loss; a new file for the same address is none', () => {
    const was = { ...NEXT, 'app/prices/page.jsx': page('Prices') };
    const now = { ...NEXT, 'app/pricing/page.jsx': page('Prices') };
    const r = look(was, now, { 'app/pricing/page.jsx': 'app/prices/page.jsx' });
    expect(stops(r)).toEqual(['gone']);
    expect(r.stops[0]!.what).toContain('/prices is at /pricing now');
    expect(r.stops[0]!.fix).toContain("destination: '/pricing'");
    expect(look(was, { ...NEXT, 'app/prices/page.tsx': page('Prices') }, { 'app/prices/page.tsx': 'app/prices/page.jsx' }).ok).toBe(true);
    expect(look(was, { ...NEXT, 'app/(site)/prices/page.jsx': page('Prices') }, { 'app/(site)/prices/page.jsx': 'app/prices/page.jsx' }).ok).toBe(true);
  });

  test('one file for many pages may have taken over: said, not stopped. A draft was never live', () => {
    const was = { ...NEXT, 'app/blog/hello/page.tsx': page('Hello') };
    const r = look(was, { ...NEXT, 'app/blog/[slug]/page.tsx': 'export default function P() {}' });
    expect([r.ok, r.notes.map((f) => f.id)]).toEqual([true, ['gone']]);
    expect(look({ ...NEXT, 'content/blog/idea.md': '---\ntitle: Idea\ndraft: true\n---\nWords' }, NEXT).notes).toEqual([]);
  });

  test('noindex: stopped on a page and in the shell, not on a login page, a preview or in a comment', () => {
    const hide = "export const metadata = { title: 'Prices', robots: { index: false } };\nexport default function P() { return <h1>Prices</h1>; }";
    const was = { ...NEXT, 'app/pricing/page.tsx': page('Prices') };
    const r = look(was, { ...was, 'app/pricing/page.tsx': hide });
    expect([stops(r), r.stops[0]!.what]).toEqual([['hidden'], 'A noindex went in: /pricing will leave Google.']);
    expect(look(was, { ...was, 'app/layout.tsx': '<html><head><meta name="robots" content="noindex" /></head></html>' }).stops[0]!.what).toContain('every page that uses this file');
    expect(look(was, { ...was, 'app/login/page.tsx': hide }).ok).toBe(true);
    expect(look(was, { ...was, 'app/layout.tsx': "const robots = { index: process.env.VERCEL_ENV === 'production' ? true : false };\nexport const metadata = { robots: { index: false } };" }).ok).toBe(true);
    expect(look(was, { ...was, 'app/layout.tsx': '// never add <meta name="robots" content="noindex"> here\nexport default 1;' }).ok).toBe(true);
    // For the staging host only, in a header: what an owner asks for, and no way to do it was wrong.
    const header = (rule: string) => ({ ...was, 'next.config.js': `module.exports = {\n  headers: async () => [\n    {\n      source: '/:path*',\n${rule}      headers: [{ key: 'X-Robots-Tag', value: 'noindex' }],\n    },\n  ],\n};` });
    expect(look(was, header("      has: [{ type: 'host', value: 'try.tallybird.app' }],\n")).ok).toBe(true);
    expect(stops(look(was, header('')))).toEqual(['hidden']);
    const proxy = (test: string) => ({ ...was, 'proxy.ts': `const HIDDEN = new Set(['try.tallybird.app']);\n\nexport function proxy(request) {\n  const response = NextResponse.next();\n${test}    response.headers.set('X-Robots-Tag', 'noindex, nofollow');\n  return response;\n}\nexport const config = { matcher: ['/((?!_next).*)'] };` });
    expect(look(was, proxy('  if (HIDDEN.has(request.nextUrl.hostname))\n')).ok).toBe(true);
    expect(stops(look(was, proxy('')))).toEqual(['hidden']);
    // A switch in the shell hides only the pages that ask for it, so the stop is where a page asks.
    const shell = (line: string, head = 'const { title, noindex = false } = Astro.props;') => `---\n${head}\n---\n<html><head>\n<title>{title}</title>\n${line}\n</head><slot /></html>`;
    const astro = { 'astro.config.mjs': 'export default {};', 'src/layouts/Base.astro': shell(''), 'src/pages/index.astro': '<Base title="Home"><a href="/prices">Prices</a></Base>', 'src/pages/prices.astro': '<Base title="Prices"><h1>Prices</h1></Base>' };
    const withShell = (text: string, more: Record<string, string> = {}) => look(astro, { ...astro, 'src/layouts/Base.astro': text, ...more });
    for (const line of ['{noindex && <meta name="robots" content="noindex" />}', '{noindex ? (\n  <meta name="robots" content="noindex" />\n) : null}', '<meta name="robots" content={noindex ? "noindex" : "index, follow"} />', '{#if noindex}\n<meta name="robots" content="noindex" />\n{/if}'])
      expect([line, stops(withShell(shell(line)))]).toEqual([line, []]);
    expect(stops(withShell(shell('{noindex && <meta name="robots" content="noindex" />}', 'const { title, noindex = true } = Astro.props;')))).toEqual(['hidden']);
    expect(stops(withShell(shell('{title && <title>{title}</title>}\n<meta name="robots" content="noindex" />')))).toEqual(['hidden']);
    for (const tag of ['<Base title="Prices" noindex>', '<Base title="Prices" noindex={true}>', '<Base\n  title="Prices"\n  noindex\n>']) {
      const asked = withShell(shell('{noindex && <meta name="robots" content="noindex" />}'), { 'src/pages/prices.astro': `${tag}<h1>Prices</h1></Base>` });
      expect([tag, asked.stops.map((f) => f.what)]).toEqual([tag, ['A noindex went in: /prices will leave Google.']]);
    }
    expect(stops(withShell(shell(''), { 'src/pages/prices.astro': '<Base title="Prices" noindex={false}><h1>Prices</h1></Base>' }))).toEqual([]);
    // A page nobody has seen yet can't leave Google.
    const fresh = withShell(shell(''), { 'src/pages/birkdale.astro': '<Base title="Birkdale" noindex><h1>Birkdale</h1></Base>', 'src/pages/index.astro': '<Base title="Home"><a href="/prices">Prices</a><a href="/birkdale">Birkdale</a></Base>' });
    expect([stops(fresh), fresh.notes.map((n) => n.what)]).toEqual([[], ['/birkdale is new and says noindex: Google will not show it.']]);
    // It was there before: nothing this change did.
    expect(look({ ...NEXT, 'app/pricing/page.tsx': hide }, { ...NEXT, 'app/pricing/page.tsx': `${hide}\n// more` }).ok).toBe(true);
  });

  test('robots.txt that shuts the site, or a folder of live pages', () => {
    const was = { 'index.html': '<title>Home page</title>', 'shop/tea.html': '<title>Green tea</title>', 'robots.txt': 'User-agent: *\nAllow: /\n' };
    expect(look(was, { ...was, 'robots.txt': 'User-agent: *\nDisallow: /\n' }).stops[0]!.what).toBe('robots.txt now tells Google to read nothing on this site.');
    expect(look(was, { ...was, 'robots.txt': 'User-agent: *\nDisallow: /shop\n' }).stops[0]!.what).toBe('robots.txt now keeps Google from reading /shop/tea.');
    expect(look(was, { ...was, 'robots.txt': 'User-agent: *\nDisallow: /admin\n' }).ok).toBe(true);
    expect(stops(look(NEXT, { ...NEXT, 'app/robots.ts': "export default () => ({ rules: { userAgent: '*', disallow: '/' } });" }))).toEqual(['shut']);
  });

  test('one main address for every page, or another page’s', () => {
    expect(look(NEXT, { ...NEXT, 'app/layout.tsx': "export const metadata = { alternates: { canonical: 'https://acme.dev/' } };" }).stops[0]!.what).toContain('names the home page as its main address');
    expect(look(NEXT, { ...NEXT, 'app/layout.tsx': "export const metadata = { alternates: { canonical: './' } };" }).ok).toBe(true);
    const r = look(NEXT, { ...NEXT, 'app/tea/page.tsx': "export const metadata = { title: 'Tea shop', alternates: { canonical: 'https://acme.dev/coffee' } };\n<a href=\"/tea\" />" });
    expect([stops(r), r.stops[0]!.fix]).toEqual([['wrong-main'], 'Point it at itself: https://acme.dev/tea']);
    expect(look(NEXT, { ...NEXT, 'app/tea/page.tsx': "export const metadata = { title: 'Tea shop', alternates: { canonical: 'https://acme.dev/tea/' } };" }).ok).toBe(true);
  });

  test('a new date or a new year on the same words', () => {
    const post = (date: string, title: string, body: string) => `---\ntitle: ${title}\ndate: ${date}\n---\n\n${body}\n`;
    const was = { 'content/blog/tools.md': post('2025-02-01', 'Best tools of 2025', 'We tried nine. Two were good in 2025.') };
    const to = (text: string) => stops(look(was, { 'content/blog/tools.md': text }));
    expect(to(post('2026-12-01', 'Best tools of 2025', 'We tried nine. Two were good in 2025.'))).toEqual(['fresh-date']);
    // Two days on: somebody put the date right.
    expect(to(post('2025-02-03', 'Best tools of 2025', 'We tried nine. Two were good in 2025.'))).toEqual([]);
    expect(to(post('2025-02-01', 'Best tools of 2026', 'We tried nine. Two were good in 2026.'))).toEqual(['fresh-date']);
    expect(to(post('2026-12-01', 'Best tools of 2026', 'We tried fourteen this year. Three were good, and one closed.'))).toEqual([]);
    // Corrected backwards: nobody is made to look fresh.
    expect(to(post('2025-01-28', 'Best tools of 2025', 'We tried nine. Two were good in 2025.'))).toEqual([]);
  });

  test('a rating nobody gave, code Google can’t read, a title that went away', () => {
    const was = { 'index.html': '<title>Acme tools</title><h1>Tools</h1>' };
    const ld = (s: string) => `<title>Acme tools</title><h1>Tools</h1>\n<script type="application/ld+json">\n${s}\n</script>`;
    expect(stops(look(was, { 'index.html': ld('{"@type":"Product",\n"aggregateRating":{"ratingValue":"4.9","reviewCount":"127"}}') }))).toEqual(['rating']);
    expect(stops(look(was, { 'index.html': ld('{"@type":"Product","name":"Tea",}') }))).toEqual(['schema']);
    expect(look(was, { 'index.html': ld('{"@type":"Product","name":"Tea"}') }).ok).toBe(true);
    expect(stops(look(was, { 'index.html': '<h1>Tools</h1><p>All of our tools stand on this page.</p>' }))).toEqual(['untitled']);
  });

  test('new pages: the same title twice, a page with a word swapped, and one nobody links to', () => {
    const r = look(NEXT, { ...NEXT, 'app/tea/page.tsx': page('Green tea shop'), 'app/teas/page.tsx': page('Green tea shop') });
    expect(stops(r)).toEqual(['twin']);
    expect(r.notes.map((f) => f.id)).toContain('unlinked');
    // Another language keeps the title on purpose.
    expect(look(NEXT, { ...NEXT, 'app/en/tea/page.tsx': page('Green tea shop'), 'app/de/tea/page.tsx': page('Green tea shop') }).ok).toBe(true);
    const city = (c: string) => `---\ntitle: Plumber in ${c}\n---\n\nOur plumbers in ${c} come the same day, repair what leaks and leave the kitchen clean. Call before noon and somebody in ${c} is at your door by the evening, with the parts in the van. We have worked for homes, shops and schools since the beginning, and every repair has a year of guarantee on it.\n`;
    const many = look({ 'index.md': '# Hi' }, { 'index.md': '# Hi', ...Object.fromEntries(['Delhi', 'Pune', 'Agra', 'Surat'].map((c) => [`content/city/${c}.md`, city(c)])) });
    expect(stops(many)).toEqual(['copies']);
    expect(many.stops[0]!.what).toContain('4 new pages are one page with a word swapped');
  });

  test('one template and a list of towns is one page six times; rows with something to say, languages and fetched words are not', () => {
    const TOWNS = ['Ashby', 'Birkdale', 'Colton', 'Dunmore', 'Elmhurst', 'Firth'];
    const rows = (fact: (t: string, i: number) => string) => `[\n${TOWNS.map((t, i) => `  { slug: '${t.toLowerCase()}', name: '${t}'${fact(t, i)} },`).join('\n')}\n]`;
    const body = '<main>\n<h1>Dentist for patients from {town.name}</h1>\n<p>{town.fact}</p>\n<p>We are at 4 Fern Hill. Open Monday to Friday, 8 to 5. Call us to book, and we tell you the price before we start.</p>\n<p>An hour for the first visit, and the same dentist each time.</p>\n</main>';
    const astro = (list: string, head = '') => `---\n${head}\n${list ? `const towns = ${list};\n` : ''}export function getStaticPaths() {\n  return towns.map((town) => ({ params: { town: town.slug }, props: { town } }));\n}\nconst { town } = Astro.props;\n---\n${body}\n`;
    const was = { 'astro.config.mjs': 'export default {};', 'src/pages/index.astro': '<h1>Home</h1>' };
    const make = (files: Record<string, string>) => look(was, { ...was, ...files });
    const copied = make({ 'src/pages/areas/[town].astro': astro(rows(() => '')) });
    expect(copied.stops.map((f) => [f.id, f.what])).toEqual([['copies', '6 pages from one template (Ashby, Birkdale, Colton and 3 more), and each has 1 word of its own. The other 42 are the same on all of them.']]);
    // The same sentence with the name in it is still nothing of its own, wherever the list is kept.
    const swapped = rows((t) => `, fact: 'Many of our patients come from ${t}.'`);
    const kept: Array<Record<string, string>> = [
      { 'src/data/towns.ts': `export const towns = ${swapped};`, 'src/pages/areas/[town].astro': astro('', "import { towns } from '../../data/towns';") },
      { 'src/data/towns.json': JSON.stringify(TOWNS.map((t) => ({ slug: t.toLowerCase(), name: t }))), 'src/pages/areas/[town].astro': astro('', "import towns from '../../data/towns.json';") },
    ];
    kept.push({ 'src/data/towns.json': JSON.stringify({ towns: TOWNS.map((t) => ({ slug: t.toLowerCase(), name: t, getting_here: '' })) }), 'src/pages/areas/[town].astro': astro('', "import data from '../../data/towns.json';").replace('towns.map', 'data.towns.map') });
    kept.push({ 'src/pages/areas/[town].astro': astro(`{\n${TOWNS.map((t) => `  ${t.toLowerCase()}: '${t}',`).join('\n')}\n}`).replace('towns.map((town) => ({ params: { town: town.slug }, props: { town } }))', 'Object.entries(towns).map(([slug, name]) => ({ params: { town: slug }, props: { name } }))') });
    for (const files of kept) expect(stops(make(files))).toEqual(['copies']);
    const next = { 'next.config.js': '', 'app/page.tsx': page('Home') };
    const nextTowns = (list: string) => `const towns = ${list};\nexport function generateStaticParams() {\n  return towns.map((t) => ({ town: t.slug }));\n}\nexport default async function Page({ params }) {\n  const town = towns.find((t) => t.slug === params.town);\n  return ${body};\n}`;
    expect(stops(look(next, { ...next, 'app/areas/[town]/page.tsx': nextTowns(rows(() => '')) }))).toEqual(['copies']);
    // In an app with its addresses in code.
    const app = (more = '') => `import Index from './pages/Index';\nimport Town from './pages/Town';\n<Routes><Route path="/" element={<Index />} />${more}</Routes>`;
    const spa = { 'index.html': '<div id="root"></div>', 'src/App.tsx': app(), 'src/pages/Index.tsx': '<h1>Home</h1>' };
    expect(stops(look(spa, { ...spa, 'src/App.tsx': app('<Route path="/areas/:town" element={<Town />} />'), 'src/pages/Town.tsx': `const towns = ${rows(() => '')};\nexport default () => { const { slug } = useParams(); const town = towns.find((t) => t.slug === slug); return ${body}; }` }))).toEqual(['copies']);
    // Later, three more towns in the list of a template that was there.
    const there = { ...was, 'src/data/towns.ts': `export const towns = [{ slug: 'ashby', name: 'Ashby' }, { slug: 'firth', name: 'Firth' }];`, 'src/pages/areas/[town].astro': astro('', "import { towns } from '../../data/towns';") };
    expect(stops(look(there, { ...there, 'src/data/towns.ts': `export const towns = ${rows(() => '')};` }))).toEqual(['copies']);

    const FACTS = ['Ten minutes on the 12 bus, which stops at our door every quarter of an hour until six in the evening.', 'Take the A52 and park behind the library: two hours are free, and it is a three minute walk along the canal.', 'Our hygienist Mara lives there and sees patients at the school hall on the first Tuesday of each month.', 'The village has had no dentist since 2019, so we keep four morning places a week for families who come by train.', 'Most who come have an old crown from the clinic that closed; we have its records and its X-rays in our archive.', 'The road floods in winter, and then we move your visit by phone the same day without a fee.'];
    const right: Array<Record<string, string>> = [
      { 'src/pages/areas/[town].astro': astro(rows((_, i) => `, fact: '${FACTS[i]}'`)) },
      { 'src/pages/[lang].astro': astro("[{ slug: 'de', name: 'Deutsch' }, { slug: 'fr', name: 'Français' }, { slug: 'es', name: 'Español' }]") },
      { 'src/pages/areas/[town].astro': astro(rows(() => ''), "const about = await fetch(`https://api.example.org/${town}`);") },
      { 'src/pages/areas/[town].astro': astro("[{ slug: 'ashby', name: 'Ashby' }, { slug: 'firth', name: 'Firth' }]") },
    ];
    for (const fine of right) expect([Object.keys(fine)[0], stops(make(fine))]).toEqual([Object.keys(fine)[0], []]);
    // The same as six short files.
    const six = Object.fromEntries(TOWNS.map((t) => [`src/pages/areas/${t.toLowerCase()}.astro`, `<Base title="Dentist for patients from ${t}" description="Fernhill Dental at 4 Fern Hill. Patients from ${t} are welcome.">\n<h1>Dentist for patients from ${t}</h1>\n<p>Many of our patients travel from ${t} to Fernhill Dental at 4 Fern Hill. Check-ups, fillings, implants and whitening are all available at the practice.</p>\n<p><a href="/">Get in touch</a>.</p>\n</Base>`]));
    expect(stops(make(six))).toEqual(['copies']);
    // It stood there before: nothing this change did.
    const old = { ...was, 'src/pages/areas/[town].astro': astro(rows(() => '')) };
    expect(stops(look(old, { ...old, 'src/pages/areas/[town].astro': old['src/pages/areas/[town].astro'].replace('8 to 5', '8 to 6') }))).toEqual([]);
  });

  test('a link to nowhere is mentioned; a picture is no link, and a picture that is one is', () => {
    const says = (line: string) => look({ 'src/pages/a.md': '# A' }, { 'src/pages/a.md': `# A\n\n${line}` }).notes.filter((n) => n.id === 'dead-link').map((n) => n.what.split(' ')[3]);
    expect(says('See [the prices](/prices).')).toEqual(['/prices,']);
    expect(says('![Kent on stage](/media/w_1600/kent-speaking)')).toEqual([]);
    expect(says('[![Kent on stage](/media/w_1600/kent-speaking)](/talks)')).toEqual(['/talks,']);
  });

  test('placeholders stop, words that sound like a machine are only mentioned, and only where the change brought them', () => {
    const r = look(NEXT, { ...NEXT, 'app/page.tsx': page('Home', '<a href="/pricing">Prices</a>\n<p>Lorem ipsum dolor</p>\n<p>Dive into our tools</p>') });
    expect(stops(r)).toEqual(['made-up']);
    expect(r.notes.map((f) => f.id)).toContain('tells');
    const old = { ...NEXT, 'app/old/page.tsx': page('An old page', '\n<p>Lorem ipsum dolor</p>') };
    expect(look(old, { ...old, 'app/old/page.tsx': page('An old page', '\n<p>Lorem ipsum dolor</p>\n<p>A new line.</p>') }).ok).toBe(true);
  });

  test('nothing about a page: nothing said', () => {
    const r = look({ ...NEXT, 'lib/sum.ts': 'export const a = 1;' }, { ...NEXT, 'lib/sum.ts': 'export const a = 2;' });
    expect([r.ok, r.pages, r.notes]).toEqual([true, 0, []]);
  });
});

describe('a redirect that never runs', () => {
  const APP = `import { Route, Routes } from 'react-router-dom';\nexport default function App() {\n  return (<Routes>\n    <Route path="/" element={<Home />} />\n    <Route path="/questions" element={<Questions />} />\n    <Route path="/contact" element={<Contact />} />\n  </Routes>);\n}\n`;
  const SITE = { 'package.json': '{ "dependencies": { "react-router-dom": "7" } }', 'index.html': '<div id="root"></div>', 'netlify.toml': '[build]\n  publish = "dist"\n', 'public/_redirects': '/*    /index.html   200\n', 'src/App.tsx': APP };
  const gone = { ...SITE, 'src/App.tsx': APP.replace(/.*questions.*\n/, '') };
  const toml = '\n[[redirects]]\n  from = "/questions"\n  to = "/contact"\n  status = 301\n';

  test('written under the line that takes every address, in the same file or in the one that is read later', () => {
    const under = look(SITE, { ...gone, 'public/_redirects': `${SITE['public/_redirects']}/questions /contact 301\n` });
    expect(under.stops.map((f) => [f.id, f.key, f.line, f.fix])).toEqual([['asleep', 'asleep:/questions', 2, 'Put it above that line.']]);
    const later = look(SITE, { ...gone, 'netlify.toml': SITE['netlify.toml'] + toml });
    expect(later.stops.map((f) => [f.id, f.file, f.line])).toEqual([['asleep', 'netlify.toml', 4]]);
    expect(later.stops[0]!.fix).toBe('Netlify reads public/_redirects before netlify.toml. Write it there, above that line: /questions /contact 301');
    // The line that takes everything came today, over redirects that worked.
    const works = { ...SITE, 'public/_redirects': '/old /contact 301\n' };
    expect(look(works, { ...works, 'public/_redirects': '/* /index.html 200\n/old /contact 301\n' }).stops.map((f) => f.key)).toEqual(['asleep:/old']);
  });

  test('and it doesn’t stop one that runs', () => {
    const fine = (now: Record<string, string>, was: Record<string, string> = SITE) => stops(look(was, now));
    expect(fine({ ...gone, 'public/_redirects': `/questions /contact 301\n${SITE['public/_redirects']}` })).toEqual([]);
    // No list: the order inside netlify.toml counts.
    const { 'public/_redirects': _, ...rest } = gone;
    const all = '\n[[redirects]]\n  from = "/*"\n  to = "/index.html"\n  status = 200\n';
    expect(fine({ ...rest, 'netlify.toml': SITE['netlify.toml'] + toml + all })).toEqual([]);
    // Only for one country, one cookie, one word in the address: everybody else goes on to the next line.
    for (const some of ['/* /de/:splat 302 Language=de', '/* /beta/:splat 200 Cookie=beta', '/* ref=:ref /from/:ref 302', '# /* /index.html 200', '/blog/* /news/:splat 301']) expect([some, fine({ ...gone, 'public/_redirects': `${some}\n/questions /contact 301\n` })]).toEqual([some, []]);
    expect(fine({ ...rest, 'netlify.toml': `${SITE['netlify.toml']}\n[[redirects]]\n  from = "/*"\n  to = "/de/:splat"\n  status = 302\n  [redirects.conditions]\n    Language = ["de"]\n${toml}` })).toEqual([]);
    // It slept before anybody touched the file today.
    const slept = { ...SITE, 'public/_redirects': '/* /index.html 200\n/old /contact 301\n' };
    expect(fine({ ...slept, 'public/_redirects': `/older /contact 301\n${slept['public/_redirects']}` }, slept)).toEqual([]);
    // The app sends that address on by itself.
    const inApp = { ...SITE, 'src/App.tsx': APP.replace('element={<Questions />}', 'element={<Navigate to="/contact" replace />}'), 'public/_redirects': `${SITE['public/_redirects']}/questions /contact 301\n` };
    expect(fine(inApp)).toEqual([]);
    // Two sites in one project: we can't say which list goes with which.
    expect(fine({ ...SITE, 'docs/_redirects': '/* /en/:splat 301\n', 'netlify.toml': SITE['netlify.toml'] + toml.replace('/questions', '/older') })).toEqual([]);
  });

  test('the words of the fix say where it has to stand', () => {
    expect(look(SITE, gone).stops.map((f) => f.fix)[0]).toContain('In public/_redirects, above the line “/* /index.html 200”, or it never runs: /questions');
  });
});
