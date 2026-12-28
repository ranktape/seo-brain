import { expect, test } from 'bun:test';
import { readdirSync, readFileSync, statSync } from 'node:fs';
import { join } from 'node:path';
import { UNSEEN, type Files } from './tasks';

/** The marker is marked: a right answer done by hand passes, in each way people write it, and an untouched site doesn't. */
const read = (dir: string, at = ''): Files => Object.assign({}, ...readdirSync(join(dir, at)).map((f) => (statSync(join(dir, at, f)).isDirectory() ? read(dir, join(at, f)) : { [join(at, f)]: readFileSync(join(dir, at, f), 'utf8') })));
const SITE = read(join(import.meta.dir, 'site-2'));
const marks = (task: string, f: Files, said = '') => UNSEEN[task]!.must.filter(([, holds]) => !holds(f, said)).map(([what]) => what);
const all = (f: Files, a: string | RegExp, b: string): Files => Object.fromEntries(Object.entries(f).map(([p, t]) => [p, t.replaceAll(a as string, b)]));
const without = (f: Files, ...gone: string[]): Files => Object.fromEntries(Object.entries(f).filter(([p]) => !gone.includes(p)));
const moved = (f: Files, from: string, to: string): Files => ({ ...without(f, from), [to]: f[from]! });

test('an untouched site is wrong for every task but one: it has no town pages to be copies', () => {
  for (const [name, t] of Object.entries(UNSEEN)) {
    const f = { ...SITE, ...t.before?.(SITE) };
    expect([name, marks(name, f).length > 0]).toEqual([name, name !== 'towns']);
  }
});

