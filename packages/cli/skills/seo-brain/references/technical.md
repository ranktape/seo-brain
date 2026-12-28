# Technical SEO: being found and read

Technical SEO makes sure Google and AI tools can reach a page, read it, and know which address is the real one. Nothing else matters for a page that isn't indexed: start every audit here. `ranktape test <site>` checks all of this in its Found and Read sections.

## The checks, in order

1. **Can it be fetched?** The page answers 200, not 3xx chains, 4xx or 5xx. Its robots.txt doesn't block it, and robots.txt itself answers (Google's robots.txt documentation says a server error there can pause crawling of the whole site; not re-checked today).
2. **May it be indexed?** No `noindex` in the page or its `X-Robots-Tag` header, unless that is intended.
3. **Is it the real address?** One canonical URL per page: `rel=canonical` points to itself, and `http`/`https`, `www`/bare and trailing-slash versions redirect to it with a 301. Google says duplicate content "is not a violation of our spam policies", but it wastes crawling and splits signals, so pick one address.
4. **Can Google find it?** Linked from at least one other page (Google: "Every page you care about should have a link from at least one other page on your site"), and listed in the sitemap with an honest `lastmod`.
5. **Can it be read without running everything?** The main text and links are in the HTML, or render without a login, a click or a cookie wall. Links are `<a href>` elements; Google can't follow click handlers.
6. **Is it indexed?** Search Console's page indexing report and URL Inspection say so. "Crawled, currently not indexed" usually means Google didn't find the page worth keeping: improve the page, not the sitemap.

## Moving pages

Every moved page gets a 301 to its new address, one hop, kept for at least a year. Update internal links to the new address so redirects aren't load-bearing. Before a migration, list every URL with clicks in the last 12 months: each needs a home. `ship` (with RankTape) checks a release's moved pages before it goes live.

## Speed

Fast pages keep visitors. Google's page experience guidance uses Core Web Vitals; its published "good" lines are LCP under 2.5 s, INP under 200 ms and CLS under 0.1 (web.dev; not re-checked today). Fix what real visitors feel first: huge images, render-blocking scripts, layout that jumps.

## Structured data

Schema markup (JSON-LD) can earn rich results: stars, prices, dates, breadcrumbs. Google no longer shows the ones for FAQ and How-to pages. Google: structured data "can enable search results that are more engaging to users". It doesn't rank a page, and Google says it "isn't required for generative AI search". Add it where a rich result exists for the page type, keep it true to what the page shows, and test it with the Rich Results Test.

## International

Pages in several languages or countries use `hreflang` pairs that point at each other, and each language version has its own URL. Never redirect people by IP alone: Google's documentation says it crawls mostly from US addresses (not re-checked today).

## Telling engines about changes

Bing, Yandex and others accept IndexNow pings for new and changed URLs. Google doesn't take IndexNow pings; it reads sitemaps and links. Google's Indexing API is only for job postings and livestreams, and using it for other pages breaks its terms (both from Google's documentation; not re-checked today).

## What a small site doesn't need

A full-time technical SEO. Most sites need the six checks above done once and re-run after each release. Big sites (thousands of pages, faceted shops, news) are different: there, crawl budget, faceted URLs and log files are real work.
