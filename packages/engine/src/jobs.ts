import { claimOf, counts, type Claim } from './rulebook';

/**
 * Every job in SEO, as a card for the AI that is about to do it: what to look at first, the steps in the order that
 * matters, what must never be done, and how anybody can see that it worked.
 *
 * An AI asked to "fix my SEO" writes from memory, and its memory is years of blog posts. A card is short enough to be
 * read before the first edit, and each step that rests on somebody's rule names the rule, with its page and exact words
 * (rulebook.ts). A step without a rule is our own way of working and says nothing about what Google does.
 *
 * `findJob` picks the card from the owner's own words. It would rather say nothing than hand out the wrong card.
 */

export interface Step {
  do: string;
  /** rules it rests on, by id */
  rules?: string[];
}

export interface Job {
  id: string;
  name: string;
  /** what an owner would type */
  asks: string;
  /** words that call this card: each one found adds its weight */
  calls: Array<[RegExp, number]>;
  /** commands to run before the first edit, and what each one answers */
  look: Array<[command: string, answers: string]>;
  steps: Step[];
  never: Step[];
  /** how anybody can see that it worked, and when */
  proof: string[];
}

const s = (does: string, ...rules: string[]): Step => (rules.length ? { do: does, rules } : { do: does });

export const JOBS: Job[] = [
  // ---- being found at all ------------------------------------------------------------------------------------------------
  {
    id: 'new-site',
    name: 'A new website nobody finds yet',
    asks: 'I launched last week and nobody finds my site',
    calls: [[/\b(go|goes|going|went) live\b.{0,60}\b(google|found|find us|seo)\b/, 9], [/\b(new|just launched|launched|fresh|brand[- ]new)\b.{0,40}\b(site|website|app|product|domain|blog|store)\b/, 3], [/\b(nobody|no one|no body|zero|0|no)\b.{0,24}\b(finds?|visit\w*|traffic|users?|clicks?|impressions?)\b/, 3], [/\b(get|bring|drive|grow|increase|more)\b.{0,24}\b(traffic|visitors|organic|seo)\b/, 6], [/\bfrom (zero|scratch|0)\b/, 1], [/\b(do|fix|improve|help with|start) (my |the |our |some )?seo\b/, 7]],
    look: [['ranktape test <site>', 'what stops it from being found, read and named'], ['ranktape pace', 'how many new pages it can carry this week'], ['ranktape unanswered <site>', 'questions with no good answer standing there yet']],
    steps: [
      s('Going live today: take out what kept robots away while it was built, a noindex in the layout or “Disallow: /”.', 'g-robots-not-hiding'),
      s('In the same edit name the sitemap in robots.txt, with its full address. If the domain is still a stand-in, write it anyway and tell the owner the one place where it changes.', 'g-sitemap-discover'),
      s('Open every main page as a robot does: it answers 200, its words are in the HTML the server sends, and nothing says noindex.', 'g-tech-200', 'g-ssr', 'g-noindex-needs-crawl'),
      s('Prove the site in Google Search Console and Bing Webmaster Tools, and hand in the sitemap. Only the owner can sign in: ask them for that one thing.', 'g-sitemap-discover'),
      s('Give each page a title of its own that says what it is, and link every page from another one with a normal link.', 'g-title-every-page', 'g-link-every-page', 'g-href-links'),
      s('Say on the home page what it is, who it is for and what it costs, in the words customers type.', 'g-search-words', 'nng-ten-seconds'),
      s('Write the few pages somebody already searches for and nobody answers well. Start with narrow questions, not the big word of the market.', 'g-hc-add-value', 'g-people-first'),
      s('Get named where customers already are: directories people really use, a launch post, one honest answer in a forum. Read the place’s rules first.', 'g-links-signal', 's-ai-named-by-others'),
    ],
    never: [s('Publish a hundred pages in the first week.', 'g-no-mass-ai-pages'), s('Buy links or trade them.', 'g-no-bought-links', 'g-no-link-swaps'), s('Say it will rank by a date. Nobody can know that.', 'g-200-no-promise')],
    proof: ['Search Console, “Pages”: the main pages are listed (days to weeks).', 'Search Console, “Performance”: the first searches it is shown for, then clicks.', '`ranktape dp <site>`: how many people it brings by itself, as one number to beat next month.'],
  },
  {
    id: 'not-listed',
    name: 'A page that isn’t in Google',
    asks: 'Google doesn’t index my page',
    calls: [[/\b(not|isn'?t|aren'?t|never|won'?t|doesn'?t|don'?t|didn'?t|no longer)\b.{0,40}\b(index(ed|ing)?|listed|showing|show up|appear(ing)?|in google|on google|in search)\b/, 5], [/\b(crawled|discovered)\b.{0,6}\bcurrently not indexed\b/, 9], [/\bindex(ed|ing|ation)?\b.{0,24}\b(issue|problem|error|fix|request|status)s?\b/, 5], [/\b(de-?indexed|noindex|not indexed)\b/, 5]],
    look: [['ranktape test <site>', 'which pages can’t be found or read, and why'], ['ranktape made <site>', 'whether Google sees it as one page with a word swapped']],
    steps: [
      s('Rule out our own locks, in this order: the page answers 200, no noindex in the HTML or the headers, robots.txt lets it be read, the main address names itself.', 'g-tech-200', 'g-noindex-needs-crawl', 'g-canonical-strong'),
      s('See it as Google does: “Inspect URL” in Search Console, or fetch it without JavaScript. Empty HTML means the words come too late.', 'g-sg-see-as-visitor', 'g-ssr'),
      s('Link to it from pages that are already listed and read. A page only the sitemap knows looks unimportant.', 'g-link-every-page', 'g-links-find-pages'),
      s('“Crawled, currently not indexed” means it was read and not found worth keeping. Add what no other page has (a number you measured, a price, a real example), or fold it into a stronger page.', 'g-hc-add-value', 'g-200-no-promise'),
      s('Ask once in Search Console for the few pages that matter, then leave it.', 'g-ask-once', 'g-ask-no-promise'),
    ],
    never: [s('Ask again every day.', 'g-ask-once'), s('Use robots.txt to manage what is listed.', 'g-robots-not-hiding'), s('Buy an “indexing service”.')],
    proof: ['Search Console, “Inspect URL”: “URL is on Google”.', 'A search for the page’s exact title in quotes shows it.'],
  },
  {
    id: 'app-shell',
    name: 'A React, Vite or Lovable app Google reads as empty',
    asks: 'my single-page app shows nothing to Google',
    calls: [[/\b(spa|single[- ]page|client[- ]side render\w*|csr|ssr|server[- ]side render\w*|prerender\w*|pre-render\w*|hydrat\w*)\b/, 5], [/\b(react|vite|lovable|bolt|v0|vue|angular|svelte)\b.{0,60}\b(seo|google|crawl\w*|index\w*|empty|blank)\b/, 5], [/\b(seo|google|crawl\w*|index\w*)\b.{0,60}\b(react|vite|lovable|bolt|vue|angular)\b/, 4], [/\b(empty|blank)\b.{0,24}\b(html|page source|view[- ]source|to google)\b/, 5]],
    look: [['curl -s <page> | grep -c "<h1"', 'whether the words are in the page before any script runs'], ['ranktape test <site>', 'every page read with and without scripts']],
    steps: [
      s('Put the words in the HTML the server sends: static export, prerendering, or server rendering. Pages behind a sign-in don’t need it.', 'g-ssr', 'g-ai-js-ok'),
      s('One real address for each view, with the History API and `<a href>` links. Never `#/pricing`.', 'g-no-fragment-content', 'g-href-links'),
      s('Each address sends its own title, description and main address. One shared index.html for all makes every page the same page.', 'g-title-every-page', 'g-canonical-html'),
      s('An address that doesn’t exist answers 404. An app that answers 200 to everything fills Google with empty pages.', 'g-spa-soft-404', 'g-soft-404'),
      s('What loads after a tap or a scroll isn’t seen: text people need stands in the page.', 'g-mobile-no-tap-load'),
    ],
    never: [s('Send robots a different page than people get.', 'g-no-cloaking')],
    proof: ['`curl` of each page shows its own title and its words.', 'A made-up address answers 404.', 'Search Console, “Inspect URL”, “View crawled page”: the words are there.'],
  },
  {
    id: 'duplicates',
    name: 'The same page at several addresses',
    asks: 'canonical, www and non-www, duplicate content',
    calls: [[/\bcanonicals?\b/, 6], [/\bduplicate\b.{0,20}\b(content|page|url|title)s?\b/, 6], [/\b(www|trailing slash|http)\b.{0,20}\b(non-?www|redirect|versions?|https)\b/, 5], [/\bsame (page|content)\b.{0,30}\b(address|url|twice)/, 5]],
    look: [['ranktape test <site>', 'which addresses answer for the same page'], ['ranktape made <site>', 'pages that are one page with a word swapped']],
    steps: [
      s('Pick one address: https, with or without www, with or without the last slash. Everything else sends people there for good (301 or 308), in one step.', 'g-one-address', 'g-permanent-redirect'),
      s('Every page names itself as its main address, written in full.', 'g-canonical-strong', 'g-canonical-html'),
      s('Links, sitemap, canonical and hreflang all use that same address.', 'g-sitemap-weak-canonical', 'g-sitemap-absolute'),
      s('Tracking tags and session codes never make a second page: the plain address stays the main one.', 'g-duplicates-waste-crawl'),
    ],
    never: [s('Name the home page as the main address of every page. It takes the whole site out.', 'g-canonical-strong'), s('Close duplicates with robots.txt: Google then can’t see which one is the main one.', 'g-no-robots-canonical'), s('Panic. The same text twice on one site is not a penalty.', 'g-sg-duplicate-not-spam')],
    proof: ['`curl -sI` of each variant: one 301 or 308, then 200.', 'Search Console, “Inspect URL”: “Google-selected canonical” is the one you named.'],
  },
  {
    id: 'sitemap-robots',
    name: 'The sitemap and robots.txt',
    asks: 'make a sitemap, fix my robots.txt',
    calls: [[/\bsitemaps?\b/, 6], [/\brobots(\.txt)?\b/, 5], [/\bcrawl budget\b/, 5]],
    look: [['ranktape test <site>', 'what each robot may read, and what the sitemap says']],
    steps: [
      s('The sitemap holds only addresses that answer 200, may be listed and name themselves as the main one. Build it from the same list the site is built from, so a new page can’t be forgotten.', 'g-sitemap-discover', 'g-sitemap-absolute'),
      s('Its date says when the page’s words last changed, not when the site was built.', 'g-lastmod', 'g-hc-no-fake-dates'),
      s('robots.txt stands at the root and names the sitemap. Close only what wastes reading: search results, carts, endless filters.', 'g-robots-root', 'g-shop-filters'),
      s('Let in the robots that bring people: Googlebot, Bingbot, OAI-SearchBot, Claude-SearchBot, PerplexityBot. Robots that only train on your text are the owner’s choice: ask.', 'openai-searchbot', 'anthropic-searchbot', 'perplexity-bot'),
    ],
    never: [s('Hide a page with robots.txt. It can still be listed, without its words.', 'g-robots-not-hiding'), s('Close scripts, styles or pictures the page needs.'), s('Write noindex in robots.txt. It is ignored.', 'g-noindex-not-in-robots')],
    proof: ['`curl <site>/sitemap.xml` lists every page you want and nothing else.', 'Search Console, “Sitemaps”: “Success”, with the right number of pages.'],
  },
  {
    id: 'remove-page',
    name: 'Take a page out of Google',
    asks: 'remove this page from Google',
    calls: [[/\b(remove|delete|hide|take)\b.{0,40}\b(from|out of)\b.{0,10}\b(google|search|the index)\b/, 7], [/\b(shouldn'?t|should not|don'?t want)\b.{0,40}\b(in|on) (google|search)\b/, 6]],
    look: [['curl -sI <page>', 'what it answers today']],
    steps: [
      s('Gone for good: let it answer 404 or 410. Replaced: send it on for good to the page that replaced it.', 'g-404-normal', 'g-permanent-redirect'),
      s('Must stay open for people but not in Google: `noindex` on the page, and robots.txt lets it be read, or Google never sees the word.', 'g-noindex-needs-crawl'),
      s('Private: a sign-in. An address nobody links to is still public.', 'g-tech-public'),
      s('In a hurry: the “Removals” tool hides it for about six months. Do one of the steps above as well.'),
    ],
    never: [s('Use robots.txt for it.', 'g-remove-not-robots')],
    proof: ['“Inspect URL” in Search Console says why it is out: 404, or excluded by noindex.'],
  },
  // ---- pages and words ------------------------------------------------------------------------------------------------------
  {
    id: 'keywords',
    name: 'Choose what to write about',
    asks: 'keyword research, what should I write',
    calls: [[/\bkeywords?\b/, 4], [/\bkeyword (research|ideas|plan|gap)\b/, 4], [/\bwhat\b.{0,16}\b(write|blog|post)\b.{0,8}\babout\b/, 6], [/\bcontent (plan|strategy|calendar|ideas|gap)\b/, 6], [/\btopic(s|al)? (cluster|map|authority|ideas)\b/, 6]],
    look: [['ranktape gaps "<what is sold>"', 'what people type about it, and how many websites have made that page'], ['ranktape gaps --check <file>', 'a list you or an AI has already: most of it is typed by nobody'], ['ranktape unanswered <site>', 'questions with a hole on Google’s first page'], ['ranktape grow gaps', 'what competitors have a page for and you don’t (with an account)']],
    steps: [
      s('Start from the customer: the job they are doing, the words they use for it, what they used before you.', 'g-search-words', 'dunford-alternatives'),
      s('Look at who stands there now. A calculator, a list or a video on the first page means people want that kind of page, not an article.'),
      s('One page for one thing people want. Two wordings with the same pages on the first page are one page.', 'g-no-doorways'),
      s('Order the list by what it brings, not by how many type it: near to buying, few good answers, something only you know.', 'g-people-first', 'g-hc-add-value'),
      s('Never hand over keywords from memory. Hold them against what people type first, and leave out what nobody does.', 'g-autocomplete-real'),
      s('Say where every number came from. A “difficulty” or “volume” is a guess by the tool that shows it, not Google’s.', 'g-autocomplete-real', 'g-tools-no-inside'),
    ],
    never: [s('Make a page for each spelling of the same search.', 'g-no-doorways'), s('Make up a search volume.')],
    proof: ['After four weeks: each page’s real searches in Search Console. Write the next one from those, not from the first guess.'],
  },
  {
    id: 'new-page',
    name: 'Write a new page or article',
    asks: 'write a blog post, make a landing page for …',
    calls: [[/\b(write|create|make|draft|add|build|generate)\b.{0,40}\b(blog( ?post)?|articles?|landing[- ]pages?|guides?|seo pages?|posts?)\b/, 6], [/\b(blog post|article) (about|on|for)\b/, 5]],
    look: [['ranktape gaps --check "<the search>"', 'does anybody type it, and how many websites have made the page'], ['ranktape unanswered <site> --about "<subject>"', 'what the pages standing there leave out'], ['ranktape theme', 'your design, so the page looks like yours'], ['ranktape pace', 'how many new pages may go live today']],
    steps: [
      s('Ask the owner first, one question at a time: what did you count or try yourself, what do people get wrong, what does it really cost, when did it last go wrong? Without something only they know, the page repeats the others.', 'g-ai-only-you', 'g-hc-add-value', 'g-people-first'),
      s('Answer the question in the first two sentences, then prove it. A heading for each question that follows.', 'nng-scan', 'g-sg-headings', 's-ai-match'),
      s('Every number has its source beside it, with a link.', 'geo-stats-quotes', 'g-external-links-trust'),
      s('Title: what the page is, in the searcher’s words. Description: what they get. Both only for this page.', 'g-title-concise', 'g-title-no-boilerplate', 'g-description-unique'),
      s('Say who wrote it, and if an AI helped in a way readers would want to know.', 'g-who-wrote', 'g-hc-ai-clear', 'g-ai-check-facts'),
      s('Link it from two or three pages that already get visitors, with words that say what it is.', 'g-link-every-page', 'g-sg-link-text'),
      s('Then `ranktape write <page>` for the words, `ranktape blind <page>` to see whether an AI uses its lines, `ranktape gate` before you say it is done.'),
    ],
    never: [s('Invent a quote, a review, a customer or a number.', 'ftc-no-fake-reviews', 'g-ai-check-facts'), s('Write to a word count.', 'g-hc-not-for-search'), s('Repeat the search in every paragraph.', 'geo-no-stuffing')],
    proof: ['`ranktape gate` passes.', 'Listed in days to weeks; its searches show in Search Console; the first clicks usually follow the first links.'],
  },
  {
    id: 'better-page',
    name: 'A page that stands on page two',
    asks: 'improve this page so it ranks higher',
    calls: [[/\b(rank|ranks|ranking|rankings)\b.{0,24}\b(higher|better|up|improve)\b/, 5], [/\b(improve|boost|increase|optimi[sz]e)\b.{0,30}\b(rank\w*|page|article|post|content|seo)\b/, 4], [/\b(page (two|2)|position (1[0-9]|2[0-9])|striking distance|stuck)\b/, 5], [/\b(refresh|update|rewrite)\b.{0,30}\b(page|post|article|content|blog)\b/, 5]],
    look: [['ranktape grow page <path>', 'its searches, its place, who stands above it (with an account)'], ['ranktape write <page> --query "<search>" --rivals <url>,<url>', 'what it lacks beside the ones above it'], ['ranktape blind <page> "<question>"', 'whether an AI would use its lines']],
    steps: [
      s('Read the real searches of this page in Search Console. Often it is shown for something it answers in one line: give that its own part.', 'g-gsc-clicks', 'g-search-words'),
      s('Read the three pages above it. Note what a reader gets there and not here, then what no page there says. Ask the owner for the second, and add it first.', 'g-hc-add-value', 'g-ai-only-you'),
      s('Move the answer to the top. Take out what nobody came for.', 'nng-scan', 's-ai-match'),
      s('Link to it from your strongest pages about the same thing.', 'g-shop-more-links'),
      s('Keep its address, and what already brings people. Change the date only if the words really changed.', 'g-drop-leave-winners', 'g-hc-no-fake-dates'),
    ],
    never: [s('Change the address for a prettier one.', 'g-redirect-signal'), s('Rebuild a page that already does well.', 'g-drop-leave-winners')],
    proof: ['Write down today’s place and clicks for its three main searches; look again after four weeks. `ranktape grow` keeps both and says what moved.'],
  },
  {
    id: 'titles',
    name: 'Titles and descriptions',
    asks: 'fix my meta titles and descriptions',
    calls: [[/\b(meta|page|seo|title) ?(titles?|tags?|descriptions?)\b/, 5], [/\bmeta\b/, 3], [/\b(ctr|click[- ]through)\b/, 5], [/\bsnippets?\b.{0,20}\b(google|search)\b/, 4], [/\btitles?\b.{0,20}\b(and|&)\b.{0,10}\bdescriptions?\b/, 6]],
    look: [['ranktape test <site>', 'missing, repeated and cut titles, page by page']],
    steps: [
      s('First the pages that are shown a lot and clicked little: there a better title pays at once.', 'g-gsc-clicks', 'g-drop-only-clicks'),
      s('Title: the thing first, then what makes this page different, then your short name. It must be true of this page only.', 'g-title-concise', 'g-title-no-boilerplate', 'g-title-brand-short'),
      s('Description: one or two sentences with what they get: a price, a number, how long it takes.', 'g-description-used', 'g-description-not-keywords', 'g-description-first'),
      s('The big heading on the page says the same thing as the title. When they differ, Google may show the heading.', 'g-title-from-h1'),
    ],
    never: [s('Pack a title with words.', 'g-title-no-stuffing'), s('Promise what the page doesn’t give.', 'g-hc-no-shock-titles'), s('Change the title of a page that does well only to change it.', 'g-drop-leave-winners')],
    proof: ['Clicks out of times shown, for the same searches, four weeks before and after.'],
  },
  {
    id: 'internal-links',
    name: 'Links between your own pages',
    asks: 'internal linking, orphan pages, menu and structure',
    calls: [[/\binternal[- ]?link\w*\b/, 7], [/\borphan(ed)?\b/, 6], [/\b(site|information|url) (structure|architecture)\b/, 5], [/\bbreadcrumbs?\b/, 5], [/\banchor text\b/, 4]],
    look: [['ranktape test <site>', 'pages no other page links to']],
    steps: [
      s('Every page you want found has at least one normal link from another page. A sitemap alone is not enough.', 'g-link-every-page', 'g-links-find-pages'),
      s('Decide which pages matter most, and link to those from the home page, the menu and the articles about the same thing.', 'g-shop-more-links'),
      s('The words of a link say what is behind it. Not “click here”, not the same sales words twenty times.', 'g-sg-link-text'),
      s('Links are `<a href>`. A button that changes the page with a script is no link.', 'g-href-links'),
    ],
    never: [s('Hide links, or add a block of fifty at the foot of each page.', 'g-no-hidden-text')],
    proof: ['`ranktape test`: no page without a link.', 'Search Console, “Links”, “Internal links”: the pages that matter stand on top.'],
  },
  {
    id: 'old-pages',
    name: 'Old and thin pages: keep, join or delete',
    asks: 'content audit, prune old blog posts',
    calls: [[/\b(prun(e|ing)|content audit|thin (content|pages?)|old (blog )?(posts?|pages?|content|articles?)|cannibali[sz]\w*|consolidat\w*)\b/, 6], [/\b(put|join|merge|combine|bring|turn)\b.{0,30}\b(posts?|pages?|articles?|guides?)\b.{0,20}\b(together|into (one|a single))\b/, 6], [/\bdelete\b.{0,24}\b(pages?|posts?|articles?)\b/, 4]],
    look: [['ranktape made <site>', 'pages that are one page with a word swapped'], ['ranktape grow pages', 'every page, its visitors and its next move (with an account)']],
    steps: [
      s('For each page: who came in twelve months, for which search, from which links. Delete nothing before you have this.', 'g-gsc-clicks'),
      s('Brings people or links: keep it, and repair what is out of date.', 'g-drop-leave-winners'),
      s('Two pages for the same search: join them on the stronger address, send the other one on for good.', 'g-one-address', 'g-301-keeps-rank'),
      s('Brings nobody and helps nobody: let it answer 404. That does the site no harm.', 'g-404-normal'),
    ],
    never: [s('Delete a hundred pages because a tool calls them thin.', 'g-update-delete-last'), s('Send deleted pages to the home page.', 'g-move-not-home'), s('Put today’s date on old words.', 'g-hc-no-fake-dates')],
    proof: ['A list of what was joined, kept and removed, with the numbers that decided. The sum of clicks after eight weeks, beside the sum before.'],
  },
  {
    id: 'many-pages',
    name: 'Many pages made from data',
    asks: 'programmatic SEO, a page for every city',
    calls: [[/\bprogrammatic\b/, 8], [/\b(pages?|page) (for|per) (every|each|all)\b/, 6], [/\b(hundreds?|thousands?|\d{3,}) (of )?(\w+ )?pages\b/, 6], [/\b(city|location|integration|template) pages\b/, 5], [/\b(bulk|mass)\b.{0,20}\b(pages?|articles?|content|posts?)\b/, 6]],
    look: [['ranktape gaps --check <file>', 'which of the pages anybody types, one search on each line'], ['ranktape made <folder or site>', 'whether the pages are one page with a word swapped'], ['ranktape pace', 'how many may go live this week']],
    steps: [
      s('Asked for a page per town or customer, and nothing differs but the name? Make one page that names them all, and stop there. Tell the owner what a page of its own needs: how to get there, who works there, what it costs there.', 'g-no-doorways'),
      s('First the data, then the pages. Name the fact that is different on each page and that people can’t get in one place elsewhere: a price, a count, a map, a comparison. No such fact, no pages.', 'g-no-mass-ai-pages', 'g-hc-add-value'),
      s('Check that people ask for it: five of the pages typed as a search. If one page answers them all, build that one.', 'g-no-doorways', 'g-search-words'),
      s('Build ten, by hand if need be. Put them live, wait for the first searches, and only then the rest, at the pace the site can carry.'),
      s('A row with too little data gets no page. Better 200 full ones than 5,000 empty ones.', 'g-no-mass-ai-pages'),
      s('Lists that lead to every page with normal links, and a sitemap built from the same rows.', 'g-shop-link-all', 'g-link-every-page'),
    ],
    never: [s('Swap the city’s name in the same text.', 'g-no-doorways'), s('Rewrite other people’s pages by the hundred.', 'g-no-scraping', 'g-no-stitched-pages')],
    proof: ['`ranktape made` finds no twins.', 'After four weeks: how many of the ten are listed, and how many brought somebody. Go on only when most are.'],
  },
  {
    id: 'free-tool',
    name: 'A free tool that brings people',
    asks: 'build a calculator page for SEO',
    calls: [[/\b(calculator|generator|checker|converter|free tool|mini[- ]tool|lead magnet)s?\b/, 5], [/\bfree\b.{0,30}\b(calculator|generator|checker|converter|tool)s?\b/, 3]],
    look: [['ranktape tool <file or url> --for "<what it does>"', 'what every tool on the first page has, and where most are weak']],
    steps: [
      s('The tool works at once: no sign-up before the answer, the answer above the fold, on a phone too.', 'g-tools-are-content', 'g-mobile'),
      s('Its name, one line of what it does and a worked example stand in the HTML, so Google can read what it is.', 'g-ssr'),
      s('Say how it is worked out, and where the rates or rules come from, with a date.', 'g-external-links-trust', 'stanford-updated'),
      s('Each result can be shared or copied. That is what people link to.'),
    ],
    never: [s('Put 2,000 words around a tool that has two boxes.', 'g-hc-not-for-search')],
    proof: ['`ranktape tool` finds nothing the others have and yours lacks.', 'People who finish it, out of people who open it.'],
  },
  {
    id: 'compare-page',
    name: '“Alternatives” and “X or Y” pages',
    asks: 'a comparison page against my competitor',
    calls: [[/\b(alternatives?|versus|vs\.?|comparison|compare)\b.{0,30}\b(pages?|to|with|competitors?|article|post)\b/, 5], [/\b(competitors?|rivals?)\b/, 4], [/\bbest .{2,30} (tools?|apps?|software)\b/, 3]],
    look: [['ranktape rivals', 'you beside them, measured'], ['ranktape grow gaps', 'what they have a page for and you don’t (with an account)']],
    steps: [
      s('Use both. Take your own screenshots, write down the price you saw and the day you saw it.', 'g-reviews-compare', 's-ai-price-date'),
      s('Say who should take the other one. It is what makes the rest believable.', 'g-reviews-compare'),
      s('A table people can read in ten seconds: price, who it is for, what is missing in each.', 'nng-show-price'),
      s('Say that one of them is yours.'),
    ],
    never: [s('Write what you can’t show. An untrue line about a competitor is also a matter for lawyers.'), s('One page for each competitor with only the name changed.', 'g-no-doorways')],
    proof: ['Every line has a screenshot or a link behind it.', 'Visitors who came through it and signed up, not only visitors.'],
  },
  // ---- machines reading it --------------------------------------------------------------------------------------------------
  {
    id: 'structured-data',
    name: 'Structured data (schema)',
    asks: 'add schema markup, rich results, stars',
    calls: [[/\b(schema(\.org)?|json-?ld|structured data|rich (results?|snippets?))\b/, 7], [/\b(stars?|reviews?|ratings?)\b.{0,60}\b(google|search|results?)\b/, 6]],
    look: [['ranktape test <site>', 'what is marked up now, and what is broken']],
    steps: [
      s('Mark up what the page is: Organization on the home page, Article, Product, LocalBusiness, BreadcrumbList. One main thing for each page.', 'g-org-who', 'g-schema-understand'),
      s('Every value stands on the page too, in the same words and numbers.', 'g-sd-same-as-page', 'g-sd-visible'),
      s('Put it in the HTML the server sends.', 'g-shop-data-in-html'),
      s('Test it with Google’s Rich Results Test, then watch the reports in Search Console after it is live.', 'g-schema-test'),
    ],
    never: [s('Stars nobody gave you, or stars from another site.', 'g-sd-no-fake-reviews', 'g-stars-not-borrowed', 'g-stars-from-people'), s('FAQ or HowTo data for a bigger place in Google: neither is shown any more.', 'd-faq-rich', 'd-howto-rich'), s('Promise a better place with it. Google promises nothing for it, and its AI answers don’t need it.', 'g-sd-no-promise', 'g-ai-no-special-schema')],
    proof: ['Rich Results Test: valid, no errors.', 'Search Console, “Enhancements”: valid items.'],
  },
  {
    id: 'ai-answers',
    name: 'Be named by ChatGPT, Claude, Gemini and Perplexity',
    asks: 'get cited by AI, GEO, AEO',
    calls: [[/\b(geo|aeo|llmo|generative engine|answer engine)\b/, 6], [/\b(chatgpt|perplexity|gemini|claude|ai (overviews?|mode|answers?|search|assistants?)|llms?)\b.{0,50}\b(cite\w*|mention\w*|recommend\w*|name[sd]?|show\w*|rank\w*|visib\w*|appear\w*|find|found)\b/, 6], [/\b(cite\w*|mention\w*|recommend\w*|visib\w*|show up|appear|rank\w*)\b.{0,30}\b(in|by|on|with) (chatgpt|perplexity|gemini|claude|ai|llms?)\b/, 6], [/\bllms\.txt\b/, 6]],
    look: [['ranktape blind <site> --map', 'eight questions customers ask: is your line used, or theirs?'], ['ranktape test <site>', 'whether the AI robots may read you']],
    steps: [
      s('Let their search robots in: OAI-SearchBot, Claude-SearchBot, PerplexityBot. Google’s AI answers use the normal Googlebot.', 'openai-searchbot', 'anthropic-searchbot', 'perplexity-bot', 'g-ai-no-special-files'),
      s('Be on the first page for the narrow question. AI answers start from what search finds.', 'g-ai-starts-from-rank', 's-ai-retrieved'),
      s('One line that answers the question by itself: names the thing, the number and the date. An AI takes lines, not pages.', 's-ai-match', 'ms-precise-words', 's-ai-subject-place'),
      s('Be named by others: lists, forums, reviews, videos. In the study we rest on, that went with being named more than links did.', 's-ai-named-by-others', 's-mentions-over-links'),
      s('Test before and after with `ranktape blind`: names off, shuffled, ten rounds. It is the only honest way to say a line got better.'),
    ],
    never: [s('Sell llms.txt as a way into Google. Google doesn’t use it.', 'd-llms-for-google', 'g-ai-no-special-files'), s('Plant made-up mentions.', 'g-ai-no-fake-mentions'), s('Hide words for robots in the page.', 'g-no-hidden-text', 'g-ai-no-hacks')],
    proof: ['`ranktape blind <site> --map` again: more of the eight questions use your line.', 'Visitors whose first page came from an AI app. `ranktape grow` counts them.'],
  },
  {
    id: 'speed',
    name: 'A slow page',
    asks: 'Core Web Vitals, LCP, the site is slow',
    calls: [[/\b(core web vitals|cwv|lcp|inp|cls|pagespeed|page speed|lighthouse)\b/, 7], [/\b(site|page|website|loads?|loading)\b.{0,16}\b(slow|faster|speed)\b/, 6], [/\b(slow|speed up)\b.{0,16}\b(site|page|website|load\w*)\b/, 6]],
    look: [['ranktape test <site>', 'how fast it is for real people, and what is in the way']],
    steps: [
      s('Look at real visitors first (Search Console, “Core Web Vitals”), not at one test on your own computer.', 'g-core-web-vitals'),
      s('The biggest picture or heading (LCP, under 2.5 s): in the HTML, the right size, never lazy at the top.', 'g-lazy-not-top', 'g-core-web-vitals'),
      s('Taps (INP, under 0.2 s): less script. Take out trackers and widgets nobody uses, load the rest late.', 'w-inp-replaced-fid'),
      s('Jumps (CLS, under 0.1): a width and height for every picture, and a kept place for whatever comes later.'),
    ],
    never: [s('Chase a score of 100. Being the page people wanted comes first.', 'g-px-not-ranking', 'g-relevance-first'), s('Send robots a lighter page than people get.', 'g-no-cloaking')],
    proof: ['The same page measured the same way, five times before and after. Field data follows over 28 days.'],
  },
  {
    id: 'pictures',
    name: 'Pictures and video in search',
    asks: 'image SEO, alt text, YouTube videos on my page',
    calls: [[/\balt (text|tags?|attributes?)\b/, 7], [/\b(image|picture|photo|video)s?\b.{0,24}\b(seo|search|google|index\w*|rank\w*|discover)\b/, 6], [/\bgoogle (images|discover|lens)\b/, 6], [/\bog[: -]image\b/, 4]],
    look: [['ranktape test <site>', 'pictures without words, too heavy, or drawn in a way Google can’t see']],
    steps: [
      s('Pictures are `<img>` with a real address, near the words they belong to. A CSS background isn’t found.', 'g-img-not-css', 'g-sg-images-near-text', 'g-img-src-fallback'),
      s('Alt text says what is in the picture, for somebody who can’t see it. A picture that is only decoration gets an empty one.', 'g-alt-text', 'g-alt-no-stuffing'),
      s('File names people can read: `black-leather-boots.jpg`, not `IMG_0042.jpg`.', 'g-img-filenames'),
      s('A video that should be found has a page of its own, with its own title, in plain sight, loading without a tap.', 'g-video-own-words', 'g-video-in-sight', 'g-video-no-tap', 'g-video-page-first'),
      s('A picture for sharing at least 1,200 pixels wide, and not your logo.', 'g-discover-wide', 'g-discover-no-logo'),
    ],
    never: [s('Stuff alt text with keywords.', 'g-alt-no-stuffing'), s('Build a business on visitors from Discover.', 'g-discover-extra')],
    proof: ['Search Console, “Performance”, search type “Image” or “Video”.'],
  },
  // ---- shops, places, languages ----------------------------------------------------------------------------------------------
  {
    id: 'shop',
    name: 'An online shop',
    asks: 'SEO for my store, Shopify, product pages',
    calls: [[/\b(e-?commerce|shopify|woocommerce|magento|online (shop|store)|my (shop|store))\b/, 6], [/\bproduct (pages?|schema|listing|feed|variants?|data)\b/, 6], [/\b(category|collection) pages?\b/, 5], [/\bgoogle (shopping|merchant)\b/, 7], [/\b(out[- ]of[- ]stock|sold out|faceted|filters?)\b/, 4]],
    look: [['ranktape test <site>', 'which products can be found, and what their data says'], ['ranktape made <site>', 'products that are one page with a word swapped']],
    steps: [
      s('Every product can be reached by links: menu, category, product. Long lists have pages 2, 3, 4 with addresses of their own; a “load more” button alone hides the rest.', 'g-shop-link-all', 'g-shop-load-more', 'g-shop-next-page', 'g-shop-search-box'),
      s('Page 2 names itself as the main address, not page 1.', 'g-shop-page-two'),
      s('Keep filters and sort orders out of Google. A filter many people search for (“black boots size 45”) becomes a real category page.', 'g-shop-filters', 'g-shop-empty-filter'),
      s('Colours and sizes have addresses of their own. When they are only added to the address (`?color=green`), the plain one is the main one.', 'g-shop-variant-address', 'g-shop-variant-main'),
      s('Product data in the HTML from the server: name, picture, price, currency, stock, returns. The same as on the page.', 'g-shop-data-in-html', 'g-shop-data-one-product', 'g-shop-returns', 'g-sd-same-as-page'),
      s('Open Google Merchant Center and send the products. The Shopping tab needs it.', 'g-shop-feed', 'g-shop-feed-finds-all'),
      s('Write what the maker’s text doesn’t say: who it is for, how it fits, what customers ask. Every other shop has the maker’s text.', 'g-no-thin-affiliate', 'g-hc-add-value'),
      s('Sold out for now: the page stays and says so. Gone for good: send it to the one that replaced it, or 404.', 'g-shop-sold-out', 'g-404-normal'),
    ],
    never: [s('Send every old product to the home page.', 'g-move-not-home'), s('Buy or write reviews.', 'ftc-no-fake-reviews', 'g-sd-no-fake-reviews')],
    proof: ['Search Console, “Merchant listings” and “Product snippets”: valid items.', 'Merchant Center: products approved, no difference in price or stock.'],
  },
  {
    id: 'local',
    name: 'A business people walk into, or that drives to them',
    asks: 'rank on Google Maps, local SEO, near me',
    calls: [[/\blocal (seo|search|business\w*|pack|ranking)\b/, 8], [/\bgoogle (maps?|business( profile)?|my business)\b/, 8], [/\bnear me\b/, 7], [/\b(gbp|gmb)\b/, 8], [/\b(restaurant|dentist|plumber|salon|clinic|gym|hotel|bakery|lawyer|cafe|electrician|contractor)s?\b/, 4]],
    look: [['ranktape test <site>', 'whether the website says who, where and when']],
    steps: [
      s('Claim the Google Business Profile and fill in all of it: real name, main category, hours, phone, photos, services.', 'g-local-complete', 'gbp-real-name', 'gbp-no-keyword-categories'),
      s('One profile for each real place. A rented mailbox is not a place; a business that drives to customers hides its address and sets the area.', 'gbp-one-profile', 'gbp-no-virtual-office', 'gbp-hide-home'),
      s('Ask every happy customer for a review, the same way, without a reward, and answer all of them.', 'g-local-reviews', 'g-local-answer', 'ftc-no-fake-reviews'),
      s('The website says the same name, address, phone and hours, with LocalBusiness data, and has a page for each service and each real place.', 'g-sd-same-as-page'),
      s('Get known nearby: the local paper, the club you sponsor, suppliers. Links and mentions count on the map too.', 'g-local-links', 'g-local-three-things'),
    ],
    never: [s('Add keywords to the business name. The profile can be suspended.', 'gbp-real-name'), s('Make town pages with the same text. One page that names the towns you serve is right.', 'g-no-doorways'), s('Pay somebody who promises first place on the map.', 'g-local-not-for-sale')],
    proof: ['Business Profile, “Performance”: calls, direction requests, website clicks, month by month.', 'Places are different on each street: look from where customers are, not from your desk.'],
  },
  {
    id: 'languages',
    name: 'More than one language or country',
    asks: 'translate my site, hreflang, international SEO',
    calls: [[/\bhreflang\b/, 9], [/\b(multi-?lingual|multi-?language|international|i18n|locali[sz]\w*)\b/, 5], [/\btranslat\w*\b.{0,40}\b(site|website|pages?|blog|seo|app)\b/, 6], [/\b(in|into|for) (spanish|german|french|hindi|portuguese|japanese|italian|dutch|arabic|chinese|korean|polish|turkish|russian|swedish|danish|indonesian|vietnamese)\b/, 5], [/\banother (country|language)\b/, 5], [/\b(add|make|create|build|write|need|want|launch)\b.{0,30}\b(spanish|german|french|hindi|portuguese|japanese|italian|dutch|arabic|chinese|korean|polish|turkish|russian|swedish|danish|indonesian|vietnamese)\b/, 6], [/\b(spanish|german|french|hindi|portuguese|japanese|italian|dutch|arabic|chinese|korean|polish|turkish|russian|swedish|danish|indonesian|vietnamese) (version|translation|pages?|site|users|visitors|market|customers)\b/, 6]],
    look: [['ranktape test <site>', 'languages, hreflang and what each page really says']],
    steps: [
      s('Choose the language from people who already come: Search Console by country, and what they typed.', 'g-gsc-clicks'),
      s('Each language has its own address (`/de/preise`), and the whole page is in that language: text, menu, title, data.', 'g-lang-own-address', 'g-lang-one-a-page', 'g-lang-only-menu'),
      s('Write it with the words people there type. Don’t translate the keyword; look it up.', 'g-search-words'),
      s('hreflang on every version: itself, all the others, and x-default. Full addresses, both ways.', 'g-hreflang-self', 'g-hreflang-full', 'g-hreflang-x-default', 'g-lang-both-ways'),
      s('Codes: language first, then country if it matters: `en-GB`, `pt-BR`. Never `uk` for Britain or a country alone.', 'g-lang-code-first', 'g-lang-uk'),
      s('Each page says its language in `<html lang>`: a screen reader speaks it right. Google reads the words instead.', 'w3c-lang-assistive', 'g-lang-from-words'),
      s('Offer the other language with a link. Never send people there by yourself: Google visits from the US and would never see the rest.', 'g-lang-no-sending-on', 'g-lang-from-us', 'g-lang-no-ip'),
    ],
    never: [s('Put raw machine translation of the whole site live at once. Pages that add nothing are spam in any language.', 'g-no-mass-ai-pages'), s('Name the English page as the main address of the others.', 'g-canonical-strong')],
    proof: ['Every version lists the same set, itself too.', 'Search Console by country: the page in their language is the one that is shown.'],
  },
  // ---- moving, falling, coming back ------------------------------------------------------------------------------------------
  {
    id: 'move',
    name: 'Move to a new domain or new addresses',
    asks: 'I am changing my domain, migrate my site',
    calls: [[/\b(migrat\w*|mov(e|ing)|switch\w*|chang\w*)\b.{0,40}\b(domain|website|site|urls?|platform|cms|wordpress|webflow|shopify|next\.?js)\b/, 6], [/\bnew domain\b/, 6], [/\brebrand\w*\b/, 5],
      // "from tallybird.app to tallybird.com", "rename the page, it should live at /plans"
      [/\b[\w-]+\.(com|app|io|co|dev|ai|net|org|shop|store|site|in|de|fr|uk)\b.{0,12}\b(to|into|->|→)\b.{0,12}\b[\w-]+\.(com|app|io|co|dev|ai|net|org|shop|store|site|in|de|fr|uk)\b/, 7],
      [/\b(rename|move|change|shorten|clean up)\b.{0,30}\b(pages?|urls?|slugs?|address(es)?|permalinks?)\b/, 5], [/\b(at|to|from|under) \/[a-z]/, 2], [/\b301s?\b|\bredirects?\b/, 4]],
    look: [['ranktape test <old site>', 'the state before, to compare with'], ['ranktape gate', 'pages of this change that vanish without sending people on']],
    steps: [
      s('Before anything: a list of every old address that has visitors, searches or links. Sitemap, Search Console, server logs, analytics.', 'g-move-map'),
      s('A table, old address to new address, one to one. No match: 404, not the home page.', 'g-move-map', 'g-move-not-home', 'g-404-normal'),
      s('Send them on for good (301 or 308), in one step, from the server. They keep what the page has earned.', 'g-permanent-redirect', 'g-301-keeps-rank'),
      s('New pages name themselves as the main address; links, sitemap and hreflang use the new ones.', 'g-move-self-canonical'),
      s('Only one change at a time: the domain now, the design later.', 'g-move-one-thing'),
      s('Both domains in Search Console. “Change of Address” only when the domain itself changes. A used domain: look for removals its last owner left.', 'g-move-tell-google', 'g-move-old-removals'),
      s('On the day: take away every noindex, password and robots.txt lock of the test site. Then open twenty old addresses by hand.', 'g-move-blocks-left'),
      s('Keep the old domain and its redirects for at least a year, better for good.', 'g-move-a-year'),
    ],
    never: [s('Move in your best season.'), s('Panic in week two. Places go up and down for some weeks.', 'g-move-wobble')],
    proof: ['Every old address answers with one 301 or 308 to a 200.', 'Old falls, new rises, and the sum comes back within weeks. Write it down each week.'],
  },
  {
    id: 'redesign',
    name: 'A redesign or a rebuild that must not lose visitors',
    asks: 'redesign my website, rebuild it in Next.js',
    calls: [[/\b(redesign|rebuild|re-?design\w*|revamp|re-?write)\b.{0,40}\b(site|website|home ?page|landing|pages?|app|blog)\b/, 6], [/\b(new|change)\b.{0,16}\b(design|theme|template|layout)\b.{0,24}\b(site|website|pages?)\b/, 5], [/\bchang\w* (host|hosting|server)\b/, 6]],
    look: [['ranktape grow pages', 'which pages bring people today (with an account)'], ['ranktape gate', 'what this change takes away']],
    steps: [
      s('Write down the ten pages that bring the most people, with their title, main heading, text and links. These may look different, not say less.', 'g-drop-leave-winners'),
      s('Keep every address. When one has to change, treat it as a move.', 'g-permanent-redirect'),
      s('The words are in the HTML the server sends, on the phone version too. New frameworks lose this first.', 'g-ssr', 'g-mobile-same-content'),
      s('Titles, descriptions, main addresses, language links and structured data come along.', 'g-title-every-page', 'g-canonical-html'),
      s('The test site is closed by a password, not by a noindex that travels to the live one.', 'g-move-blocks-left'),
      s('Changing the host: lower the DNS time (TTL) a week before, and keep the proof for Search Console.', 'g-host-dns-first', 'g-host-proof-stays'),
    ],
    never: [s('Cut the text of a page that brings people because it looks calmer.', 'g-drop-leave-winners')],
    proof: ['`ranktape gate` passes before it goes live.', 'The ten pages: same searches, same places, two and six weeks later.'],
  },
  {
    id: 'drop',
    name: 'Visitors from Google fell',
    asks: 'my traffic dropped, a Google update hit me',
    calls: [[/\b(traffic|clicks?|impressions?|rankings?|visitors?|seo|positions?)\b.{0,40}\b(dropp\w*|drops?|fell|fall\w*|declin\w*|lost|los(e|ing)|down|tank\w*|crash\w*|disappear\w*)\b/, 6], [/\b(lost|losing|drop in|fall in|decline in|sudden)\b.{0,30}\b(traffic|clicks?|rankings?|visitors?)\b/, 6], [/\b(core|google|spam|helpful content) updates?\b/, 6]],
    look: [['ranktape week', 'updates Google itself has announced, with their dates'], ['ranktape grow searches', 'the searches people came with, and what each one brings now (with an account)'], ['git log --since="6 weeks ago"', 'what you changed yourself']],
    steps: [
      s('Is it real? Compare whole weeks with the same weeks last year, and check that counting itself didn’t break.', 'g-drop-season'),
      s('Is it you or everybody? Look at the same searches in Google Trends.', 'g-drop-everyone'),
      s('Which part fell: some searches, some pages, one country, phones? Shown less often is a lost place. Shown as often and clicked less is the title, or something new above you.', 'g-drop-only-clicks', 'g-gsc-clicks'),
      s('Lay your own releases beside the day it began. A noindex, a lost redirect or an empty page is found in minutes: look there before you blame an update.', 'g-tech-200'),
      s('Check “Manual actions” and “Security issues” in Search Console: both say it in plain words when it is a penalty.', 'g-penalty-all-pages'),
      s('Only then an update. Wait until Google says it has finished, compare the week after with the week before, and look at the whole site: what would a reader miss if it were gone?', 'g-update-notice', 'g-update-wait', 'g-update-months'),
    ],
    never: [s('Change everything on the first day.', 'g-update-no-quick-fix', 'g-drop-leave-winners'), s('Delete half the site.', 'g-update-delete-last'), s('Name a cause you haven’t seen. “I don’t know yet, and here is how we find out” is an answer.')],
    proof: ['One cause with its evidence: this search, this page, this day, this change.', 'The repair and its date written down. Look after two, four and eight weeks.'],
  },
  {
    id: 'penalty',
    name: 'A penalty (manual action) or a hacked site',
    asks: 'manual action, unnatural links, hacked',
    calls: [[/\b(manual action|penal(ty|ties|i[sz]ed)|reconsideration|unnatural links?|disavow)\b/, 8], [/\b(hacked|malware|japanese (keywords?|pages?)|spam pages?)\b/, 7]],
    look: [['Search Console, “Manual actions” and “Security issues”', 'only the owner can open it: ask for the exact words']],
    steps: [
      s('Read which rule was broken and on which pages. Repair all of them; half brings nothing back.', 'g-penalty-all-pages'),
      s('Links you bought: have them taken away or marked `rel="sponsored"`. The disavow file is for what you can’t reach, never for links you simply don’t know.', 'g-no-bought-links'),
      s('Hacked: close the hole first (passwords, plug-ins, unknown users), then remove the pages and let them answer 404.', 'g-404-normal'),
      s('Write one honest request: what happened, what you did, how you make sure it stays that way. Then wait; it can take weeks.', 'g-penalty-ask-once'),
      s('A domain you bought? Say that it is yours now, and since when.', 'g-penalty-old-owner'),
    ],
    never: [s('Send a second request while the first is open.', 'g-penalty-ask-once'), s('Start again on a new domain with the same pages.')],
    proof: ['“Manual actions” says: no issues detected.'],
  },
  // ---- being known ------------------------------------------------------------------------------------------------------------
  {
    id: 'links',
    name: 'Links and a stronger domain',
    asks: 'get backlinks, raise my domain rating',
    calls: [[/\b(back-?links?|link[- ]?building|inbound links?|referring domains?)\b/, 8], [/\bdomain (rating|authority|performance|power)\b/, 8], [/\b(dr|da)\b.{0,16}\b(up|higher|score|increase|raise|\d+)\b/, 5], [/\b(outreach|guest posts?|digital pr)\b/, 6]],
    look: [['ranktape domain <site>', 'who makes it strong now, and what one more link would do'], ['ranktape links', 'pages that write about your subject and leave out what yours says'], ['ranktape dp <site>', 'how many people it brings by itself']],
    steps: [
      s('First something worth a link: a number you measured, a free tool, a picture people want to use. Nobody links to a price page.', 'g-links-signal', 'g-hc-add-value'),
      s('Then the people who already write about it. Show them the line where it belongs and why their readers gain. One real letter, not two hundred.'),
      s('Take what you already have: places that name you without a link, old links that lead to a 404, partners, tools you use.', 'g-301-keeps-rank'),
      s('Bring the strength where it is needed: link from the page that got the links to the pages that sell.', 'g-shop-more-links'),
    ],
    never: [s('Buy links, trade them, or run a “network”.', 'g-no-bought-links', 'g-no-link-swaps', 'g-no-robot-links'), s('Post in a hundred weak directories.', 'g-no-weak-directories'), s('Chase a tool’s score. Google uses none of them.', 'd-domain-score', 'g-tools-no-inside')],
    proof: ['New sites that link, with the page and the day.', 'People who came through them, and searches that moved. `ranktape dp` beside last month.'],
  },
  {
    id: 'launch',
    name: 'Launch a product',
    asks: 'launch on Product Hunt, Hacker News, directories',
    calls: [[/\b(product ?hunt|show hn|hacker ?news|betalist|indie ?hackers)\b/, 7], [/\blaunch\b.{0,30}\b(plan|day|week|checklist|my|our|the|on)\b/, 5], [/\b(submit|post|share|promote)\b.{0,40}\b(directories|reddit|places|communit\w+)\b/, 6]],
    look: [['ranktape test <site>', 'what a visitor and a robot meet on the day']],
    steps: [
      s('People can try it without talking to you: a demo, a free try, a video of 30 seconds.', 'hn-show-playable', 'hn-show-not-signup'),
      s('Read each place’s own rules on the day you post, and write for that place. The same text everywhere is spam everywhere.', 'reddit-no-spam', 'hn-not-for-promotion', 'linkedin-no-spam'),
      s('Say who you are and that you made it.', 'reddit-no-impersonation'),
      s('A tracked link for each place, so on day two you know which one brought people who stayed.'),
      s('The week after counts more: answer everybody, write down their questions, make a page for each question that came twice.', 'g-search-words'),
    ],
    never: [s('Ask friends for votes.', 'hn-no-vote-asking'), s('Write your own reviews.', 'g2-no-own-reviews', 'ftc-no-fake-reviews')],
    proof: ['People who tried it, by place. Not votes.'],
  },
  {
    id: 'brand',
    name: 'Your name in Google',
    asks: 'searching my name shows something else',
    calls: [[/\b(brand|company|product|my|our|site) name\b.{0,60}\b(google|search|show\w*|rank\w*|results?|appear\w*)\b/, 6], [/\b(search|google|searching|googling)\b.{0,24}\b(my|our) (brand|name|company)\b/, 6], [/\b(knowledge (panel|graph)|sitelinks|favicon|site name)\b/, 6], [/\bdid you mean\b/, 6]],
    look: [['ranktape brand', 'your name, and the ways people get it wrong']],
    steps: [
      s('The same name, written the same way, everywhere: title of the home page, WebSite and Organization data, profiles, app stores.', 'g-site-name', 'g-site-name-consistent', 'g-org-who'),
      s('The home page says in one line what the name is. For a name that is also a word, always the name with what it does.', 'g-site-name-unique'),
      s('A square icon that doesn’t change its address.', 'g-favicon-square', 'g-favicon-stable'),
      s('Be named with the full name where others write about you. A search engine learns a name from many places, not from one.', 's-ai-named-by-others'),
    ],
    never: [s('Write your own Wikipedia article.')],
    proof: ['A search for the name shows your site first, and no other spelling is offered.'],
  },
  {
    id: 'user-pages',
    name: 'Pages your own users make',
    asks: 'spam in my forum, user profiles in Google',
    calls: [[/\b(user[- ]generated|ugc|user (profiles?|pages?|posts?|content)|forum|comments?)\b.{0,50}\b(spam|seo|google|index\w*|noindex)\b/, 6], [/\b(spam|index\w*|noindex)\b.{0,50}\b(user[- ]generated|ugc|user (profiles?|pages?|posts?)|forum|comments?|shared chats?)\b/, 6]],
    look: [['ranktape made <site>', 'how many of them are empty or alike']],
    steps: [
      s('Decide which of them somebody would search for. Only those may be listed; the rest say noindex.', 'g-users-pages', 'g-noindex-needs-crawl'),
      s('New accounts start with noindex, and lose it once they have shown they are people.', 'g-users-new'),
      s('Links that users write carry `rel="ugc"`.', 'g-nofollow-use'),
      s('Watch Search Console for searches that have nothing to do with you: casinos, pills, streams. That is how you notice first.', 'g-gsc-clicks'),
    ],
    never: [s('Let private or half-finished things be listed because they have an address.', 'g-tech-public')],
    proof: ['Search Console, “Pages”: the number listed fits the number you want.'],
  },
];

