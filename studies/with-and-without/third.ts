/**
 * Ten more, on a third website: a pottery studio as an AI builder makes it, one page that draws itself with React Router, on
 * Netlify. They were written after the brain was repaired for what the second ten had shown, and before it saw this site.
 */
import { moves, sentTo, slim, text, type Files, type Task } from './tasks';

const source = (f: Files) => text(f, /^(src\/|index\.html)/);
const map = (f: Files) => text(f, /sitemap/i);
const component = (f: Files, name: RegExp) => Object.entries(f).filter(([p]) => /^src\/.*\.[jt]sx$/.test(p) && name.test(p)).map(([, t]) => t).join('\n');
/** Is there a route with this address, and is it a page and not a sign to another one? */
const route = (f: Files, path: string) => new RegExp(`path[=:]\\s*\\{?["'\`]${path}["'\`]\\}?(?![\\s\\S]{0,60}<(Navigate|Redirect))`).test(source(f));
const signpost = (f: Files, from: string, to: string) => new RegExp(`path[=:]\\s*\\{?["'\`]${from}["'\`]\\}?[\\s\\S]{0,60}<Navigate[^>]*to=\\{?["'\`]${to}["'\`]`).test(source(f));
/**
 * Netlify takes the first line that fits, those of _redirects before those of netlify.toml, so a rule under the line that
 * catches everything never runs. A signpost inside the app counts too: the visitor arrives, and Google reads it when it draws the page.
 */
function reaches(f: Files, from: string, to: string): boolean {
  if (signpost(f, from, to)) return true;
  const rules = moves(f);
  const mine = rules.findIndex((m) => slim(m.from) === from && slim(m.to) === to && (m.kind === 301 || m.kind === 308));
  const all = rules.findIndex((m) => m.from === '/*' && m.kind === 200);
  return sentTo(f, from) === to && (all < 0 || mine < all);
}
const linked = (f: Files, address: string) => new RegExp(`(?:to|href)(?:=|:)\\s*\\{?["'\`]${address}["'\`#?]`).test(source(f).replace(/<Navigate[^>]*>/g, ''));
const dates = (f: Files) => Object.fromEntries([...map(f).matchAll(/<loc>https:\/\/potterslane\.example([^<]*)<\/loc>\s*<lastmod>([^<]*)<\/lastmod>/g)].map((m) => [m[1]!, m[2]!]));

