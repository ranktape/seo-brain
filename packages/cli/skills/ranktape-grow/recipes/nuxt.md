# Nuxt

- Titles, descriptions, canonical: `useSeoMeta()` / `useHead()` in each page, defaults in `app.vue` or a layout.
- Sitemap and robots: the `@nuxtjs/sitemap` and `@nuxtjs/robots` modules (or `@nuxtjs/seo`, which bundles them). Set the site URL in config.
- Structured data: `useHead({ script: [{ type: 'application/ld+json', innerHTML: JSON.stringify(data) }] })`, or the schema.org module.
- Server rendering is on by default (`ssr: true`). If it was turned off, turn it back on or prerender public routes (`routeRules: { '/': { prerender: true } }`).
- Markdown copy for AI (optional): the Dualmark Nuxt adapter.

New pages: `pages/<route>.vue`, using the existing layout and components.