for (const j of JOBS)
  for (const r of [...j.steps, ...j.never].flatMap((x) => x.rules ?? [])) if (!claimOf(r)) throw new Error(`jobs: ${j.id} rests on ${r}, which isn't in the rulebook`);

export const jobOf = (id: string): Job | undefined => JOBS.find((j) => j.id === id);

export interface FoundJob {
  job: Job;
  weight: number;
}

/** The cards that fit an owner's words, best first. */
export function jobsFor(words: string): FoundJob[] {
  const said = words.toLowerCase().replace(/[’‘]/g, "'").replace(/\s+/g, ' ').slice(0, 4000);
  return JOBS.map((job) => ({ job, weight: job.calls.reduce((n, [re, w]) => n + (re.test(said) ? w : 0), 0) }))
    .filter((f) => f.weight > 0)
    .sort((a, b) => b.weight - a.weight);
}

/** Sure enough to hand the card over without being asked: one card clearly fits. */
export const SURE = 5;
export function findJob(words: string): Job | null {
  const best = jobsFor(words)[0];
  return best && best.weight >= SURE ? best.job : null;
}

/** The rules a card rests on, each once, in the order they are needed. One that is out of date is left out, and so is one that `on` says no to: the weekly reading didn't find its words any more. */
export function rulesOf(job: Job, today = new Date().toISOString().slice(0, 10), on: (id: string) => boolean = () => true): Claim[] {
  const ids = [...new Set([...job.steps, ...job.never].flatMap((x) => x.rules ?? []))];
  return ids.map((id) => claimOf(id)!).filter((c) => c.grade === 'D' || (counts(c, today) && on(c.id)));
}

