# Shopify

- Sitemap: automatic at `/sitemap.xml`. Submit it in Search Console.
- robots.txt: edit with a `robots.txt.liquid` template only if needed; Shopify's default is sensible.
- Titles and descriptions: each product, collection and page has a "Search engine listing" section in the admin. The home page's are under Online Store → Preferences.
- Structured data: most themes include Product data. Add Organization data in `theme.liquid` only if missing, and never fake ratings.
- Theme changes: duplicate the live theme first and edit the copy. The owner previews it, then publishes.
- New pages: Online Store → Pages, using the theme's page template.
- RankTape tag: Online Store → Themes → Edit code → `layout/theme.liquid`, just before `</head>`.
- Sales: `ranktape pay shopify` gives the webhook address and where to add it (Settings → Notifications → Webhooks: `Order payment` and `Refund create`, JSON format). Then give it the signing secret shown on that page: `ranktape pay shopify --secret <secret>`.
- Matching sales to visits needs no theme code. Once someone has something in their cart, the tag adds a hidden note (`omh_ref`) that Shopify copies onto the order. It doesn't start a cart for anyone. To turn this off, use `data-payment-links="false"` on the tag.
