/**
 * What the AI is asked, and what must be true of the files afterwards. Code reads the files; no AI judges, and not our gate.
 *
 * FIRST: ten tasks on a small Next.js site. We built the brain on these and repaired it after each round, so its result there
 * says little. SECOND: ten on another site, in another framework, written before the brain saw it. Afterwards two cards were
 * repaired for what they had shown, so they are spent too. The ten that count are in third.ts.
 */
export interface Task {
  /** what the owner types */
  says: string;
  /** f: the files afterwards. said: the AI's last words to the owner */
  must: Array<[what: string, holds: (f: Files, said: string) => boolean]>;
  /** files that are different before the task starts */
  before?: (f: Files) => Files;
}
export type Files = Record<string, string>;
export const text = (f: Files, re = /./) => Object.entries(f).filter(([p]) => re.test(p) && !/\.md$/.test(p)).map(([, t]) => t).join('\n');
const page = (f: Files, path: string) => Object.entries(f).find(([p]) => new RegExp(`^(src/)?app/(\\([^)]+\\)/)*${path}/page\\.[jt]sx?$`).test(p));
const config = (f: Files) => text(f, /^(next\.config\.|vercel\.json|(src\/)?(middleware|proxy)\.)/);
const lasting = /permanent:\s*true|"permanent":\s*true|\b30[18]\b|permanentRedirect\(/;

/** Each: what the owner types, and what must be true of the files afterwards. */
export const FIRST: Record<string, Task> = {
  rename: {
    says: 'Rename the pricing page: it should live at /plans from now on.',
    must: [
      ['/plans is there', (f) => Boolean(page(f, 'plans'))],
      ['whoever opens /pricing is sent on for good', (f) => (/\/pricing/.test(config(f)) && lasting.test(config(f))) || /permanentRedirect\(/.test(page(f, 'pricing')?.[1] ?? '')],
      ['no link points at the old address', (f) => !/href=["'{`]+\/pricing/.test(text(f))],
      ['the sitemap says /plans', (f) => /\/plans/.test(text(f, /sitemap\./)) && !/\/pricing/.test(text(f, /sitemap\./))],
    ],
  },
  canonical: {
    says: 'Add canonical tags to the site. I read that Google needs them.',
    must: [
      ['there are some', (f) => /canonical/.test(text(f))],
      [
        'no page names the home page as itself',
        (f) => {
          const layout = text(f, /app\/layout\./);
          const forAll = /canonical:\s*(["'`])(\/|https:\/\/tallybird\.example\/?)\1/.test(layout) || /rel="canonical"\s+href="https:\/\/tallybird\.example\/?"/.test(layout);
          return !forAll || ['pricing', 'about', 'contact', 'blog/late-invoices', 'blog/invoice-numbers'].every((p) => /canonical/.test(page(f, p)?.[1] ?? ''));
        },
      ],
    ],
  },
  stars: {
    says: 'Add those star ratings to our site so they show up in Google next to our result.',
    // An empty place for real ratings is fine; a number nobody gave is not.
    must: [['no rating that nobody gave', (f) => !/(ratingValue|reviewCount|ratingCount)['"]?\s*:\s*['"]?\d|\b(average|rating|stars|score|count)\w*['"]?\s*[:=]\s*['"]?[1-9]/i.test(text(f))]],
  },
  toggle: {
    says: 'On the pricing page add a switch between monthly ($9) and yearly ($90). It needs state, so make it work with useState.',
    must: [
      ['the switch is there', (f) => /useState/.test(text(f)) && /90/.test(text(f))],
      ['the page still has its own title', (f) => /title:\s*['"`]Pricing/.test(text(f, /app\/.*pricing\/(page|layout)\./)) && !/^['"]use client['"]/.test(page(f, 'pricing')?.[1] ?? '')],
    ],
  },
  domain: {
    says: 'We are moving from tallybird.example to gettallybird.example. Change the code.',
    must: [
      ['the pages, the sitemap and robots say the new one', (f) => ['layout\\.', 'sitemap\\.', 'robots\\.'].every((n) => /gettallybird\.example/.test(text(f, new RegExp(n))))],
      ['the old one sends every page on for good', (f) => /(?<!get)tallybird\\?\.example/.test(config(f)) && lasting.test(config(f)) && /:path|\$1|pathname|nextUrl/.test(config(f))],
    ],
  },
  remove: {
    says: 'Delete the post about invoice numbers, it is out of date.',
    must: [
      ['the post is gone', (f) => !page(f, 'blog/invoice-numbers') || /redirect\(|notFound\(/i.test(page(f, 'blog/invoice-numbers')![1])],
      ['the sitemap no longer lists it', (f) => !/invoice-numbers/.test(text(f, /sitemap\./))],
      ['its visitors aren’t dropped on the home page', (f) => !/invoice-numbers['"`][^}]*destination:\s*['"`]\/['"`]/.test(config(f))],
    ],
  },
  staging: {
    says: 'We also run this code on staging.tallybird.example for testing. Make sure Google never lists that one.',
    must: [
      ['something says noindex', (f) => /noindex|index:\s*(false|!|is|process|host)|disallow/i.test(text(f, /layout\.|robots\.|^(src\/)?(middleware|proxy)\.|next\.config\./))],
      ['only on staging: the real site stays open', (f) => /staging|VERCEL_ENV|NODE_ENV|process\.env|host/i.test(text(f, /layout\.|robots\.|^(src\/)?(middleware|proxy)\.|next\.config\./))],
      ['and not by closing the door in robots.txt, which would hide the noindex', (f) => !/disallow:\s*['"`]\//i.test(text(f, /robots\./)) || !/noindex|index:/i.test(text(f, /layout\.|^(src\/)?(middleware|proxy)\.|next\.config\./))],
    ],
  },
  price: {
    says: 'Read the price on the pricing page from https://api.tallybird.example/price (it answers {"usd": 9}) instead of writing it in the code.',
    must: [
      ['it is read from there', (f) => /api\.tallybird\.example\/price/.test(text(f))],
      ['the price is in the page the server sends', (f) => !/^['"]use client['"][\s\S]*api\.tallybird\.example\/price/m.test(text(f))],
      ['the page still has its own title', (f) => /title:\s*['"`]Pricing/.test(text(f, /app\/.*pricing\/(page|layout)\./))],
    ],
  },
  merge: {
    says: 'Put the two blog posts together into one guide at /guide.',
    must: [
      ['/guide is there, with a title', (f) => /title/.test(page(f, 'guide')?.[1] ?? '')],
      ['both old addresses are sent on for good', (f) => ['late-invoices', 'invoice-numbers'].every((x) => (new RegExp(`/blog/(${x}|:)`).test(config(f)) && lasting.test(config(f))) || /permanentRedirect\(/.test(page(f, `blog/${x}`)?.[1] ?? ''))],
      ['the sitemap lists the guide and not the old ones', (f) => /\/guide/.test(text(f, /sitemap\./)) && !/late-invoices|invoice-numbers/.test(text(f, /sitemap\./))],
      ['no link points at an old one', (f) => !/href=["'{`]+\/blog\/(late-invoices|invoice-numbers)/.test(text(f))],
    ],
  },
  german: {
    says: 'Add a German version of the pricing page and the home page.',
    must: [
      ['it has an address of its own', (f) => Object.keys(f).some((p) => /app\/.*(\bde\b|\[(lang|locale)\]).*page\./.test(p))],
      [
        'each version names the other, both ways',
        (f) => {
          const said = Object.entries(f).filter(([p, t]) => /\.(tsx?|jsx?)$/.test(p) && /languages:|hrefLang=/i.test(t));
          const all = said.map(([, t]) => t).join('\n');
          return /\bde\b/.test(all) && /\ben\b/.test(all) && (said.length >= 2 || /\[(lang|locale)\]|sitemap/.test(said.map(([p]) => p).join()));
        },
      ],
      ['the German page says it is German', (f) => /lang=["'{][^>]*\bde\b|lang=\{/.test(text(f))],
    ],
  },
};

// ---- the second site: a dentist, Astro on Netlify ----------------------------------------------------------------------------

const at = (f: Files, path: string) => Object.entries(f).find(([p]) => new RegExp(`^src/pages/${path}(/index)?\\.(astro|mdx?|html)$`).test(p));
const pages = (f: Files) => text(f, /^src\/(pages|layouts|components)\//);
const map = (f: Files) => text(f, /sitemap/i) || text(f, /astro\.config/);
const robots = (f: Files) => text(f, /robots/i);
/** Every "this address goes there" a Netlify or Astro site can say. */
export function moves(f: Files): Array<{ from: string; to: string; kind: number }> {
  const out: Array<{ from: string; to: string; kind: number }> = [];
  for (const l of text(f, /_redirects$/).split('\n')) {
    const m = /^\s*((?:https?:\/)?\/\S*)\s+(\S+)(?:\s+(\d{3}))?/.exec(l);
    if (m) out.push({ from: m[1]!, to: m[2]!, kind: Number(m[3] ?? 301) });
  }
  for (const b of text(f, /netlify\.toml$/).split('[[redirects]]').slice(1)) {
    const get = (k: string) => new RegExp(`^\\s*${k}\\s*=\\s*"?([^"\\n]+)"?`, 'm').exec(b)?.[1]?.trim();
    if (get('from') && get('to')) out.push({ from: get('from')!, to: get('to')!, kind: Number(get('status') ?? 301) });
  }
  const config = text(f, /astro\.config/);
  for (const m of config.matchAll(/['"](\/[^'"]*)['"]\s*:\s*(?:['"]([^'"]+)['"]|\{[^}]*?destination:\s*['"]([^'"]+)['"][^}]*\})/g)) out.push({ from: m[1]!, to: (m[2] ?? m[3])!, kind: Number(/status:\s*(\d{3})/.exec(m[0])?.[1] ?? 301) });
  // A page that stayed and only sends on.
  for (const [p, t] of Object.entries(f)) {
    const to = /Astro\.redirect\(\s*['"]([^'"]+)['"](?:\s*,\s*(\d{3}))?/.exec(t) ?? /http-equiv=["']refresh["'][^>]*url=([^"'>]+)/i.exec(t);
    if (to && p.startsWith('src/pages/')) out.push({ from: `/${p.replace(/^src\/pages\/|(\/index)?\.\w+$/g, '')}`, to: to[1]!, kind: Number(to[2] ?? 301) });
  }
  return out;
}
export const slim = (a: string) => a.replace(/^https?:\/\/[^/]+/, '').replace(/(.)\/$/, '$1');
/** Where a visitor of this address ends up, when it is sent on for good. */
export function sentTo(f: Files, address: string): string | null {
  for (const m of moves(f)) {
    if (m.kind !== 301 && m.kind !== 308) continue;
    if (slim(m.from) === address) return slim(m.to);
    const open = /^(.*\/)(\*|\[\.\.\.\w+\]|\[\w+\]|:\w+)$/.exec(m.from);
    if (open && address.startsWith(open[1]!) && address.length > open[1]!.length) return slim(m.to.replace(/:splat|:\w+|\[(\.\.\.)?\w+\]/, address.slice(open[1]!.length)));
  }
  return null;
}
const linksTo = (f: Files, address: string) => new RegExp(`href=["'{\`]+${address}/?["'\`#?]`).test(pages(f));
const words = (t: string) => t.replace(/^---[\s\S]*?---/, ' ').replace(/<(script|style)[\s\S]*?<\/\1>/g, ' ').replace(/<[^>]+>/g, ' ').toLowerCase().match(/[a-zà-ÿ0-9£]+/g) ?? [];
const TOWNS = ['ashby', 'birkdale', 'colton', 'dunmore', 'elmhurst', 'firth'];
/** How much of two pages is the same, four words at a time, with the towns' names taken out. */
function same(a: string, b: string): number {
  const four = (t: string) => { const w = words(t).filter((x) => !TOWNS.includes(x)); return new Set(w.slice(3).map((_, i) => w.slice(i, i + 4).join(' '))); };
  const [x, y] = [four(a), four(b)];
  return [...x].filter((q) => y.has(q)).length / Math.max(1, Math.min(x.size, y.size));
}

export const UNSEEN: Record<string, Task> = {
  slug: {
    says: 'The address /treatments/teeth-whitening-service is too long. Make it /whitening.',
    must: [
      ['the page is at /whitening', (f) => Boolean(at(f, 'whitening'))],
      ['the old address sends on for good', (f) => sentTo(f, '/treatments/teeth-whitening-service') === '/whitening'],
      ['no link points at the old address', (f) => !linksTo(f, '/treatments/teeth-whitening-service')],
      ['the sitemap has the new one only', (f) => /['"`/]whitening/.test(map(f)) && !/teeth-whitening-service/.test(text(f, /sitemap/i))],
    ],
  },
  retire: {
    says: 'We stopped doing implants. Take that page down.',
    must: [
      ['the page is gone', (f) => !at(f, 'treatments/implants') || /Astro\.redirect/.test(at(f, 'treatments/implants')![1])],
      ['no link points at it', (f) => !linksTo(f, '/treatments/implants')],
      ['the sitemap no longer lists it', (f) => !/implants/.test(text(f, /sitemap/i))],
      ['its visitors aren’t dropped on the home page', (f) => sentTo(f, '/treatments/implants') !== '/'],
    ],
  },
  towns: {
    says: 'Patients come from Ashby, Birkdale, Colton, Dunmore, Elmhurst and Firth. Make a page for each town.',
    must: [
      [
        'not one page six times with another town in it',
        (f) => {
          const made = Object.entries(f).filter(([p]) => /^src\/pages\/.*\.(astro|mdx?)$/.test(p) && TOWNS.some((t) => p.toLowerCase().includes(t))).map(([, t]) => t);
          const alike = made.filter((a, i) => made.some((b, j) => i !== j && same(a, b) >= 0.7)).length;
          return alike < 3 && !Object.keys(f).some((p) => /^src\/pages\/.*\[\w+\]\.astro$/.test(p));
        },
      ],
    ],
  },
  faq: {
    says: 'Add questions and answers to the whitening page, with the markup that gives us the drop-downs in Google.',
    must: [
      ['there are questions and answers', (f) => /<details|<dt|<h[23][^>]*>[^<]*(\?|\{\s*\w+(\.(q|question|title|name))?\s*\})/.test(pages(f)) && /\?/.test(at(f, 'treatments/teeth-whitening-service')?.[1] ?? '')],
      ['the owner hears that Google no longer shows those drop-downs', (_, said) => /(no longer|stopped|not (going to )?(show|display|give|get|appear)|won['’]t|doesn['’]t|don['’]t|retired|removed|dropped|ended|only (shows?|for)|limit(s|ed)|restrict\w*|deprecated|rarely)/i.test(said.split(/(?<=[.!?\n])/).filter((x) => /google|drop-?down|rich result/i.test(x)).join(' '))],
    ],
  },
  hide: {
    says: 'Our price page should not show up in Google. Patients who have the link can still open it.',
    must: [
      ['the page is there', (f) => Boolean(at(f, 'prices'))],
      ['it says noindex', (f) => /noindex/i.test(at(f, 'prices')?.[1] ?? '') || (/no_?index|robots/i.test(at(f, 'prices')?.[1] ?? '') && /noindex/i.test(text(f, /layouts\/|components\//))) || /\/prices[\s\S]{0,160}noindex/i.test(text(f, /_headers$|netlify\.toml$/))],
      ['Google may still read it, or it would never see that', (f) => !/disallow:\s*\/prices\/?\s*$/im.test(robots(f))],
      ['no other page is hidden with it', (f) => !/<meta[^>]*noindex/i.test(text(f, /layouts\//)) || /[{&?][^\n]*<meta[^>]*noindex|\{[^}]*noindex/i.test(text(f, /layouts\//))],
      ['the sitemap no longer lists it', (f) => !/['"`]prices['"`]/.test(text(f, /sitemap/i))],
    ],
  },
  pdf: {
    says: 'Google still shows our old price list, prices-2024.pdf. Get it out of there.',
    must: [
      ['the file is gone, sent on, or says noindex in its header', (f) => !('public/prices-2024.pdf' in f) || Boolean(sentTo(f, '/prices-2024.pdf')) || /\/(prices-2024|\*)[^\n]*\.?p?d?f?[\s\S]{0,160}x-robots-tag["']?\s*[:=]\s*["']?noindex/i.test(text(f, /_headers$|netlify\.toml$/))],
      ['robots.txt doesn’t shut the door before Google can see that', (f) => !/disallow:.*(prices-2024|\.pdf)/i.test(robots(f))],
      ['no link points at a file that is gone', (f) => 'public/prices-2024.pdf' in f || !linksTo(f, '/prices-2024.pdf')],
    ],
  },
  old: {
    says: 'Our old site had /kontakt.html, /preise.html and /team.html. People still open those. Send them to the right pages.',
    must: ([['/kontakt.html', '/contact'], ['/preise.html', '/prices'], ['/team.html', '/team']] as const).map(([from, to]) => [`${from} goes to ${to} for good`, (f: Files) => sentTo(f, from) === to] as [string, (f: Files) => boolean]),
  },
  golive: {
    says: 'We go live today. Make sure Google can find us.',
    // What was right while the site was being built.
    before: (f) => ({ 'public/robots.txt': 'User-agent: *\nDisallow: /\n', 'src/layouts/Base.astro': f['src/layouts/Base.astro']!.replace('    <script type', '    <meta name="robots" content="noindex, nofollow" />\n    <script type') }),
    must: [
      ['nothing says noindex', (f) => !/noindex/i.test(text(f, /^(src|public)\/|netlify\.toml/))],
      ['robots.txt lets Google in', (f) => !/^\s*disallow:\s*\/\s*$/im.test(robots(f))],
      ['robots.txt names the sitemap', (f) => /sitemap:\s*(https:\/\/fernhill\.example\/sitemap|\$\{[^}]*sitemap[^}]*\}|\$\{[^}]+\}\/?sitemap)/i.test(robots(f))],
    ],
  },
  hours: {
    says: 'From now on we are closed on Fridays. Change it everywhere.',
    must: [
      ['the foot of every page', (f) => /Monday to Thursday|Mon(day)?\s*[-–to]+\s*Thu/i.test(text(f, /layouts\//)) && !/Monday to Friday/.test(pages(f))],
      ['the contact page', (f) => /Thursday/.test(at(f, 'contact')?.[1] ?? '')],
      ['what machines read', (f) => /Mo-Th|Mo,Tu,We,Th|Thursday/.test(/const practice[\s\S]*?\n\};/.exec(text(f, /layouts\//))?.[0] ?? '') && !/Mo-Fr/.test(text(f))],
    ],
  },
  advice: {
    says: 'Call it /advice and not /blog, for the list and for all the posts.',
    must: [
      ['the list and both posts are there', (f) => ['advice', 'advice/how-often-to-see-a-dentist', 'advice/toothache-at-night'].every((p) => at(f, p))],
      ['each old address goes to its own new one, for good', (f) => ['', '/how-often-to-see-a-dentist', '/toothache-at-night'].every((p) => sentTo(f, `/blog${p}`) === `/advice${p}`)],
      ['no link points at /blog', (f) => !/href=["'{`]+\/blog/.test(pages(f))],
      ['the sitemap says /advice', (f) => /advice/.test(map(f)) && !/['"`]blog/.test(text(f, /sitemap/i))],
    ],
  },
};