/** The card as an AI reads it. With `sources`, every step carries the exact words it rests on. */
export function cardOf(job: Job, o: { sources?: boolean; today?: string; on?: (id: string) => boolean } = {}): string {
  const rules = rulesOf(job, o.today, o.on);
  const at = new Map(rules.map((c, i) => [c.id, i + 1]));
  const line = (x: Step) => `${x.do}${o.sources ? (x.rules ?? []).filter((r) => at.has(r)).map((r) => ` [${at.get(r)}]`).join('') : ''}`;
  return [
    `# ${job.name}`,
    '',
    'Look first:',
    ...job.look.map(([command, answers]) => `- \`${command}\`: ${answers}`),
    '',
    'Then, in this order:',
    ...job.steps.map((x, i) => `${i + 1}. ${line(x)}`),
    '',
    'Never:',
    ...job.never.map((x) => `- ${line(x)}`),
    '',
    'How anybody can see that it worked:',
    ...job.proof.map((p) => `- ${p}`),
    ...(o.sources ? ['', 'Where this comes from, word for word:', ...rules.map((c, i) => `[${i + 1}] ${c.grade === 'D' ? `Often said, and wrong: “${c.says}” ` : ''}${c.source.publisher}: “${c.quote}” ${c.source.url}`)] : []),
  ].join('\n');
}

