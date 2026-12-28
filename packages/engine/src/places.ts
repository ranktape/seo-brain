import type { CodeFix, Stack } from './types';

/**
 * Where things live in each kind of site. This is what turns "add a description" into
 * "open app/layout.tsx and put this in it".
 */
export interface Places {
  head: string;
  layout: string;
  robots: string;
  sitemap: string;
  newPage: string;
  redirect: string;
  /** edited in a website builder's settings, not in code */
  noCode: boolean;
}

const CODE_DEFAULT: Places = {
  head: 'the <head> of each page',
  layout: 'the shared layout or template that every page uses',
  robots: 'a file called robots.txt at the root of the site',
  sitemap: 'a file called sitemap.xml at the root of the site',
  newPage: 'a new HTML file in the site folder',
  redirect: 'your host or web server redirect rules',
  noCode: false,
};

const PLACES: Record<string, Places> = {
  nextjs: {
    head: 'the `metadata` export of the page (app/**/page.tsx) or generateMetadata',
    layout: 'app/layout.tsx',
    robots: 'app/robots.ts',
    sitemap: 'app/sitemap.ts',
    newPage: 'a new folder in app/, with a page.tsx inside',
    redirect: 'redirects() in next.config.js',
    noCode: false,
  },
  astro: {
    head: 'the <head> in src/layouts/ (pass title and description as props)',
    layout: 'src/layouts/Layout.astro',
    robots: 'public/robots.txt',
    sitemap: '@astrojs/sitemap (run `npx astro add sitemap`, and set `site` in astro.config.mjs)',
    newPage: 'a new .astro file in src/pages/',
    redirect: '`redirects` in astro.config.mjs',
    noCode: false,
  },
  nuxt: {
    head: 'useSeoMeta() in the page',
    layout: 'app.vue, or layouts/default.vue',
    robots: 'public/robots.txt, or the @nuxtjs/robots module',
    sitemap: 'the @nuxtjs/sitemap module',
    newPage: 'a new .vue file in pages/',
    redirect: 'routeRules in nuxt.config.ts',
    noCode: false,
  },
  sveltekit: {
    head: '<svelte:head> in +page.svelte',
    layout: 'src/routes/+layout.svelte',
    robots: 'static/robots.txt',
    sitemap: 'src/routes/sitemap.xml/+server.ts',
    newPage: 'a new folder in src/routes/, with a +page.svelte inside',
    redirect: 'a redirect() in +page.server.ts, or your host',
    noCode: false,
  },
  remix: {
    head: 'the `meta` export of the route',
    layout: 'app/root.tsx',
    robots: 'public/robots.txt',
    sitemap: 'a resource route named app/routes/sitemap[.]xml.tsx',
    newPage: 'a new file in app/routes/',
    redirect: 'redirect() in a loader, or your host',
    noCode: false,
  },
  'vite-react': {
    head: 'index.html for the home page, and react-helmet-async or React 19 <title> and <meta> tags in each page',
    layout: 'index.html',
    robots: 'public/robots.txt',
    sitemap: 'public/sitemap.xml',
    newPage: 'a new route in your router, plus a prerender step so it has text without JavaScript',
    redirect: 'your host (vercel.json, netlify.toml or _redirects)',
    noCode: false,
  },
  wordpress: {
    head: 'Yoast or Rank Math, in the box under each page',
    layout: 'your SEO plugin\'s settings, or the theme\'s header.php',
    robots: 'Yoast → Tools → File editor, or Rank Math → General Settings → Edit robots.txt',
    sitemap: 'WordPress makes one at /wp-sitemap.xml. Yoast and Rank Math replace it with /sitemap_index.xml',
    newPage: 'Pages → Add New',
    redirect: 'the Redirection plugin',
    noCode: true,
  },
  shopify: {
    head: 'the "Search engine listing" box on each product or page',
    layout: 'Online Store → Themes → Edit code → layout/theme.liquid',
    robots: 'Edit code → templates/robots.txt.liquid',
    sitemap: 'Shopify makes /sitemap.xml for you, so there is nothing to build',
    newPage: 'Online Store → Pages → Add page',
    redirect: 'Online Store → Navigation → URL Redirects',
    noCode: true,
  },
  webflow: {
    head: 'Page settings → SEO settings',
    layout: 'Site settings → Custom code → Head code',
    robots: 'Site settings → SEO → robots.txt',
    sitemap: 'Site settings → SEO → Auto-generate sitemap',
    newPage: 'Pages panel → Create new page',
    redirect: 'Site settings → Publishing → 301 redirects',
    noCode: true,
  },
  framer: {
    head: 'Page settings → SEO',
    layout: 'Site settings → General → Custom code',
    robots: 'Site settings → SEO → robots.txt',
    sitemap: 'Framer makes /sitemap.xml for you when you publish',
    newPage: 'Pages panel → New page',
    redirect: 'Site settings → Redirects',
    noCode: true,
  },
  wix: {
    head: 'Page → SEO basics',
    layout: 'Settings → Custom code',
    robots: 'SEO → robots.txt editor',
    sitemap: 'Wix makes /sitemap.xml for you',
    newPage: 'Pages and menu → Add page',
    redirect: 'SEO → URL redirect manager',
    noCode: true,
  },
  squarespace: {
    head: 'Page settings → SEO',
    layout: 'Settings → Developer tools → Code injection',
    robots: 'Squarespace manages this file itself',
    sitemap: 'Squarespace makes /sitemap.xml for you',
    newPage: 'Pages → + Add page',
    redirect: 'Settings → Developer tools → URL mappings',
    noCode: true,
  },
  ghost: {
    head: 'the post or page settings → Meta data',
    layout: 'Settings → Code injection → Site header',
    robots: 'your theme\'s robots.txt',
    sitemap: 'Ghost makes /sitemap.xml for you',
    newPage: 'Pages → New page',
    redirect: 'Settings → Labs → Redirects',
    noCode: true,
  },
};