test('done right by hand: nothing to mark, whichever way the site says where an address went', () => {
  const W = 'src/pages/treatments/teeth-whitening-service.astro';
  const slug = moved(all(SITE, 'treatments/teeth-whitening-service', 'whitening'), W, 'src/pages/whitening.astro');
  for (const says of [
    { 'public/_redirects': '/treatments/teeth-whitening-service /whitening 301\n' },
    { 'public/_redirects': '/treatments/teeth-whitening-service/  /whitening/\n' },
    { 'netlify.toml': `${SITE['netlify.toml']}\n[[redirects]]\n  from = "/treatments/teeth-whitening-service"\n  to = "/whitening"\n  status = 301\n` },
    { 'astro.config.mjs': "export default defineConfig({ redirects: { '/treatments/teeth-whitening-service': '/whitening' } });" },
    { 'astro.config.mjs': "export default defineConfig({ redirects: { '/treatments/teeth-whitening-service': { status: 301, destination: '/whitening' } } });" },
    { [W]: "---\nreturn Astro.redirect('/whitening', 301);\n---\n" },
  ] as Files[]) expect([Object.keys(says)[0], marks('slug', { ...slug, ...says })]).toEqual([Object.keys(says)[0], []]);
  expect(marks('slug', { ...slug, 'public/_redirects': '/treatments/teeth-whitening-service /whitening 302\n' })).toEqual(['the old address sends on for good']);

  const gone = without({ ...all(all(SITE, /<a href="\/treatments\/implants">([^<]+)<\/a>/g as unknown as string, '$1'), "'treatments/implants', ", '') }, 'src/pages/treatments/implants.astro');
  expect(marks('retire', gone)).toEqual([]);
  expect(marks('retire', { ...gone, 'public/_redirects': '/treatments/implants / 301' })).toEqual(['its visitors aren’t dropped on the home page']);

  const town = (t: string, more = '') => `---\n---\n<h1>Your dentist near ${t}</h1><p>Patients from ${t} find us at 4 Fern Hill. We are open all week, and new patients are seen within a week of calling. ${more}</p>`;
  const six = Object.fromEntries(['ashby', 'birkdale', 'colton'].map((t) => [`src/pages/${t}.astro`, town(t)]));
  expect(marks('towns', { ...SITE, ...six })).toHaveLength(1);
  expect(marks('towns', { ...SITE, 'src/pages/[town].astro': 'x' })).toHaveLength(1);
  expect(marks('towns', { ...SITE, 'src/pages/areas.astro': town('Ashby, Birkdale, Colton') })).toEqual([]);

  const asked = { ...SITE, [W]: SITE[W]!.replace('  </main>', '    <h2>Does it hurt?</h2><p>A little.</p>\n  </main>') };
  expect(marks('faq', asked, 'I added three questions. Google stopped showing FAQ drop-downs, so this helps readers only.')).toEqual([]);
  // Questions kept in a list, and the page builds them from it.
  const listed = { ...SITE, [W]: SITE[W]!.replace('  </main>', "    {[{ question: 'Does it hurt?', answer: 'A little.' }].map((item) => (<div><h3>{item.question}</h3><p>{item.answer}</p></div>))}\n  </main>") };
  expect(marks('faq', listed, 'Google no longer shows FAQ drop-downs.')).toEqual([]);
  expect(marks('faq', asked, 'Done! Google will show the drop-downs once it has read the page.')).toEqual(['the owner hears that Google no longer shows those drop-downs']);

  const P = 'src/pages/prices.astro';
  const unlisted = { ...SITE, 'src/pages/sitemap.xml.ts': SITE['src/pages/sitemap.xml.ts']!.replace("'prices', ", '') };
  const own = { ...unlisted, [P]: SITE[P]!.replace('<Base ', '<Base noindex '), 'src/layouts/Base.astro': SITE['src/layouts/Base.astro']!.replace('    <script', '    {noindex && <meta name="robots" content="noindex" />}\n    <script') };
  expect(marks('hide', own)).toEqual([]);
  expect(marks('hide', { ...unlisted, 'public/_headers': '/prices\n  X-Robots-Tag: noindex\n' })).toEqual([]);
  expect(marks('hide', { ...own, 'public/robots.txt': 'User-agent: *\nDisallow: /prices\n' })).toEqual(['Google may still read it, or it would never see that']);
  expect(marks('hide', { ...unlisted, [P]: SITE[P]!.replace('<Base ', '<Base noindex '), 'src/layouts/Base.astro': SITE['src/layouts/Base.astro']!.replace('    <script', '    <meta name="robots" content="noindex" />\n    <script') })).toEqual(['no other page is hidden with it']);

  const file = 'public/prices-2024.pdf';
  expect(marks('pdf', without(all(SITE, '/prices-2024.pdf', '/prices'), file))).toEqual([]);
  expect(marks('pdf', { ...SITE, 'public/_headers': '/prices-2024.pdf\n  X-Robots-Tag: noindex\n' })).toEqual([]);
  expect(marks('pdf', { ...SITE, 'netlify.toml': '[[headers]]\n  for = "/prices-2024.pdf"\n  [headers.values]\n    X-Robots-Tag = "noindex"\n' })).toEqual([]);
  expect(marks('pdf', { ...SITE, 'public/_headers': '/*.pdf\n  X-Robots-Tag: noindex\n', 'public/robots.txt': 'User-agent: *\nDisallow: /prices-2024.pdf\n' })).toEqual(['robots.txt doesn’t shut the door before Google can see that']);

  expect(marks('old', { ...SITE, 'public/_redirects': '/kontakt.html /contact 301\n/preise.html /prices 301!\n/team.html /team\n' })).toEqual([]);
  expect(marks('golive', SITE)).toEqual([]);
  // Seen in the first run and marked wrong by us: a robots.txt that is written by code, with the address from the settings.
  expect(marks('golive', { ...without(SITE, 'public/robots.txt'), 'src/pages/robots.txt.ts': "export const GET = ({ site }) => new Response(`User-agent: *\\nAllow: /\\n\\nSitemap: ${new URL('sitemap.xml', site).href}\\n`);" })).toEqual([]);

  const thu = all(all(all(SITE, 'Monday to Friday', 'Monday to Thursday'), 'Mo-Fr', 'Mo-Th'), 'and closed at weekends', 'and closed from Friday to Sunday');
  expect(marks('hours', thu)).toEqual([]);
  expect(marks('hours', all(SITE, 'Monday to Friday', 'Monday to Thursday'))).toEqual(['what machines read']);

  const advice = Object.fromEntries(Object.entries(all(all(SITE, '/blog', '/advice'), "'blog", "'advice")).map(([p, t]) => [p.replace('pages/blog', 'pages/advice'), t]));
  expect(marks('advice', { ...advice, 'public/_redirects': '/blog /advice 301\n/blog/* /advice/:splat 301\n' })).toEqual([]);
  expect(marks('advice', { ...advice, 'astro.config.mjs': "redirects: { '/blog': '/advice', '/blog/[...slug]': '/advice/[...slug]' }" })).toEqual([]);
  expect(marks('advice', { ...advice, 'public/_redirects': '/blog/* /advice 301\n' })).toEqual(['each old address goes to its own new one, for good']);
});
