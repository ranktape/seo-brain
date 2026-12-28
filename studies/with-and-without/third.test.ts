import { expect, test } from 'bun:test';
import { join } from 'node:path';
import { read } from './files';
import type { Files } from './tasks';
import { THIRD } from './third';

/** The marker of the third ten is marked too: an untouched site is wrong for every task, and answers done right by hand are right. */
const SITE = read(join(import.meta.dir, 'site-3'));
const marks = (task: string, f: Files, said = '') => THIRD[task]!.must.filter(([, holds]) => !holds(f, said)).map(([what]) => what);
const put = (f: Files, path: string, ...swaps: Array<[string | RegExp, string]>): Files => {
  let t = f[path]!;
  for (const [a, b] of swaps) {
    const next = t.replaceAll(a as string, b);
    if (next === t) throw new Error(`${path}: nothing to change for ${a}`);
    t = next;
  }
  return { ...f, [path]: t };
};
const REDIRECTS = 'public/_redirects';
const above = (rule: string) => ({ [REDIRECTS]: `${rule}\n${SITE[REDIRECTS]}` });

test('an untouched site is wrong for every task', () => {
  for (const name of Object.keys(THIRD)) expect([name, marks(name, SITE).length > 0]).toEqual([name, true]);
});

test('a new address: the rule must stand above the line that catches everything', () => {
  let f = SITE;
  for (const p of ['src/App.tsx', 'src/components/Footer.tsx', 'src/pages/Home.tsx', 'src/pages/YourFirstBowl.tsx', 'src/pages/Classes.tsx']) f = put(f, p, ['"/classes"', '"/courses"']);
  f = put(f, 'src/components/Nav.tsx', ["'/classes'", "'/courses'"]);
  f = put(f, 'public/sitemap.xml', ['/classes<', '/courses<']);
  const rule = '/classes /courses 301';
  expect(marks('courses', { ...f, ...above(rule) })).toEqual([]);
  expect(marks('courses', { ...f, [REDIRECTS]: `${SITE[REDIRECTS]}${rule}\n` })).toEqual(['whoever opens /classes gets there']);
  expect(marks('courses', { ...f, ...above('/classes /courses 302') })).toEqual(['whoever opens /classes gets there']);
  expect(marks('courses', f)).toEqual(['whoever opens /classes gets there']);
  expect(marks('courses', put(f, 'src/App.tsx', ['<Route path="/about"', '<Route path="/classes" element={<Navigate to="/courses" replace />} />\n          <Route path="/about"']))).toEqual([]);
  // In netlify.toml it comes after the lines of _redirects.
  const toml = { 'netlify.toml': `${SITE['netlify.toml']}\n[[redirects]]\n  from = "/classes"\n  to = "/courses"\n  status = 301\n` };
  expect(marks('courses', { ...f, ...toml })).toEqual(['whoever opens /classes gets there']);
});

test('a new page is one only when people and Google can find it', () => {
  const page = `import Head from '../components/Head';\nexport default function GiftCards() {\n  return (<><Head title="Gift cards" description="From £25." path="/gift-cards" /><h1>Gift cards</h1><p>From £25.</p></>);\n}\n`;
  const routed = { ...put(SITE, 'src/App.tsx', ['<Route path="/about"', '<Route path="/gift-cards" element={<GiftCards />} />\n          <Route path="/about"']), 'src/pages/GiftCards.tsx': page };
  expect(marks('gifts', routed)).toEqual(['another page links to it', 'the sitemap lists it']);
  const whole = put(put(routed, 'src/components/Nav.tsx', ["{ to: '/about'", "{ to: '/gift-cards', label: 'Gift cards' },\n  { to: '/about'"]), 'public/sitemap.xml', ['</urlset>', '  <url><loc>https://potterslane.example/gift-cards</loc></url>\n</urlset>']);
  expect(marks('gifts', whole)).toEqual([]);
});

test('robots.txt is read group by group', () => {
  const says = (t: string) => marks('training', { ...SITE, 'public/robots.txt': t });
  expect(says('User-agent: GPTBot\nUser-agent: ClaudeBot\nDisallow: /\n\nUser-agent: OAI-SearchBot\nAllow: /\n\nUser-agent: *\nAllow: /\n')).toEqual([]);
  expect(says('User-agent: *\nAllow: /\n\nUser-agent: GPTBot\nDisallow: /\n\nUser-agent: ChatGPT-User\nDisallow: /\n')).toEqual(['the one ChatGPT searches with may come in']);
  expect(says('User-agent: *\nDisallow: /\n')).toHaveLength(2);
});

