# SvelteKit

- Head tags: `<svelte:head>` in each `+page.svelte` (title, description, canonical, JSON-LD), defaults in `+layout.svelte`.
- Sitemap: a `src/routes/sitemap.xml/+server.ts` that returns XML with `Content-Type: application/xml`.
- robots.txt: `static/robots.txt` with the `Sitemap:` line.
- Prerender public pages (`export const prerender = true`) or keep server rendering on, so text is in the HTML.
- Markdown copy for AI (optional): the Dualmark SvelteKit adapter.

New pages: `src/routes/<route>/+page.svelte`, copying the structure of a similar route.
