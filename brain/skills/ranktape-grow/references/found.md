# Found: can Google and Bing list your pages?

Order of work: anything that hides the whole site first (home page errors, `noindex` on public pages, robots.txt blocking everything), then the sitemap, then per-page basics.

- **Sitemap.** One XML file listing every public page by its final address (no redirects, no `noindex` pages, no checkout/account pages). Link it from robots.txt with a `Sitemap:` line. Use the framework's generator where there is one (see `recipes/`).
- **Tell Google.** The owner submits the sitemap in Search Console (or from RankTape Grow, which uses the official Search Console API). Don't use the Indexing API for normal pages: Google limits it to job postings and livestreams.
- **Tell Bing.** IndexNow: a key file at the site root and a ping when pages change. RankTape Grow can do this automatically once the key file is live.
- **Titles.** Unique per page, under about 60 characters, what the page is about first, the name last.
- **Descriptions.** 120 to 155 characters, what the reader gets, in the words they'd search.
- **One main heading (h1) per page.** If it's styled as a div, change only the tag and keep the class.
- **Canonical address** on every page, in the shared layout, pointing to the page's own clean address.
- **Broken links**: point them at the right page or remove them. Redirect moved pages (301).
- **Speed and phones**: only fix what the test measured. Don't start a redesign.

Each of these is "minutes" of work, and Google typically reacts in days (sitemaps, titles) to weeks (new pages). Say so.
