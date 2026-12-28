import type { PageFacts, Stack } from './types';

const RULES: Array<{ id: string; name: string; test: RegExp; sign: string }> = [
  { id: 'nextjs', name: 'Next.js', test: /\/_next\/static|__NEXT_DATA__|next-route-announcer/, sign: 'Next.js files in the page' },
  { id: 'nuxt', name: 'Nuxt', test: /\/_nuxt\/|__NUXT__|window\.__NUXT/, sign: 'Nuxt files in the page' },
  { id: 'astro', name: 'Astro', test: /\/_astro\/|astro-island/, sign: 'Astro files in the page' },
  { id: 'sveltekit', name: 'SvelteKit', test: /\/_app\/immutable\/|data-sveltekit/, sign: 'SvelteKit files in the page' },
  { id: 'remix', name: 'Remix / React Router', test: /__remixContext|__reactRouterContext/, sign: 'React Router data in the page' },
  { id: 'wordpress', name: 'WordPress', test: /\/wp-content\/|\/wp-includes\//, sign: 'WordPress folders in the page' },
  { id: 'shopify', name: 'Shopify', test: /cdn\.shopify\.com|Shopify\.theme/, sign: 'Shopify files in the page' },
  { id: 'webflow', name: 'Webflow', test: /data-wf-page|assets\.website-files\.com|cdn\.prod\.website-files\.com/, sign: 'Webflow markers in the page' },
  { id: 'framer', name: 'Framer', test: /framerusercontent\.com|data-framer-/, sign: 'Framer files in the page' },
  { id: 'wix', name: 'Wix', test: /static\.wixstatic\.com|X-Wix/, sign: 'Wix files in the page' },
  { id: 'squarespace', name: 'Squarespace', test: /static1\.squarespace\.com|Static\.SQUARESPACE/, sign: 'Squarespace files in the page' },
  { id: 'gatsby', name: 'Gatsby', test: /id="___gatsby"/, sign: 'Gatsby root in the page' },
];

const GENERATORS: Array<[RegExp, string, string]> = [
  [/wordpress/i, 'wordpress', 'WordPress'],
  [/astro/i, 'astro', 'Astro'],
  [/webflow/i, 'webflow', 'Webflow'],
  [/framer/i, 'framer', 'Framer'],
  [/wix/i, 'wix', 'Wix'],
  [/ghost/i, 'ghost', 'Ghost'],
  [/docusaurus/i, 'static', 'Docusaurus'],
  [/hugo/i, 'static', 'Hugo'],
  [/jekyll/i, 'static', 'Jekyll'],
  [/eleventy/i, 'static', 'Eleventy'],
  [/gatsby/i, 'gatsby', 'Gatsby'],
];

/** What the site is built with, so every fix can name the right file. */
export function detectStack(home: PageFacts | null, headers: Headers, html: string, hinted?: Stack | null): Stack {
  if (hinted) return hinted;
  const gen = home?.generator ?? '';
  for (const [re, id, name] of GENERATORS) {
    if (re.test(gen)) return { id, name, confidence: 'sure', signs: [`The page says it was made with ${gen}`] };
  }
  const powered = headers.get('x-powered-by') ?? '';
  if (/next\.js/i.test(powered)) return { id: 'nextjs', name: 'Next.js', confidence: 'sure', signs: ['The server says Next.js'] };
  for (const r of RULES) {
    if (r.test.test(html)) return { id: r.id, name: r.name, confidence: 'sure', signs: [r.sign] };
  }
  if (/<div id="(root|app)">\s*<\/div>/.test(html) && /<script[^>]+type="module"/.test(html)) {
    return { id: 'vite-react', name: 'A single-page app (Vite or similar)', confidence: 'likely', signs: ['The page is an empty box that fills in with JavaScript'] };
  }
  return { id: 'static', name: 'Plain HTML, or a framework we could not identify', confidence: 'guess', signs: [] };
}