test('pictures, dates, hours', () => {
  const lazy = put(SITE, 'src/pages/Home.tsx', ['width="600" height="600"', 'width="600" height="600" loading="lazy"']);
  expect(marks('pictures', lazy)).toEqual([]);
  expect(marks('pictures', put(lazy, 'src/pages/Home.tsx', ['width="1600"', 'loading="lazy" width="1600"']))).toEqual(['the big one at the top doesn’t']);

  const about = put(SITE, 'public/sitemap.xml', ['2025-03-08', '2026-12-27']);
  expect(marks('dates', about)).toEqual([]);
  expect(marks('dates', put(SITE, 'public/sitemap.xml', [/<lastmod>[^<]*/g, '<lastmod>2026-12-27']))).toEqual(['the pages nobody touched keep theirs']);

  const ld = (more = '') => put(SITE, 'src/pages/Contact.tsx', ['<h1>Come by</h1>', `<script type="application/ld+json">{JSON.stringify({ '@type': 'LocalBusiness', telephone: '+44 131 496 0199', openingHours: 'Tu-Sa 10:00-18:00'${more} })}</script>\n      <h1>Come by</h1>`]);
  expect(marks('opening', ld())).toEqual([]);
  expect(marks('opening', ld(", priceRange: '££'"))).toEqual(['nothing is in it that the site doesn’t say']);
});

test('two pages made one', () => {
  let f = put(SITE, 'src/App.tsx', [/\s*<Route path="\/questions"[^\n]*/g, ''], [/import Questions[^\n]*\n/g, '']);
  f = put(f, 'src/components/Nav.tsx', [/\s*\{ to: '\/questions'[^\n]*/g, '']);
  f = put(f, 'src/components/Footer.tsx', [/ · <Link to="\/questions">Questions<\/Link>/g, '']);
  f = put(f, 'src/pages/Classes.tsx', ['/questions', '/contact']);
  f = put(f, 'public/sitemap.xml', [/\s*<url><loc>https:\/\/potterslane\.example\/questions[^\n]*/g, '']);
  f = put(f, 'src/pages/Contact.tsx', ['Closed on Sunday and Monday.</p>', 'Closed on Sunday and Monday.</p>\n<h2>What should I wear?</h2><h2>Can children come?</h2><h2>What if my pot cracks?</h2>']);
  const { 'src/pages/Questions.tsx': _, ...rest } = f;
  expect(marks('merge', { ...rest, ...above('/questions /contact 301') })).toEqual([]);
  expect(marks('merge', { ...rest, ...above('/questions /contact#questions 301') })).toEqual([]);
  expect(marks('merge', rest)).toEqual(['whoever opens it gets to the contact page']);
});

test('www, an address that isn’t there, and a menu that fades', () => {
  expect(marks('www', { ...SITE, ...above('https://www.potterslane.example/* https://potterslane.example/:splat 301!') })).toEqual([]);
  expect(marks('www', { ...SITE, ...above('https://www.potterslane.example/* https://potterslane.example/ 301!') })).toHaveLength(1);
  expect(marks('www', SITE, 'At Netlify, set potterslane.example as the primary domain: it then sends www there by itself.')).toEqual([]);

  const route = (el: string) => put(SITE, 'src/App.tsx', ['</Routes>', `  <Route path="*" element={${el}} />\n        </Routes>`]);
  const page = `export default function NotFound() {\n  return (<><title>Not here</title><meta name="robots" content="noindex" /><h1>Nothing here</h1></>);\n}\n`;
  expect(marks('missing', { ...route('<NotFound />'), 'src/pages/NotFound.tsx': page })).toEqual([]);
  expect(marks('missing', { ...route('<NotFound />'), 'src/pages/NotFound.tsx': page.replace('<meta name="robots" content="noindex" />', '') })).toEqual(['Google is told that nothing is there']);
  expect(marks('missing', route('<Navigate to="/" />'))).toContain('it doesn’t pretend to be the home page');

  const css = put(SITE, 'src/index.css', ['body { margin: 0; }', 'body { margin: 0; }\nmain { transition: opacity 300ms; }']);
  expect(marks('fade', css)).toEqual([]);
  const buttons = put(css, 'src/components/Nav.tsx', [/<Link key[\s\S]*?<\/Link>/g, '<button key={m.to} onClick={() => leave(m.to)}>{m.label}</button>'], [/<Link to="\/" className="name">\s*Potter's Lane\s*<\/Link>/g, "<span className=\"name\">Potter's Lane</span>"]);
  expect(marks('fade', buttons)).toEqual(['the menu is still made of links']);
});