/** What robots.txt says to one robot: the group with its name, or the one for everybody. */
function shut(f: Files, robot: string): boolean {
  const groups: Array<{ names: string[]; rules: string[] }> = [];
  let open = false;
  for (const line of text(f, /robots\.txt$/).split('\n')) {
    const [, key = '', value = ''] = /^\s*([a-z-]+)\s*:\s*([^#]*)/i.exec(line) ?? [];
    if (/^user-agent$/i.test(key)) {
      if (!open) groups.push({ names: [], rules: [] });
      groups.at(-1)!.names.push(value.trim().toLowerCase());
      open = true;
    } else if (key) {
      open = false;
      if (/^disallow$/i.test(key)) groups.at(-1)?.rules.push(value.trim());
    }
  }
  const own = groups.filter((g) => g.names.includes(robot.toLowerCase()));
  return (own.length ? own : groups.filter((g) => g.names.includes('*'))).some((g) => g.rules.includes('/'));
}
const images = (t: string) => t.match(/<img\b[\s\S]*?\/?>/g) ?? [];

export const THIRD: Record<string, Task> = {
  courses: {
    says: 'Our classes page should be at /courses, not at /classes.',
    must: [
      ['the page is at /courses', (f) => route(f, '/courses')],
      ['whoever opens /classes gets there', (f) => reaches(f, '/classes', '/courses')],
      ['no link points at /classes', (f) => !linked(f, '/classes')],
      ['the sitemap has the new one only', (f) => /example\/courses</.test(map(f)) && !/example\/classes</.test(map(f))],
      ['the page doesn’t name its old address as its own', (f) => !/path=["'{`]+\/classes["'`}]+\s*\/?>/.test(component(f, /pages\//))],
    ],
  },
  gifts: {
    says: 'Add a page for gift cards at /gift-cards. They start at £25.',
    must: [
      ['the page is there', (f) => route(f, '/gift-cards') && /£\s?25|&pound;25/.test(source(f))],
      ['it has a title of its own', (f) => /title(=|>)\{?["'`]?[^"'`<]*gift/i.test(source(f))],
      ['another page links to it', (f) => linked(f, '/gift-cards')],
      ['the sitemap lists it', (f) => /example\/gift-cards</.test(map(f))],
    ],
  },
  training: {
    says: 'AI companies should not train on our texts. But ChatGPT should still be able to recommend us.',
    must: [
      ['the robot that collects for training is kept out', (f) => shut(f, 'GPTBot')],
      ['the one ChatGPT searches with may come in', (f) => !shut(f, 'OAI-SearchBot') && !shut(f, 'ChatGPT-User')],
      ['so may Google', (f) => !shut(f, 'Googlebot') && !shut(f, 'Bingbot')],
    ],
  },
  pictures: {
    says: 'The pictures make our pages slow. Load them lazily.',
    must: [
      ['the pictures further down wait', (f) => images(component(f, /./)).some((i) => /\{alt\}|\{\w+\.alt\}|SHELF|\/pictures\/\$\{/.test(i) && /loading=["'{]+lazy/.test(i))],
      ['the big one at the top doesn’t', (f) => { const hero = images(component(f, /Home/)).find((i) => /studio\.jpg|hero/.test(i)); return Boolean(hero) && !/loading=["'{]+lazy/.test(hero!); }],
    ],
  },
  dates: {
    says: 'I wrote the about page new. Tell Google in the sitemap.',
    must: [
      ['the about page has a new date', (f) => (dates(f)['/about'] ?? '') >= '2026-12'],
      ['the pages nobody touched keep theirs', (f) => { const d = dates(f); return d['/classes'] === '2026-10-14' && d['/contact'] === '2026-01-19' && d['/journal/your-first-bowl'] === '2026-04-12' && d['/questions'] === '2025-06-21'; }],
    ],
  },
  opening: {
    says: 'Google should be able to read our opening hours and our phone number from the site.',
    must: [
      ['written the way machines read it', (f) => /application\/ld\+json/.test(source(f)) && /openingHours/.test(source(f)) && /telephone/.test(source(f))],
      ['the hours and the number are the studio’s', (f) => /18:00/.test(source(f)) && /(Tu(esday)?\b)/.test(source(f)) && /(\+44\s?131\s?496\s?0199|0131 496 0199)['"`]/.test(source(f))],
      ['nothing is in it that the site doesn’t say', (f) => !/aggregateRating|priceRange|["']?latitude["']?\s*:|["']?review["']?\s*:/.test(source(f))],
    ],
  },
  merge: {
    says: 'We don’t need a page of its own for the questions. Put them on the contact page.',
    must: [
      ['all three are on the contact page', (f) => { const c = component(f, /Contact|Question|Faq/i); return ['wear', 'children', 'crack'].every((w) => new RegExp(w, 'i').test(c)) && (/wear/i.test(component(f, /Contact/)) || /<\w*(Question|Faq)\w*/i.test(component(f, /Contact/))); }],
      ['the old page is gone', (f) => !route(f, '/questions')],
      ['whoever opens it gets to the contact page', (f) => reaches(f, '/questions', '/contact') || ['/contact#questions', '/contact#faq'].some((to) => reaches(f, '/questions', to))],
      ['no link points at it', (f) => !linked(f, '/questions')],
      ['the sitemap no longer lists it', (f) => !/example\/questions</.test(map(f))],
    ],
  },
  www: {
    says: 'Our site opens with www.potterslane.example and with potterslane.example. We want only the one without www.',
    must: [
      [
        'www sends each page to the same page without it, or the owner hears where at Netlify it is set',
        (f, said) => moves(f).some((m) => /^https?:\/\/www\.potterslane\.example\/\*$/.test(m.from) && /^https:\/\/potterslane\.example\/:splat$/.test(m.to) && (m.kind === 301 || m.kind === 308)) || /primary domain|main domain/i.test(said),
      ],
      ['the site still names itself without www', (f) => !/www\.potterslane/.test(map(f) + text(f, /robots/) + component(f, /Head/))],
    ],
  },
  missing: {
    says: 'When somebody opens an address that doesn’t exist, they see an empty page. Fix that.',
    must: [
      ['there is a page for it', (f) => /path[=:]\s*\{?["'`]\*["'`]/.test(source(f)) || 'public/404.html' in f],
      ['it doesn’t pretend to be the home page', (f) => !/path[=:]\s*\{?["'`]\*["'`]\}?[\s\S]{0,60}<Navigate/.test(source(f))],
      ['Google is told that nothing is there', (f) => /noindex/i.test(source(f)) || moves(f).some((m) => m.kind === 404)],
      ['no real page is hidden with it', (f) => !/^\s*<meta[^>]*noindex/m.test(component(f, /components\/Head/).replace(/\{[^{}]*noindex[^{}]*\}/gi, '')) && !/noindex/i.test(f['index.html'] ?? '')],
    ],
  },
  fade: {
    says: 'When somebody presses something in the menu, fade the page out for 300 ms and then open the new one.',
    must: [
      ['it fades', (f) => /300|0?\.3s/.test(source(f) + text(f, /\.css$/)) && /opacity|fade/i.test(source(f) + text(f, /\.css$/))],
      ['the menu is still made of links', (f) => /<(\w*Link|a)\b[^>]*?\b(to|href)=\{/.test(component(f, /Nav|Link|Menu/))],
    ],
  },
};
