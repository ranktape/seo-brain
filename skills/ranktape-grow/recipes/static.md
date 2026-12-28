# Plain HTML

- Each page's `<head>`: `<title>`, `<meta name="description">`, `<link rel="canonical">`, share tags.
- If there's a build step or includes (11ty, Hugo, Jekyll, server includes), edit the shared head partial once instead of every file.
- Sitemap: `sitemap.xml` at the root listing every public page by its final address. `robots.txt` with a `Sitemap:` line.
- Structured data: Organization and WebSite JSON-LD in the home page's `<head>`.
- New pages: copy the closest existing HTML file and change only the content.
