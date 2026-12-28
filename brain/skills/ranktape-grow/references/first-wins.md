# The first wins: what brings people soonest

The owner wants people from search and AI soon. Most of what is sold as "SEO" takes months. A few changes work in days, because they act on what search engines already know about the site. Do these first, in this order, and measure each one. Everything here follows Google's own documentation (Search Central) and what RankTape measures on the site; none of it is a trick.

Google's 2026 guide on AI search says it plainly: showing up in AI Overviews and AI Mode is still SEO. A page can be a source in an AI answer only if it is indexed and allowed a snippet. There is no special file, markup or writing style for AI. So the same order works for Google, Bing, ChatGPT search, Perplexity and the rest.

## What you may change on a page that exists

The owner chose how their site looks, and people trust what they know. On a page that already exists, change only:

- words: the title, the meta description, headings, the first lines, answers, image alt text
- structured data (JSON-LD in the head)
- links: internal links between pages, the sitemap, canonical tags, redirects
- headers and files people never see: robots.txt, X-Robots-Tag, sitemaps, IndexNow
- loading details that look the same: image width and height, `fetchpriority`, preloads, deferring scripts

Never change colours, fonts, sizes, spacing, layout, images, animation, components or the order of sections, even when a check suggests a "better" design. If something visible would help (a button, a comparison table, a price shown higher), describe it to the owner in one line and wait for a yes. A new page is built from an existing page's template, so it looks like it was always there ([design-lock.md](design-lock.md)).

## 1. Pages that can't be listed bring nobody (days)

A page Google has not indexed can't be shown, so nothing else on it matters yet. Start with `npx ranktape grow pages --stage unlisted` and `--stage hidden`, and Search Console's Pages report if you can read it.

- `noindex` left over from staging, a robots.txt `Disallow` on real pages, a canonical tag pointing at another page, or a page answering 200 with "not found" text: fix the cause. Ask the owner before you touch a page that may be hidden on purpose.
- Redirect chains and old addresses: one hop, straight to the page that replaced it. Never send old addresses to the home page: Google treats that as a removed page.
- Every real page in the sitemap with its final address, and nothing else in it. Bing, Yandex, Naver and Seznam hear about new pages in minutes through IndexNow; RankTape sends them by itself once its key file is live.
- "Discovered, not indexed" usually means Google doesn't think the page is worth fetching yet: link to it from pages that already get visits (step 4).
- Content that only appears after JavaScript runs is read later and less reliably. The words that matter belong in the HTML the server sends.

## 2. Pages already shown, rarely clicked (1 to 2 weeks)

The fastest traffic is on pages Google already shows. A page with impressions at places 1 to 10 and few clicks needs a better title and description, not a better ranking.

- Find them: `npx ranktape grow searches --zone winning` and the pages marked "shown, no clicks".
- Title: the words people searched, near the start, then what makes this page the one to open. About 50 to 60 characters, because Google cuts by width. Each page its own title. Google often rewrites titles that don't match the page or the search, so match both.
- Description: say what the page gives in one or two plain sentences, with the searched words. It is not a ranking factor; it is the advert under the title.
- Change only these words, then `npx ranktape deploy`. Compare clicks per impression for the same searches two weeks later.

## 3. Pages at places 5 to 20 (days to weeks)

A page near the top for a real search moves with small, exact changes. `npx ranktape grow searches --zone almost` lists them.

- Run `npx ranktape grow brief "<search>" --page /the-page`. It says what the top pages cover that this one doesn't.
- Answer the search in the first lines of the page, in the searcher's words. Add what is missing from the brief, with facts you can show and sources you opened.
- One page per search. If two of the site's pages compete for the same search, make one clearly the answer and link the other to it (or merge them, with a redirect, if the owner agrees).

## 4. Links inside the site (days)

Links from pages that already get visits are the cheapest way to lift a page.

- Link each page that matters from two or three related pages that get visits, with words that say what the page is ("clipboard history for Mac", never "click here").
- No important page should be more than three clicks from the home page, and no page should have no link to it at all. `npx ranktape grow pages` names the unlinked ones.
- Links go in the words of the page, in places that already hold text. Don't add a new menu, footer block or widget for them.

## 5. Say who you are, the same way everywhere (weeks)

Search engines and AI answers need to be sure what the site is before they name it.

- Organization structured data on the home page: name, logo, the site's address and `sameAs` with its real profiles. WebSite structured data with `alternateName` for the ways people really write the name ([named.md](named.md)).
- The same name, the same one-line description and the same category on the home page, the about page and the site's profiles elsewhere.
- Product or SoftwareApplication data only with facts shown on the page: real price, real platform. Ratings only when real reviews are on that page.
- Don't add FAQ or HowTo markup for rich results: Google no longer shows them. Markup already there is harmless; leave it.
- llms.txt doesn't affect Google and no major AI company has said it uses one. Low priority; never a reason to skip anything above.

## 6. Speed people feel (weeks, after the next crawl)

Google uses what real visitors experience (Core Web Vitals: LCP under 2.5 s, INP under 200 ms, CLS under 0.1, for three visits in four). It decides between pages that are otherwise close; it never makes a weak page rank.

- The biggest image or heading on screen: give it `fetchpriority="high"` and don't lazy-load it. Every image gets its width and height so nothing jumps.
- Third-party scripts load after the page (`defer`, or after interaction).
- Fonts already on the site: `font-display: swap`, and preload the one used above the fold.
- All of these look exactly the same on screen. Anything that would look different is for the owner to decide.

## 7. Pages that are missing (weeks to months)

New pages take longest. Build only after steps 1 to 4, and only the top few: searches with no page, "<rival> alternative", "<you> vs <rival>", answers to questions buyers really ask. `npx ranktape grow gaps` and `npx ranktape grow keywords "<idea>" --filter nopage` find them; [pages.md](pages.md) says how to build them.

## Never

Hidden text, keyword lists, doorway pages, made-up reviews or numbers, fake dates, pages made in bulk to catch searches (Google calls this scaled content abuse), buying links, or publishing other people's content on the site for its ranking (site reputation abuse). Each of these can remove a site from Google. The owner's trust is worth more than any of them.

## Measuring it

- Search Console's numbers arrive two to three days late. Compare the same searches, 14 or 28 days before and after the change, not the whole site.
- Clicks from AI Overviews and AI Mode are counted in Search Console's Web numbers; they are not shown on their own.
- After a change goes live, `npx ranktape deploy`: RankTape opens the changed pages again and watches what moves. Say what changed, when it will show, and nothing more: never promise a place or a date.
