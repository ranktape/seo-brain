# Remix / React Router (framework mode)

- Titles, descriptions, canonical: the `meta` export of each route (canonical as `{ tagName: 'link', rel: 'canonical', href }`).
- Sitemap: a resource route such as `app/routes/sitemap[.]xml.tsx` whose `loader` returns XML.
- robots.txt: `public/robots.txt`, or a `robots[.]txt` resource route.
- Structured data: render a `<script type="application/ld+json">` in the route component.
- Pages render on the server, so text is in the HTML. Keep it that way for public routes.

New pages: a new route file next to a similar one, reusing its components.
