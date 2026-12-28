# Astro

- Head tags live in the shared layout (often `src/layouts/Layout.astro`). Pass `title`, `description` and `canonical` as props from each page.
- Sitemap: the `@astrojs/sitemap` integration. It needs `site: 'https://…'` in `astro.config.mjs`.
- robots.txt: `public/robots.txt`, or `src/pages/robots.txt.ts` to build it from config. Add the `Sitemap:` line.
- Structured data: `<script type="application/ld+json" set:html={JSON.stringify(data)} />` in the layout or page.
- Astro renders to HTML by default, so AI crawlers see your text. Keep client islands (`client:*`) for interactive parts only.
- Markdown copy for AI (optional): the Dualmark Astro adapter.

New pages: `src/pages/<route>.astro` or `.md`, using the same layout as a similar page.