export function placesFor(stack: Stack): Places {
  return PLACES[stack.id] ?? CODE_DEFAULT;
}

const scriptTag = (json: string) => `<script type="application/ld+json">\n${json}\n</script>`;

/** Structured data, written the way this stack wants it. */
export function jsonLdCode(stack: Stack, data: Record<string, unknown>): CodeFix {
  const json = JSON.stringify({ '@context': 'https://schema.org', ...data }, null, 2);
  const places = placesFor(stack);
  if (stack.id === 'nextjs' || stack.id === 'remix') {
    return {
      lang: 'tsx',
      file: places.layout,
      text: `// inside <body>\n<script\n  type="application/ld+json"\n  dangerouslySetInnerHTML={{ __html: JSON.stringify(${json}) }}\n/>`,
    };
  }
  return { lang: 'html', file: places.layout, text: scriptTag(json) };
}

export function metaCode(stack: Stack, title: string, description: string): CodeFix {
  const places = placesFor(stack);
  const q = (s: string) => JSON.stringify(s);
  if (stack.id === 'nextjs') return { lang: 'tsx', file: 'app/page.tsx', text: `export const metadata = {\n  title: ${q(title)},\n  description: ${q(description)},\n};` };
  if (stack.id === 'nuxt') return { lang: 'ts', file: 'pages/index.vue', text: `useSeoMeta({\n  title: ${q(title)},\n  description: ${q(description)},\n});` };
  if (stack.id === 'sveltekit') return { lang: 'svelte', file: 'src/routes/+page.svelte', text: `<svelte:head>\n  <title>${title}</title>\n  <meta name="description" content=${q(description)} />\n</svelte:head>` };
  if (stack.id === 'remix') return { lang: 'tsx', file: 'the route file', text: `export const meta = () => [\n  { title: ${q(title)} },\n  { name: 'description', content: ${q(description)} },\n];` };
  return { lang: 'html', file: places.head, text: `<title>${title}</title>\n<meta name="description" content=${q(description)}>` };
}

export function sitemapCode(stack: Stack, origin: string, paths: string[]): CodeFix | undefined {
  const list = paths.slice(0, 12);
  if (stack.id === 'nextjs') {
    return {
      lang: 'ts',
      file: 'app/sitemap.ts',
      text: `import type { MetadataRoute } from 'next';\n\nexport default function sitemap(): MetadataRoute.Sitemap {\n  const pages = ${JSON.stringify(list)};\n  return pages.map((p) => ({ url: '${origin}' + p }));\n}`,
    };
  }
  if (stack.id === 'astro') return { lang: 'bash', file: 'terminal', text: `npx astro add sitemap\n# then, in astro.config.mjs:\n# site: '${origin}'` };
  if (stack.id === 'nuxt') return { lang: 'bash', file: 'terminal', text: `npx nuxi module add @nuxtjs/sitemap` };
  if (stack.id === 'sveltekit') {
    return {
      lang: 'ts',
      file: 'src/routes/sitemap.xml/+server.ts',
      text: `const pages = ${JSON.stringify(list)};\n\nexport function GET() {\n  const urls = pages.map((p) => \`<url><loc>${origin}\${p}</loc></url>\`).join('');\n  const xml = \`<?xml version="1.0" encoding="UTF-8"?><urlset xmlns="http://www.sitemaps.org/schemas/sitemap/0.9">\${urls}</urlset>\`;\n  return new Response(xml, { headers: { 'Content-Type': 'application/xml' } });\n}`,
    };
  }
  if (placesFor(stack).noCode) return undefined;
  const urls = list.map((p) => `  <url><loc>${origin}${p}</loc></url>`).join('\n');
  return { lang: 'xml', file: placesFor(stack).sitemap, text: `<?xml version="1.0" encoding="UTF-8"?>\n<urlset xmlns="http://www.sitemaps.org/schemas/sitemap/0.9">\n${urls}\n</urlset>` };
}
