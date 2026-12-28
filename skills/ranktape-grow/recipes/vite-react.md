# Vite + React (single-page app)

The biggest issue for search and AI is usually that the HTML is empty until JavaScript runs. Many AI crawlers don't run JavaScript.

- Prefer prerendering the public pages at build time (a prerender plugin, or moving marketing pages to a static generator like Astro while the app stays as it is). The look stays identical.
- Head tags: `index.html` for the defaults. Per-route titles need a head manager or prerendering; without prerendering, only crawlers that run JavaScript see them.
- Sitemap and robots: `public/sitemap.xml` and `public/robots.txt` (static files).
- Structured data: put the Organization and WebSite JSON-LD directly in `index.html`, so it's there without JavaScript.
- Markdown copy for AI (optional): a Dualmark CDN or host adapter (Cloudflare, Netlify, Vercel) works without touching the app.

Ask the owner before changing the build: prerendering is a bigger change than a meta tag.