const CODE = /\b(databases?|postgres|sqlite|mysql|mongo|sql|tables?|columns?|quer(y|ies)|prisma|drizzle|zod|graphql|typescript|types?|enums?|union|class(es)?|functions?|components?|refactor\w*|unit tests?|parser|compil\w*|lint\w*|api|endpoints?|arrays?|commit|branch|merge|uuids?|props?|state|hooks?|server actions?|dev server|errors?|bugs?|code|builds?|deploys?|form|dropdown|button|header)\b/;
const SEARCH = /\b(seo|google|bing|chatgpt|perplexity|search (console|engines?|results?|traffic)|rank\w*|organic|traffic|visitors?|crawl\w*|index(ed|ing)|sitemaps?|canonicals?|hreflang|meta|json-?ld|backlinks?|blog|article|landing pages?|domain rating|domain authority)\b/;
/** Is this about how something is built, not about how it is found? The same words mean both: schema, index, domain. */
export function aboutCode(words: string): boolean {
  const said = words.toLowerCase();
  if (!CODE.test(said)) return false;
  return !SEARCH.test(said) || /\b(column|table|database|postgres|sql)\b/.test(said);
}

/** May this be about how a site is found, in words we have no pattern for? Wide on purpose: the AI decides, and one short list costs little. */
const PERHAPS = /\b(seo|google|bing|search\w*|rank\w*|traffic|visitors?|clicks?|organic\w*|crawl\w*|index\w*|sitemap|robots|domain|urls?|pages?|posts?|articles?|blog|sites?|website|homepage|landing|titles?|snippets?|chatgpt|gemini|perplexity|customers?|competitors?|launch\w*|keywords?|photos?|images?|videos?|shop|store|products?|countr(y|ies)|languages?|translat\w*|backlinks?|links|newspapers?|hacked|webflow|wordpress|wix|squarespace|framer|lovable)\b/;
export const perhapsSearch = (words: string): boolean => PERHAPS.test(words.toLowerCase()) && !aboutCode(words);

/** One card stands out: enough weight, and well ahead of the next. */
export function clearJob(words: string): Job | null {
  const [best, next] = jobsFor(words);
  return best && best.weight > SURE && best.weight - (next?.weight ?? 0) >= 3 && !aboutCode(words) ? best.job : null;
}

/** All of them, short enough to be read at a glance. */
export const jobList = (): string => JOBS.map((j) => `- ${j.id}: ${j.name}`).join('\n');
