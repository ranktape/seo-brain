# WordPress

- Titles, descriptions, canonical, sitemap, robots and basic structured data: an SEO plugin they already use (Yoast SEO, Rank Math, SEOPress). Use its settings rather than editing theme files. WordPress core also has a sitemap at `/wp-sitemap.xml` since 5.5.
- Never edit a parent theme directly: use a child theme, or the SEO plugin's fields.
- robots.txt: the SEO plugin's editor, or a physical file at the site root.
- Structured data beyond the plugin: a small custom plugin or the child theme's `functions.php` hooked to `wp_head`, only with facts on the page.
- New pages: create them as drafts in the editor with the theme's existing blocks or patterns, so the design matches. Give the owner the draft link to review; don't publish.
- Caching and security plugins can block crawlers: check them if the test says a crawler was refused.
