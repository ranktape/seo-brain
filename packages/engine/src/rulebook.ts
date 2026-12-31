/**
 * The graded rulebook (master plan, Part 2.4): every reason a check gives rests on a claim, and every claim on a page
 * someone can open, with the exact words on it.
 *
 *   A  the search engine or AI company says it in writing (for the Shield: the place itself, of its own rules)
 *   B  our own results show it (after launch)
 *   C  many experts say it, or someone else's study measured it, and we have not measured it ourselves
 *   D  official pages, or our results, say it is wrong: the exam's false statements, never advice
 *
 * Each claim expires. Every week the server opens each page again and looks for the quote (apps/server/src/brain);
 * a quote that is gone switches the claim off until someone reads the page again. We keep the claim, its link and a
 * short quote, never a copy of the page.
 *
 * "No source, no sentence": the exam (rulebook.test.ts) fails when a check cites a claim that doesn't exist, rests on
 * a D claim, says a D claim's words, or a new check arrives with no claim at all.
 */

import { SUBJECT_CLAIMS } from './rulebook-subjects';

export type Grade = 'A' | 'B' | 'C' | 'D';

/**
 * Some sites ask programs to use their own door instead of the page people read. We link people to the page and read the
 * door. `also` must stand in its answer beside the quote (a law that is still in force says so there).
 */
export interface Door {
  url: string;
  also?: string;
}

export interface Claim {
  id: string;
  /** one short sentence, in plain words */
  says: string;
  grade: Grade;
  /** which expert it belongs to: the check sections, the Shield for places and links, and the subjects no check of one page can see */
  topic: 'found' | 'read' | 'trusted' | 'named' | 'wanted' | 'chosen' | 'shield' | 'shops' | 'local' | 'languages' | 'moves' | 'pictures';
  source: { url: string; publisher: string; door?: Door };
  /** words on that page, as they are there (spaces and punctuation aside) */
  quote: string;
  /** when a person last read the quote on the page */
  checked: string;
  /** read it again by then, or it stops counting */
  expires: string;
  /** D only: the words that would say it. The exam fails if any check says them. */
  never?: RegExp;
  /**
   * The Shield only: the place whose own written rule this is (a launch place, like 'hackernews'). Without it, a
   * Shield claim is a rule that holds everywhere (Google's spam policies).
   */
  place?: string;
}

const G = 'Google Search Central';
const READ = '2026-12-22';
const SIX_MONTHS = '2027-06-22';

const gs = (path: string) => ({ url: `https://developers.google.com/search/docs/${path}`, publisher: G });

// The Shield's places, read on their own rules pages.
const SHIELD_READ = '2026-12-23';
const SHIELD_SIX_MONTHS = '2027-06-23';
/** Read on 25 Dec 2026: Google's new pages of November and December, and two studies of what AI answers cite. */
const D25 = { checked: '2026-12-25', expires: '2027-06-25' };
/** Read on 26 Dec 2026: what counts as a page's content, many websites instead of one, and what the last updates moved. */
const D26 = { checked: '2026-12-26', expires: '2027-06-26' };
/** The US code asks programs to use its search door, not the page (its own words, read 25 Dec 2026). A rule in force has no end date. */
const ECFR_465: Door = {
  url: 'https://www.ecfr.gov/api/search/v1/results?query=%22write%2C%20create%2C%20or%20sell%20a%20consumer%20review%22&hierarchy%5Btitle%5D=16&hierarchy%5Bpart%5D=465',
  also: '"ends_on":null',
};
/** 468,037 citations in 158,099 answers from ChatGPT, Gemini and Perplexity, June to September 2026. Its data and code are public. */
const CITED = { url: 'https://arxiv.org/abs/2610.15033', publisher: 'What Drives AI Citations? (arXiv, Oct 2026)' };
const CITED_FULL = { ...CITED, url: 'https://arxiv.org/html/2610.15033' };
/** 252,000 trials on six AIs: two pages, one difference, names hidden, order swapped (SIGIR 2026). */
const WHAT_CITED = { url: 'https://arxiv.org/abs/2605.25517', publisher: 'What Gets Cited (SIGIR 2026, arXiv)' };
/** The sources found on 23 Dec 2026 for the checks that were waiting. */
const D31 = { checked: '2026-12-31', expires: '2027-06-30' };
const G_EXTENDED = { url: 'https://developers.google.com/crawling/docs/google-extended', publisher: G };
const D23 = { checked: '2026-12-23', expires: '2027-06-23' };
const MS_AI = { url: 'https://about.ads.microsoft.com/en/blog/post/october-2025/optimizing-your-content-for-inclusion-in-ai-search-answers', publisher: 'Microsoft Advertising (Bing)' };
const GEO = { url: 'https://arxiv.org/html/2311.09735v3', publisher: 'GEO study (KDD 2024, arXiv)' };
const STANFORD = { url: 'https://credibility.stanford.edu/guidelines/index.html', publisher: 'Stanford Web Credibility Research' };
const DUNFORD = { url: 'https://www.aprildunford.com/post/a-quickstart-guide-to-positioning', publisher: 'April Dunford' };
const nng = (path: string) => ({ url: `https://www.nngroup.com/articles/${path}/`, publisher: 'Nielsen Norman Group' });
const CRAWL_BUDGET = { url: 'https://developers.google.com/crawling/docs/crawl-budget', publisher: G };
const hn = (path: string) => ({ url: `https://news.ycombinator.com/${path}`, publisher: 'Hacker News' });
const REDDIT = { url: 'https://redditinc.com/policies/reddit-rules', publisher: 'Reddit' };
const G2 = { url: 'https://legal.g2.com/community-guidelines', publisher: 'G2.com' };
const LINKEDIN = { url: 'https://www.linkedin.com/legal/professional-community-policies', publisher: 'LinkedIn' };
const GBP = { url: 'https://support.google.com/business/answer/3038177', publisher: 'Google Business Profile Help' };
const STATUS = { url: 'https://developers.google.com/crawling/docs/troubleshooting/http-status-codes', publisher: G };
const ROBOTS_MAKE = { url: 'https://developers.google.com/crawling/docs/robots-txt/create-robots-txt', publisher: G };
const AI_GUIDE = { url: 'https://developers.google.com/search/docs/fundamentals/ai-optimization-guide', publisher: G };
const SG = gs('fundamentals/seo-starter-guide');
const HC = gs('fundamentals/creating-helpful-content');
const TECH = gs('essentials/technical');
const MOBILE = gs('crawling-indexing/mobile/mobile-sites-mobile-first-indexing');
const SPAM = gs('essentials/spam-policies');

export const CLAIMS: Claim[] = [
  // ---- Found: can search engines find and list the pages ---------------------------------------------------------
  { id: 'g-robots-not-hiding', says: 'robots.txt controls crawling; it does not keep a page out of Google.', grade: 'A', topic: 'found', source: gs('crawling-indexing/robots/intro'), quote: 'it is not a mechanism for keeping a web page out of Google', checked: READ, expires: SIX_MONTHS },
  { id: 'g-noindex-needs-crawl', says: 'A noindex rule works only on a page robots.txt lets crawlers read.', grade: 'A', topic: 'found', source: gs('crawling-indexing/block-indexing'), quote: 'For the noindex rule to be effective, the page or resource must not be blocked by a robots.txt file', checked: READ, expires: SIX_MONTHS },
  { id: 'g-noindex-not-in-robots', says: 'Google ignores noindex written in robots.txt.', grade: 'A', topic: 'found', source: gs('crawling-indexing/block-indexing'), quote: 'Specifying the noindex rule in the robots.txt file is not supported by Google.', checked: READ, expires: SIX_MONTHS },
  { id: 'g-sitemap-discover', says: 'A sitemap helps search engines find pages, without promising they are listed.', grade: 'A', topic: 'found', source: gs('crawling-indexing/sitemaps/overview'), quote: "A sitemap helps search engines discover URLs on your site, but it doesn't guarantee that all the items in your sitemap will be crawled and indexed.", checked: READ, expires: SIX_MONTHS },
  { id: 'g-one-address', says: 'Pick one address for a page and redirect the others to it.', grade: 'A', topic: 'found', source: gs('crawling-indexing/consolidate-duplicate-urls'), quote: 'Pick one of those URLs as your canonical URL, and use redirects to send traffic from the other URLs to your preferred URL.', checked: READ, expires: SIX_MONTHS },
  { id: 'g-redirect-signal', says: 'A redirect is a strong signal of which address is the main one.', grade: 'A', topic: 'found', source: gs('crawling-indexing/consolidate-duplicate-urls'), quote: 'A strong signal that the target of the redirect should become canonical.', checked: READ, expires: SIX_MONTHS },
  { id: 'g-no-https-to-http', says: 'Broken certificates and https-to-http redirects make Google prefer the http copy.', grade: 'A', topic: 'found', source: gs('crawling-indexing/consolidate-duplicate-urls'), quote: 'Avoid bad TLS/SSL certificates and HTTPS-to-HTTP redirects because they cause Google to prefer HTTP very strongly.', checked: READ, expires: SIX_MONTHS },
  { id: 'g-title-every-page', says: 'Every page should have its own title.', grade: 'A', topic: 'found', source: gs('appearance/title-link'), quote: 'Make sure every page on your site has a title specified in the', checked: READ, expires: SIX_MONTHS },
  { id: 'g-title-concise', says: 'Titles should be descriptive and short.', grade: 'A', topic: 'found', source: gs('appearance/title-link'), quote: 'Also avoid unnecessarily long or verbose text in your', checked: READ, expires: SIX_MONTHS },
  { id: 'g-description-used', says: 'Google may show the meta description as the snippet when it describes the page well.', grade: 'A', topic: 'found', source: gs('appearance/snippet'), quote: 'We may also use descriptive information in the meta description element when it describes the page better than other parts of the content.', checked: READ, expires: SIX_MONTHS },
  { id: 'g-description-unique', says: 'Each page needs its own description; the same one everywhere does not help.', grade: 'A', topic: 'found', source: gs('appearance/snippet'), quote: "Identical or similar descriptions on every page of a site aren't helpful when individual pages appear in search results.", checked: READ, expires: SIX_MONTHS },
  { id: 'g-core-web-vitals', says: 'Google recommends good Core Web Vitals for Search and for people.', grade: 'A', topic: 'found', source: gs('appearance/core-web-vitals'), quote: 'We highly recommend site owners achieve good Core Web Vitals for success with Search and to ensure a great user experience generally.', checked: READ, expires: SIX_MONTHS },
  { id: 'w-inp-replaced-fid', says: 'INP replaced FID as a Core Web Vital.', grade: 'A', topic: 'found', source: { url: 'https://web.dev/blog/inp-cwv-launch', publisher: 'web.dev (Google Chrome)' }, quote: 'Interaction to Next Paint is now a stable Core Web Vital metric, replacing First Input Delay.', checked: READ, expires: SIX_MONTHS },
  { id: 'g-mobile', says: 'A page that works on phones is very strongly recommended.', grade: 'A', topic: 'found', source: gs('crawling-indexing/mobile/mobile-sites-mobile-first-indexing'), quote: "While it's not required to have a mobile version of your pages to have your content included in Google's Search results, it is very strongly recommended.", checked: READ, expires: SIX_MONTHS },
  { id: 'g-hreflang', says: 'hreflang tells Google which pages are the same content in other languages.', grade: 'A', topic: 'found', source: gs('specialty/international/localized-versions'), quote: 'Use hreflang to tell Google about the variations of your content, so that we can understand that these pages are localized variations of the same content.', checked: READ, expires: SIX_MONTHS },
  { id: 'g-lang-from-words', says: "Google reads a page's language from its words, not from the lang attribute.", grade: 'A', topic: 'found', source: gs('specialty/international/managing-multi-regional-sites'), quote: "We don't use any code-level language information such as lang attributes, or the URL.", checked: READ, expires: SIX_MONTHS },
  { id: 'w3c-lang-assistive', says: 'The lang attribute lets screen readers speak the page in the right language.', grade: 'A', topic: 'found', source: { url: 'https://www.w3.org/WAI/WCAG22/Understanding/language-of-page.html', publisher: 'W3C (WCAG 2.2)' }, quote: 'People using assistive technology get information in the correct language.', checked: READ, expires: SIX_MONTHS },
  { id: 'g-soft-404', says: 'A "not found" page that answers 200 is a soft 404.', grade: 'A', topic: 'found', source: gs('crawling-indexing/troubleshoot-crawling-errors'), quote: 'A soft 404 error is when a URL that returns a page telling the user that the page does not exist and also a 200 (success) status code', checked: READ, expires: SIX_MONTHS },
  { id: 'g-404-normal', says: 'A 404 for a page that is gone is normal and does not hurt the site in Google.', grade: 'A', topic: 'found', source: gs('crawling-indexing/troubleshoot-crawling-errors'), quote: "returning a 404 or 410 status code for pages that no longer exist or never existed is expected and won't trigger a manual action or harm your site's overall indexing or ranking", checked: READ, expires: SIX_MONTHS },
  { id: 'g-alt-text', says: 'Alt text is the most important extra detail for an image.', grade: 'A', topic: 'found', source: gs('appearance/google-images'), quote: 'The most important attribute when it comes to providing more metadata for an image is the alt text', checked: READ, expires: SIX_MONTHS },
  { id: 'g-links-find-pages', says: 'Google finds pages mostly through links from pages it already knows.', grade: 'A', topic: 'found', source: gs('fundamentals/seo-starter-guide'), quote: 'Google primarily finds pages through links from other pages it already crawled.', checked: READ, expires: SIX_MONTHS },
  { id: 'g-crawl-slows', says: 'A slow or failing server makes Google crawl less.', grade: 'A', topic: 'found', source: CRAWL_BUDGET, quote: 'the limit goes down and Google crawls less', checked: READ, expires: SIX_MONTHS },
  { id: 'g-ssr', says: 'Pages that arrive already rendered are faster, and not every bot runs JavaScript.', grade: 'A', topic: 'read', source: gs('crawling-indexing/javascript/javascript-seo-basics'), quote: 'server-side or pre-rendering is still a great idea because it makes your website faster for users and crawlers, and not all bots can run JavaScript.', checked: READ, expires: SIX_MONTHS },

  // ---- Read: can AI tools read and quote the site ------------------------------------------------------------------
  { id: 'openai-searchbot', says: 'OAI-SearchBot puts pages in ChatGPT search; blocking GPTBot only opts out of training.', grade: 'A', topic: 'read', source: { url: 'https://developers.openai.com/api/docs/bots', publisher: 'OpenAI' }, quote: 'a webmaster can allow OAI-SearchBot in order to appear in search results while disallowing GPTBot', checked: READ, expires: SIX_MONTHS },
  { id: 'anthropic-searchbot', says: "Blocking Claude-SearchBot can reduce a site's visibility in Claude's search answers.", grade: 'A', topic: 'read', source: { url: 'https://support.claude.com/en/articles/8896518-does-anthropic-crawl-data-from-the-web-and-how-can-site-owners-block-the-crawler', publisher: 'Anthropic' }, quote: "Disabling Claude-SearchBot on your site prevents our system from indexing your content for search optimization, which may reduce your site's visibility", checked: READ, expires: SIX_MONTHS },
  { id: 'perplexity-bot', says: 'Perplexity asks sites to allow PerplexityBot to appear in its results.', grade: 'A', topic: 'read', source: { url: 'https://docs.perplexity.ai/docs/resources/perplexity-crawlers', publisher: 'Perplexity' }, quote: "To ensure your site appears in search results, we recommend allowing PerplexityBot in your site's robots.txt file", checked: READ, expires: SIX_MONTHS },
  { id: 'g-ai-no-special-files', says: "Google's AI answers need no llms.txt or other special AI files.", grade: 'A', topic: 'read', source: AI_GUIDE, quote: "You don't need to create new machine readable files, AI text files, markup, or Markdown to appear in Google Search (including its generative AI capabilities), as Google Search itself doesn't use them.", checked: READ, expires: SIX_MONTHS },
  { id: 'g-ai-no-special-schema', says: "Structured data isn't required for Google's AI answers.", grade: 'A', topic: 'read', source: AI_GUIDE, quote: "Structured data isn't required for generative AI search, and there's no special schema.org markup you need to add.", checked: READ, expires: SIX_MONTHS },
  { id: 'g-org-who', says: 'Organization structured data helps Google tell your company apart from others in its results.', grade: 'A', topic: 'read', source: gs('appearance/structured-data/organization'), quote: "can help Google better understand your organization's administrative details and disambiguate your organization in search results", ...D25 },
  { id: 'g-org-logo', says: 'Organization structured data can decide which logo Google shows.', grade: 'A', topic: 'read', source: gs('appearance/structured-data/organization'), quote: 'such as which logo is shown in Search results and your knowledge panel', checked: READ, expires: SIX_MONTHS },
  { id: 'g-site-name', says: 'WebSite structured data on the home page states the site name you want shown.', grade: 'A', topic: 'named', source: gs('appearance/site-names'), quote: 'To indicate your site name preference, add WebSite structured data to your home page.', checked: READ, expires: SIX_MONTHS },

  // ---- Trusted: would a person trust it ----------------------------------------------------------------------------
  { id: 'g-people-first', says: 'Write for people first, not to move rankings.', grade: 'A', topic: 'trusted', source: gs('fundamentals/creating-helpful-content'), quote: "People-first content means content that's created primarily for people, and not to manipulate search engine rankings.", checked: READ, expires: SIX_MONTHS },
  { id: 'g-who-wrote', says: 'Google asks whether it is clear who wrote a page.', grade: 'A', topic: 'trusted', source: gs('fundamentals/creating-helpful-content'), quote: 'Is it self-evident to your visitors who authored your content?', checked: READ, expires: SIX_MONTHS },

  // ---- The checks that waited for a source (read 23 Dec 2026) --------------------------------------------------------
  // Found
  { id: 'g-5xx-ignored', says: 'Google ignores what a page shows while it answers with a server error (5xx).', grade: 'A', topic: 'found', source: { url: 'https://developers.google.com/crawling/docs/troubleshooting/http-status-codes', publisher: G }, quote: 'Any content Google receives from URLs that return a 5xx status code is ignored.', ...D23 },
  { id: 'g-title-from-h1', says: "Google may write a page's title in results from its main heading (h1).", grade: 'A', topic: 'found', source: gs('appearance/title-link'), quote: 'Heading elements, such as <h1> elements', ...D23 },
  // Read
  { id: 'ms-qa-lift', says: 'Bing says AI assistants can lift a clear question and its answer word for word into their answers.', grade: 'A', topic: 'read', source: MS_AI, quote: 'Assistants can often lift these pairs word for word into AI-generated responses.', ...D23 },
  { id: 'ms-precise-words', says: 'Bing says precise, plain sentences make it easier for AI to understand a page and quote it.', grade: 'A', topic: 'read', source: MS_AI, quote: 'Precise, structured language makes it easier for AI to classify your content as relevant and lift it into answers.', ...D23 },
  { id: 'ms-schema-labels', says: 'Bing says schema can label a page as a product, review, FAQ or event for machines.', grade: 'A', topic: 'read', source: MS_AI, quote: 'Schema can label your content as a product, review, FAQ, or event, turning plain text into structured data that machines can interpret with confidence.', ...D23 },
  { id: 'geo-stats-quotes', says: 'A KDD 2024 study found that adding sources, quotes and numbers made pages show up more in AI answers.', grade: 'C', topic: 'read', source: GEO, quote: 'our top-performing methods, Cite Sources, Quotation Addition, and Statistics Addition, achieved a relative improvement of 30-40%', ...D23 },
  { id: 'geo-no-stuffing', says: 'The same study found that stuffing a page with keywords did not help.', grade: 'C', topic: 'read', source: GEO, quote: "Compared to baselines, simple methods like Keyword Stuffing traditionally used in SEO don't perform well.", ...D23 },
  { id: 'g-schema-understand', says: 'Google uses structured data to understand what a page is about.', grade: 'A', topic: 'read', source: gs('appearance/structured-data/intro-structured-data'), quote: 'Google uses structured data that it finds on the web to understand the content of the page', ...D23 },
  { id: 'g-schema-test', says: 'Google asks you to test structured data, because a broken block can stop working.', grade: 'A', topic: 'read', source: gs('appearance/structured-data/intro-structured-data'), quote: 'Be sure to check your structured data using the Rich Results Test during development', ...D23 },
  { id: 'llms-md-copy', says: 'The llms.txt proposal asks sites to offer a clean plain-text (markdown) copy of their pages for AI tools.', grade: 'C', topic: 'read', source: { url: 'https://llmstxt.org/', publisher: 'llms.txt proposal' }, quote: 'We also propose providing a clean markdown version of each page that agents might need.', ...D23 },
  // Trusted
  { id: 'g-custom-404', says: 'Google: a good custom 404 page helps people find what they came for.', grade: 'A', topic: 'trusted', source: gs('crawling-indexing/troubleshoot-crawling-errors'), quote: "A good custom 404 page helps people find the information they're looking for", ...D23 },
  { id: 'stanford-contact', says: "Stanford's credibility research: clear contact details make a site more believable.", grade: 'C', topic: 'trusted', source: STANFORD, quote: "A simple way to boost your site's credibility is by making your contact information clear", ...D23 },
  { id: 'nng-ten-seconds', says: 'Nielsen Norman Group: say what you offer within 10 seconds, or many people leave.', grade: 'C', topic: 'trusted', source: nng('how-long-do-users-stay-on-web-pages'), quote: 'you must clearly communicate your value proposition within 10 seconds', ...D23 },
  { id: 'stanford-updated', says: "Stanford's credibility research: sites that show recent updates are trusted more.", grade: 'C', topic: 'trusted', source: STANFORD, quote: 'People assign more credibility to sites that show they have been recently updated or reviewed.', ...D23 },
  { id: 'apple-privacy-policy', says: 'Apple requires every app to link to its privacy policy.', grade: 'A', topic: 'trusted', source: { url: 'https://developer.apple.com/app-store/review/guidelines/', publisher: 'Apple App Review Guidelines' }, quote: 'All apps must include a link to their privacy policy in the App Store Connect metadata field and within the app in an easily accessible manner.', ...D23 },
  { id: 'hicks-law', says: "Hick's law: the more choices people have, the longer they take to decide.", grade: 'C', topic: 'trusted', source: { url: 'https://lawsofux.com/hicks-law/', publisher: "Laws of UX (Hick's law)" }, quote: 'The time it takes to make a decision increases with the number and complexity of choices.', ...D23 },
  { id: 'g-about-page', says: 'Google asks whether a page shows who is behind it, such as an author page or an About page.', grade: 'A', topic: 'trusted', source: gs('fundamentals/creating-helpful-content'), quote: "background about the author or the site that publishes it, such as through links to an author page or a site's About page", ...D23 },
  { id: 'stanford-people', says: "Stanford's credibility research: show the real people behind the site.", grade: 'C', topic: 'trusted', source: STANFORD, quote: 'Show that honest and trustworthy people stand behind your site.', ...D23 },
  { id: 'spiegel-five-reviews', says: 'Spiegel Research Center: a product with five reviews was 270% likelier to be bought than one with none.', grade: 'C', topic: 'trusted', source: { url: 'https://spiegel.medill.northwestern.edu/how-online-reviews-influence-sales/', publisher: 'Spiegel Research Center (Northwestern)' }, quote: 'The purchase likelihood for a product with five reviews is 270% greater than the purchase likelihood of a product with no reviews.', ...D23 },
  { id: 'ftc-no-fake-reviews', says: 'US law (16 CFR 465, 2024) bans writing, buying or selling fake reviews and testimonials.', grade: 'A', topic: 'trusted', source: { url: 'https://www.ecfr.gov/current/title-16/chapter-I/subchapter-D/part-465', publisher: 'US Code of Federal Regulations', door: ECFR_465 }, quote: 'part for a business to write, create, or sell a consumer review', ...D25 },
  { id: 'nng-scan', says: 'Nielsen Norman Group: people scan web pages rather than read them word by word.', grade: 'C', topic: 'trusted', source: nng('how-users-read-on-the-web'), quote: 'People rarely read Web pages word by word; instead, they scan the page, picking out individual words and sentences.', ...D23 },
  { id: 'fb-og-guess', says: "Without Open Graph tags, Facebook guesses your link's title, description and picture.", grade: 'A', topic: 'trusted', source: { url: 'https://developers.facebook.com/documentation/sharing/webmasters', publisher: 'Meta for Developers' }, quote: 'uses internal heuristics to make a best guess about the title, description, and preview image for your content', ...D23 },
  // Named
  { id: 'g-title-site-name', says: 'Google suggests putting your site name at the start or end of page titles.', grade: 'A', topic: 'named', source: gs('appearance/title-link'), quote: 'consider including just your site name at the beginning or end of each <title> element', ...D23 },
  { id: 'g-autocomplete-real', says: "Google's search box suggestions come from what people really search.", grade: 'A', topic: 'named', source: { url: 'https://support.google.com/websearch/answer/7368877', publisher: 'Google Search Help' }, quote: 'autocomplete predictions reflect real searches that have been done on Google', ...D23 },
  { id: 'g-spelling-corrected', says: 'Google corrects spelling mistakes in what people search.', grade: 'A', topic: 'named', source: { url: 'https://www.google.com/intl/en_us/search/howsearchworks/how-search-works/ranking-results/', publisher: 'Google (How Search works)' }, quote: 'This involves steps as seemingly simple as recognizing and correcting spelling mistakes', ...D23 },
  { id: 'g-site-name-unique', says: 'Google generally won\'t show the same site name for two different sites that serve the world.', grade: 'A', topic: 'named', source: gs('appearance/site-names'), quote: "our system generally won't use the same site name for two different sites that are global in nature", ...D23 },
  { id: 'wikidata-machines', says: 'Wikidata is a public knowledge graph that people and machines can both read.', grade: 'C', topic: 'named', source: { url: 'https://www.wikidata.org/wiki/Wikidata:Main_Page', publisher: 'Wikidata' }, quote: 'Wikidata is a free and open knowledge graph that can be read and edited by both humans and machines.', ...D23 },
  { id: 'ms-typosquatting', says: "Microsoft: people who mistype a site's address can land on a lookalike someone else registered.", grade: 'C', topic: 'named', source: { url: 'https://support.microsoft.com/en-us/edge/security/what-is-typosquatting', publisher: 'Microsoft Support' }, quote: "If you mistype or misspell the legitimate site you'll get the typosquatter's site instead", ...D23 },
  { id: 'g-site-name-consistent', says: 'Google asks you to write your site name the same way across your home page.', grade: 'A', topic: 'named', source: gs('appearance/site-names'), quote: 'Use your site name consistently across your home page.', ...D23 },
  // Wanted
  { id: 'g-search-words', says: 'Google: use the words people would search with to find your page.', grade: 'A', topic: 'wanted', source: gs('fundamentals/seo-starter-guide'), quote: 'Think about the words that a user might search for to find a piece of your content.', ...D23 },
  { id: 'g-gsc-clicks', says: 'Search Console reports how often people clicked your site from Google.', grade: 'A', topic: 'wanted', source: { url: 'https://support.google.com/webmasters/answer/7576553', publisher: 'Search Console Help' }, quote: 'Clicks : The number of times a user clicked your site from Google Search results.', ...D23 },
  // Chosen
  { id: 'dunford-positioning', says: 'April Dunford: positioning means leading at something a well-defined set of customers cares about.', grade: 'C', topic: 'chosen', source: DUNFORD, quote: 'Positioning defines how your product is a leader at delivering something that a well-defined set of customers cares a lot about.', ...D23 },
  { id: 'dunford-alternatives', says: 'April Dunford: what makes you different only shows next to the alternatives buyers compare you with.', grade: 'C', topic: 'chosen', source: DUNFORD, quote: 'Your differentiated features are only "differentiated" when you compare them to competitive alternatives.', ...D23 },
  { id: 'g-reviews-compare', says: "Google's guide to good reviews asks writers to compare the options and say which suits whom.", grade: 'A', topic: 'chosen', source: gs('specialty/ecommerce/write-high-quality-reviews'), quote: 'Cover comparable things to consider, or explain which might be best for certain uses or circumstances.', ...D23 },
  { id: 'g-reviews-apart', says: "Google's guide to good reviews: explain what sets a product apart from its competitors.", grade: 'A', topic: 'chosen', source: gs('specialty/ecommerce/write-high-quality-reviews'), quote: 'Explain what sets something apart from its competitors.', ...D23 },
  { id: 'nng-show-price', says: 'Nielsen Norman Group saw people leave for competitors when a site hid its prices.', grade: 'C', topic: 'chosen', source: nng('show-price'), quote: "In our studies, we watch participants go to competitors' sites when websites do not show prices.", ...D23 },

  // ---- Google's own guides, read line by line (23 Dec 2026): ready for the experts, not yet behind a check ---------
  // Addresses and links
  { id: 'g-url-hyphens', says: 'Google recommends hyphens, not underscores, between the words of a web address.', grade: 'A', topic: 'found', source: gs('crawling-indexing/url-structure'), quote: 'we recommend using hyphens ( - ) instead of underscores ( _ ) to separate words in your URLs', ...D23 },
  { id: 'g-no-fragment-content', says: 'Google mostly ignores the part of an address after #, so it should not change what the page shows.', grade: 'A', topic: 'found', source: gs('crawling-indexing/url-structure'), quote: "Don't use fragments to change the content of a page, as Google Search generally doesn't support URL fragments.", ...D23 },
  { id: 'g-href-links', says: 'Google cannot reliably follow a link that has no href address.', grade: 'A', topic: 'found', source: gs('crawling-indexing/links-crawlable'), quote: "Google can't reliably extract URLs from <a> elements that don't have an href attribute", ...D23 },
  { id: 'g-link-every-page', says: 'Every page that matters should be linked from at least one other page on the site.', grade: 'A', topic: 'found', source: gs('crawling-indexing/links-crawlable'), quote: 'Every page you care about should have a link from at least one other page on your site.', ...D23 },
  { id: 'g-external-links-trust', says: 'Google says linking out to your sources can help show a page is trustworthy.', grade: 'A', topic: 'trusted', source: gs('crawling-indexing/links-crawlable'), quote: 'using external links can help establish trustworthiness (for example, citing your sources)', ...D23 },
  { id: 'g-nofollow-use', says: "Google: use nofollow only for sources you don't trust, not on every outside link.", grade: 'A', topic: 'found', source: gs('crawling-indexing/links-crawlable'), quote: "Use nofollow only when you don't trust the source, and not for every external link on your site.", ...D23 },
  // Images
  { id: 'g-img-filenames', says: 'Google: give images names that say what they show, not image1.jpg.', grade: 'A', topic: 'found', source: gs('appearance/google-images'), quote: 'Avoid using generic filenames like image1.jpg , pic.gif , 1.jpg when possible.', ...D23 },
  { id: 'g-alt-no-stuffing', says: 'Alt text stuffed with keywords is bad for people and can make Google see the site as spam.', grade: 'A', topic: 'found', source: gs('appearance/google-images'), quote: 'Avoid filling alt attributes with keywords (also known as keyword stuffing ) as it results in a negative user experience and may cause your site to be seen as spam.', ...D23 },
  { id: 'g-img-src-fallback', says: 'Google recommends a plain src on every image, as a fallback.', grade: 'A', topic: 'found', source: gs('appearance/google-images'), quote: 'We recommend that you always specify a fallback URL using the src attribute.', ...D23 },
  // JavaScript, redirects and answers
  { id: 'g-spa-soft-404', says: 'In an app drawn by JavaScript, send a missing page to an address that answers 404, so Google does not list it.', grade: 'A', topic: 'found', source: gs('crawling-indexing/javascript/javascript-seo-basics'), quote: 'Use a JavaScript redirect to a URL for which the server responds with a 404 HTTP status code', ...D23 },
  { id: 'g-canonical-html', says: 'Google: set the canonical address in the HTML; if JavaScript sets it too, it must say the same.', grade: 'A', topic: 'found', source: gs('crawling-indexing/javascript/javascript-seo-basics'), quote: 'The best way to set the canonical URL is to use HTML, but if you have to use JavaScript, make sure that you always set the canonical URL to the same value as the original HTML.', ...D23 },
  { id: 'g-permanent-redirect', says: 'To move a page for good, Google recommends a permanent redirect from the server.', grade: 'A', topic: 'found', source: gs('crawling-indexing/301-redirects'), quote: 'If you need to change the URL of a page as it is shown in search engine results, we recommend that you use a permanent server-side redirect whenever possible.', ...D23 },
  { id: 'g-js-redirect-risk', says: 'Google may never see a JavaScript redirect if the page fails to render.', grade: 'A', topic: 'found', source: gs('crawling-indexing/301-redirects'), quote: 'if you set a JavaScript redirect, Google might never see it if rendering of the content failed', ...D23 },
  { id: 'g-302-weak', says: 'Google treats a temporary (302) redirect as only a weak sign of the new address.', grade: 'A', topic: 'found', source: STATUS, quote: "By default, Google's crawlers follow the redirect, and Google systems use the redirect as a weak signal that the redirect target should be processed.", ...D23 },
  { id: 'g-redirect-hops', says: 'Googlebot generally follows up to 10 redirects in a row.', grade: 'A', topic: 'found', source: STATUS, quote: 'Googlebot generally follows 10 redirect hops when crawling for general web content', ...D23 },
  { id: 'g-200-no-promise', says: 'A page that answers 200 OK is still not promised a place in Google.', grade: 'A', topic: 'found', source: STATUS, quote: "For Google Search, an HTTP 2xx (success) status code doesn't guarantee indexing.", ...D23 },
  { id: 'g-4xx-dropped', says: 'Google does not list pages that answer 4xx (429 aside), and removes listed ones that start to.', grade: 'A', topic: 'found', source: STATUS, quote: "Google doesn't index URLs that return a 4xx status code, and URLs that are already indexed and return a 4xx status code are removed from the index.", ...D23 },
  // Moving a site
  { id: 'g-301-keeps-rank', says: 'Google: 301 and other permanent redirects do not lose PageRank.', grade: 'A', topic: 'found', source: gs('crawling-indexing/site-move-with-url-changes'), quote: "301 and other permanent redirects don't cause a loss in PageRank", ...D23 },
  { id: 'g-move-map', says: 'Before a move, decide where each old address will redirect.', grade: 'A', topic: 'found', source: gs('crawling-indexing/site-move-with-url-changes'), quote: 'Once you have the listing of old URLs, decide where each one should redirect to.', ...D23 },
  { id: 'g-move-self-canonical', says: 'After a move, each new page should name itself as the canonical address.', grade: 'A', topic: 'found', source: gs('crawling-indexing/site-move-with-url-changes'), quote: 'Each new URL should have a self-referencing rel="canonical" <link> tag.', ...D23 },
  { id: 'g-move-test-part', says: 'For a big site, Google suggests moving one part first to see the effect.', grade: 'A', topic: 'found', source: gs('crawling-indexing/site-move-with-url-changes'), quote: "If your site is large and it's technically possible, we recommend initially moving just a piece of the site to test any effects on traffic and search indexing.", ...D23 },
  // Crawling
  { id: 'g-crawl-budget-small', says: "Sites whose pages are crawled the day they're published don't need to worry about crawl budget.", grade: 'A', topic: 'found', source: CRAWL_BUDGET, quote: "or if your pages seem to be crawled the same day that they are published, you don't need to read this guide.", ...D23 },
  { id: 'g-duplicates-waste-crawl', says: "Many duplicate addresses waste Google's crawling time on a site.", grade: 'A', topic: 'found', source: CRAWL_BUDGET, quote: 'this wastes a lot of Google crawling time on your site', ...D23 },
  { id: 'g-noindex-still-crawled', says: 'Google still fetches a noindex page before dropping it, so noindex does not save crawling.', grade: 'A', topic: 'found', source: CRAWL_BUDGET, quote: 'Google will still request, but then drop the page when it sees a noindex meta tag or header in the HTTP response, wasting crawling time.', ...D23 },
  { id: 'g-lastmod', says: 'For pages that change, Google recommends a lastmod date in the sitemap.', grade: 'A', topic: 'found', source: CRAWL_BUDGET, quote: 'If your site includes updated content, we recommend including the <lastmod> tag.', ...D23 },
  // Sitemaps and robots.txt
  { id: 'g-sitemap-any-format', says: 'Google has no favourite sitemap format; pick the one that suits the site.', grade: 'A', topic: 'found', source: gs('crawling-indexing/sitemaps/build-sitemap'), quote: "choose the one that is the most appropriate for your site and setup (Google doesn't have a preference)", ...D23 },
  { id: 'g-sitemap-utf8', says: 'A sitemap file must be saved as UTF-8.', grade: 'A', topic: 'found', source: gs('crawling-indexing/sitemaps/build-sitemap'), quote: 'The sitemap file must be UTF-8 encoded.', ...D23 },
  { id: 'g-sitemap-root', says: 'Google recommends putting the sitemap at the root of the site, where it covers every page.', grade: 'A', topic: 'found', source: gs('crawling-indexing/sitemaps/build-sitemap'), quote: 'a sitemap posted at the site root can affect all files on the site, which is where we recommend posting your sitemaps', ...D23 },
  { id: 'g-sitemap-absolute', says: 'A sitemap must list full addresses (https://...), not short ones like /page.', grade: 'A', topic: 'found', source: gs('crawling-indexing/sitemaps/build-sitemap'), quote: 'Use fully-qualified, absolute URLs in your sitemaps.', ...D23 },
  { id: 'g-html-sitemap', says: 'A page of links (an HTML sitemap) helps people, but it is not a sitemap you can send to Search Console.', grade: 'A', topic: 'found', source: gs('crawling-indexing/sitemaps/build-sitemap'), quote: "it isn't a sitemap format you can submit in Search Console", ...D23 },
  { id: 'g-robots-root', says: 'robots.txt works only at the root of the site it is for.', grade: 'A', topic: 'found', source: ROBOTS_MAKE, quote: 'The robots.txt file must be located at the root of the site host to which it applies.', ...D23 },
  { id: 'g-robots-utf8', says: 'robots.txt must be UTF-8 text; Google may ignore other characters and the rules with them.', grade: 'A', topic: 'found', source: ROBOTS_MAKE, quote: 'Google may ignore characters that are not part of the UTF-8 range, potentially rendering robots.txt rules invalid.', ...D23 },
  { id: 'g-robots-no-word-processor', says: 'Never write robots.txt in a word processor: curly quotes and hidden characters break it.', grade: 'A', topic: 'found', source: ROBOTS_MAKE, quote: "Don't use a word processor; word processors often save files in a proprietary format and can add unexpected characters, such as curly quotes", ...D23 },
  // Snippets, icons and loading
  { id: 'g-description-not-keywords', says: 'A description that is a string of keywords is less likely to be shown by Google.', grade: 'A', topic: 'found', source: gs('appearance/snippet'), quote: "meta descriptions comprised of long strings of keywords don't give users a clear idea of the page's content, and are less likely to be displayed as a snippet", ...D23 },
  { id: 'g-title-cut', says: 'Google sets no limit on title length; it cuts a long one to fit the screen.', grade: 'A', topic: 'found', source: gs('appearance/title-link'), quote: "While there's no limit on how long a <title> element can be, the title link is truncated in Google Search results as needed", ...D23 },
  { id: 'g-description-cut', says: 'Google sets no limit on description length; it cuts a long one to fit the screen.', grade: 'A', topic: 'found', source: gs('appearance/snippet'), quote: "There's no limit on how long a meta description can be, but the snippet is truncated in Google Search results as needed", ...D23 },
  { id: 'g-description-first', says: 'No time for every page? Write descriptions for the home page and the most popular pages first.', grade: 'A', topic: 'found', source: gs('appearance/snippet'), quote: 'at the very least, create a description for the critical URLs like your home page and popular pages', ...D23 },
  { id: 'g-favicon-square', says: 'Google recommends a site icon larger than 48×48 pixels, so it looks good everywhere.', grade: 'A', topic: 'found', source: gs('appearance/favicon-in-search'), quote: "we recommend using a favicon that's larger than 48x48px so that it looks good on various surfaces", ...D23 },
  { id: 'g-favicon-stable', says: "Keep the site icon's address the same; Google wants it stable.", grade: 'A', topic: 'found', source: gs('appearance/favicon-in-search'), quote: "The favicon URL must be stable (don't change the URL frequently).", ...D23 },
  { id: 'g-lazy-not-top', says: 'Do not lazy-load what people see first when the page opens.', grade: 'A', topic: 'found', source: gs('crawling-indexing/javascript/lazy-loading'), quote: "Don't add lazy-loading to content that is likely to be immediately visible when a user opens a page.", ...D23 },
  // Page experience
  { id: 'g-px-not-ranking', says: 'Beyond Core Web Vitals, Google says page experience does not directly lift rankings.', grade: 'A', topic: 'found', source: gs('appearance/page-experience'), quote: "Beyond Core Web Vitals, other page experience aspects don't directly help your website rank higher in search results.", ...D23 },
  { id: 'g-relevance-first', says: 'Google still shows the most relevant page, even when its experience is poor.', grade: 'A', topic: 'found', source: gs('appearance/page-experience'), quote: 'Google Search always seeks to show the most relevant content, even if the page experience is sub-par.', ...D23 },
  { id: 'g-no-intrusive', says: 'Google asks whether a page avoids pop-ups that block the content.', grade: 'A', topic: 'trusted', source: gs('appearance/page-experience'), quote: 'Do your pages avoid using intrusive interstitials?', ...D23 },
  { id: 'g-ads-not-excessive', says: 'Google asks whether ads crowd out or get in the way of the main content.', grade: 'A', topic: 'trusted', source: gs('appearance/page-experience'), quote: 'Does your content avoid using an excessive amount of ads that distract from or interfere with the main content?', ...D23 },
  // Structured data and AI answers
  { id: 'g-sd-visible', says: "Google: never mark up content that people can't see on the page.", grade: 'A', topic: 'read', source: gs('appearance/structured-data/sd-policies'), quote: "Don't mark up content that is not visible to readers of the page.", ...D23 },
  { id: 'g-sd-same-as-page', says: 'Structured data must describe the same thing the page itself shows.', grade: 'A', topic: 'read', source: gs('appearance/structured-data/sd-policies'), quote: 'if the JSON-LD markup describes a performer, the HTML body must describe that same performer', ...D23 },
  { id: 'g-sd-penalty-rich-only', says: 'A structured data penalty removes rich results only; it does not change how the page ranks.', grade: 'A', topic: 'read', source: gs('appearance/structured-data/sd-policies'), quote: "it doesn't affect how the page ranks in Google web search", ...D23 },
  { id: 'g-sd-no-fake-reviews', says: 'Google forbids marking up fake reviews or anything unrelated to the page.', grade: 'A', topic: 'read', source: gs('appearance/structured-data/sd-policies'), quote: "Don't mark up irrelevant or misleading content, such as fake reviews or content unrelated to the focus of a page.", ...D23 },
  { id: 'g-ai-pages-not-quality', says: 'Google: more pages do not make a site better or more relevant, in AI answers too.', grade: 'A', topic: 'read', source: AI_GUIDE, quote: "a high quantity of pages doesn't make a website higher quality or more relevant to users", ...D23 },
  { id: 'g-ai-no-hacks', says: "Google: many suggested AEO and GEO tricks don't work, and aren't how its Search works.", grade: 'A', topic: 'read', source: AI_GUIDE, quote: 'many suggested "hacks" aren\'t effective or supported by how Google Search actually works', ...D23 },
  { id: 'g-ai-js-ok', says: 'Google can read content inside JavaScript, as long as it is not blocked.', grade: 'A', topic: 'read', source: AI_GUIDE, quote: "Google is able to process content within JavaScript as long as it isn't blocked.", ...D23 },

  // The starter guide, helpful content and Search Essentials
  { id: 'g-sg-publish-enough', says: 'Most sites need no special step to get into Google: being on the web is usually enough.', grade: 'A', topic: 'found', source: SG, quote: "You usually don't need to do anything except publish your site on the web.", ...D23 },
  { id: 'g-sg-see-as-visitor', says: 'Google should see a page the same way a visitor does.', grade: 'A', topic: 'found', source: SG, quote: 'When Google crawls a page, it should ideally see the page the same way an average user does', ...D23 },
  { id: 'g-sg-duplicate-not-spam', says: 'The same content at several addresses is not spam, but it can waste crawling on addresses you do not care about.', grade: 'A', topic: 'found', source: SG, quote: "Having duplicate content on your site is not a violation of our spam policies, but it can be a bad user experience and search engines might waste crawling resources on URLs that you don't even care about.", ...D23 },
  { id: 'g-sg-auto-canonical', says: 'If you do not pick the main address of a page, Google tries to pick it for you.', grade: 'A', topic: 'found', source: SG, quote: "But if you don't canonicalize your URLs yourself, Google will try to automatically do it for you.", ...D23 },
  { id: 'g-sg-url-words', says: 'Use words people understand in web addresses; Google can show them in results as breadcrumbs.', grade: 'A', topic: 'found', source: SG, quote: 'Try to include words in the URL that may be useful for users', ...D23 },
  { id: 'g-sg-link-text', says: 'Clear link text tells people and search engines what the linked page holds.', grade: 'A', topic: 'found', source: SG, quote: 'With appropriate anchor text , users and search engines can easily understand what your linked pages contain before they visit.', ...D23 },
  { id: 'g-sg-images-near-text', says: 'Put images near the text about them: that text helps Google understand them.', grade: 'A', topic: 'found', source: SG, quote: "The text that's near images can help Google better understand what the image is about and what it means in context to your page.", ...D23 },
  { id: 'g-sg-headings', says: 'Break long pages into sections with headings, so people find their way.', grade: 'A', topic: 'trusted', source: SG, quote: 'Break up long content into paragraphs and sections, and provide headings to help users navigate your pages.', ...D23 },
  { id: 'g-sg-tld-low', says: 'A domain ending (.com, .io) matters only when a site aims at one country, and even then only a little.', grade: 'A', topic: 'named', source: SG, quote: "the TLD (the domain name ending like \".com\" or \".guru\") only matters if you're targeting a specific country's users, and even then it's usually a low impact signal", ...D23 },
  { id: 'g-sg-pagerank-one', says: 'Links (PageRank) are only one of the many signals Google ranks by.', grade: 'A', topic: 'found', source: SG, quote: 'We have many ranking signals, and PageRank is just one of those.', ...D23 },
  { id: 'g-hc-add-value', says: 'A page built on other sources should add real value, not copy or reword them.', grade: 'A', topic: 'trusted', source: HC, quote: 'does it avoid simply copying or rewriting those sources, and instead provide substantial additional value and originality?', ...D23 },
  { id: 'g-hc-no-shock-titles', says: 'Google asks whether a title avoids exaggerating or shocking.', grade: 'A', topic: 'trusted', source: HC, quote: 'Does the main heading or page title avoid exaggerating or being shocking in nature?', ...D23 },
  { id: 'g-hc-ai-clear', says: 'When AI writes much of a page, Google asks whether that is clear to visitors.', grade: 'A', topic: 'trusted', source: HC, quote: 'Is the use of automation, including AI-generation, self-evident to visitors through disclosures or in other ways?', ...D23 },
  { id: 'g-hc-not-for-search', says: 'Google warns against content made mainly to bring in search visits.', grade: 'A', topic: 'wanted', source: HC, quote: 'Is the content primarily made to attract visits from search engines?', ...D23 },
  { id: 'g-hc-no-fake-dates', says: "Google warns against changing a page's date to look fresh when little changed.", grade: 'A', topic: 'trusted', source: HC, quote: 'Are you changing the date of pages to make them seem fresh when the content has not substantially changed?', ...D23 },
  { id: 'gh-form-get-leak', says: "A form in the page's HTML without method=\"post\" puts every named field, a password too, in the address when it is sent before its script has arrived.", grade: 'A', topic: 'trusted', source: { url: 'https://github.com/advisories/GHSA-gj2h-2fpw-fhv9', publisher: 'GitHub Advisory Database' }, quote: 'the browser performs the native default: a `GET` to the current URL with every named field', checked: '2026-12-24', expires: '2027-12-24' },
  { id: 'g-tech-public', says: 'Google only lists pages that are public and do not block Googlebot.', grade: 'A', topic: 'found', source: TECH, quote: "Google only indexes pages on the web that are accessible to the public and which don't block our crawler", ...D23 },
  { id: 'g-tech-200', says: 'Google only lists pages that answer 200 (success).', grade: 'A', topic: 'found', source: TECH, quote: 'Google only indexes pages that are served with an HTTP 200 (success) status code', ...D23 },
  { id: 'g-tech-robots-unlikely', says: 'A page blocked by robots.txt is unlikely to show in Google.', grade: 'A', topic: 'found', source: TECH, quote: 'Pages that are blocked by robots.txt are unlikely to show in Google Search results.', ...D23 },
  // Main addresses, titles and robots tags
  { id: 'g-canonical-strong', says: 'A rel="canonical" tag is a strong signal of which address is the main one.', grade: 'A', topic: 'found', source: gs('crawling-indexing/consolidate-duplicate-urls'), quote: 'rel="canonical" link annotations : A strong signal that the specified URL should become canonical.', ...D23 },
  { id: 'g-sitemap-weak-canonical', says: 'Being in a sitemap is only a weak signal of the main address.', grade: 'A', topic: 'found', source: gs('crawling-indexing/consolidate-duplicate-urls'), quote: 'Sitemap inclusion : A weak signal that helps the URLs that are included in a sitemap become canonical.', ...D23 },
  { id: 'g-no-robots-canonical', says: 'Never use robots.txt to choose the main address of a page.', grade: 'A', topic: 'found', source: gs('crawling-indexing/consolidate-duplicate-urls'), quote: "Don't use the robots.txt file for canonicalization purposes.", ...D23 },
  { id: 'g-title-no-boilerplate', says: 'Avoid the same repeated words in every page title.', grade: 'A', topic: 'found', source: gs('appearance/title-link'), quote: 'Avoid repeated or boilerplate text in <title> elements', ...D23 },
  { id: 'g-title-no-stuffing', says: 'A title stuffed with keywords looks spammy to Google and to people.', grade: 'A', topic: 'found', source: gs('appearance/title-link'), quote: 'this kind of keyword stuffing can make your results look spammy to Google and to users', ...D23 },
  { id: 'g-title-brand-short', says: 'Put the brand in titles, briefly.', grade: 'A', topic: 'found', source: gs('appearance/title-link'), quote: 'Brand your titles concisely.', ...D23 },
  { id: 'g-x-robots-files', says: 'To keep a PDF or image out of Google, use the X-Robots-Tag header: a meta tag cannot go in those files.', grade: 'A', topic: 'found', source: gs('crawling-indexing/robots-meta-tag'), quote: 'To block indexing of non-HTML resources, such as PDF files, video files, or image files, use the X-Robots-Tag response header instead.', ...D23 },
  { id: 'g-data-nosnippet', says: "data-nosnippet keeps one part of a page out of Google's snippets.", grade: 'A', topic: 'found', source: gs('crawling-indexing/robots-meta-tag'), quote: 'To exclude certain sections of your content from appearing in search result snippets, use the data-nosnippet HTML attribute', ...D23 },
  { id: 'g-robots-strictest', says: 'When robots rules disagree, Google follows the stricter one.', grade: 'A', topic: 'found', source: gs('crawling-indexing/robots-meta-tag'), quote: 'In the case of conflicting robots rules, the more restrictive rule applies.', ...D23 },
  // Languages, phones and images
  { id: 'g-hreflang-self', says: 'Each language version must list itself and every other language version.', grade: 'A', topic: 'found', source: gs('specialty/international/localized-versions'), quote: 'Each language version must list itself as well as all other language versions.', ...D23 },
  { id: 'g-hreflang-full', says: 'hreflang addresses must be full, starting with https://.', grade: 'A', topic: 'found', source: gs('specialty/international/localized-versions'), quote: 'Alternate URLs must be fully-qualified, including the transport method (http/https)', ...D23 },
  { id: 'g-hreflang-x-default', says: 'hreflang="x-default" names the page for every language you did not list.', grade: 'A', topic: 'found', source: gs('specialty/international/localized-versions'), quote: 'or x-default to match any language not explicitly listed by an hreflang tag on the page', ...D23 },
  { id: 'g-mobile-same-content', says: 'The phone version must have the same content as the desktop one.', grade: 'A', topic: 'found', source: MOBILE, quote: 'Make sure that your mobile site contains the same content as your desktop site.', ...D23 },
  { id: 'g-mobile-no-tap-load', says: 'Google does not load content that needs a tap, a swipe or typing to appear.', grade: 'A', topic: 'found', source: MOBILE, quote: "Google won't load content that requires user interactions (for example, swiping, clicking, or typing) to load.", ...D23 },
  { id: 'g-mobile-same-robots', says: 'Use the same robots meta tags on the phone and desktop versions.', grade: 'A', topic: 'found', source: MOBILE, quote: 'Use the same robots meta tags on the mobile and desktop site.', ...D23 },
  { id: 'g-mobile-same-schema', says: 'Structured data must be on both the phone and the desktop version.', grade: 'A', topic: 'read', source: MOBILE, quote: "If you have structured data on your site, make sure that it's present on both versions of your site.", ...D23 },
  { id: 'g-img-not-css', says: 'Google does not index images set as CSS backgrounds; use an img tag.', grade: 'A', topic: 'found', source: gs('appearance/google-images'), quote: "Google doesn't index CSS images.", ...D23 },
  { id: 'g-img-sitemap-cdn', says: 'An image sitemap may list images on other domains, such as a CDN.', grade: 'A', topic: 'found', source: gs('appearance/google-images'), quote: 'Unlike regular sitemaps, you can include URLs from other domains in the <image:loc> elements of the image sitemaps.', ...D23 },
  // Crawling and buying a used domain
  { id: 'g-robots-not-for-budget', says: 'Never use robots.txt to shift crawling for a while; use it only for what should never be crawled.', grade: 'A', topic: 'found', source: CRAWL_BUDGET, quote: "Don't use robots.txt to temporarily reallocate crawl budget for other pages; use robots.txt to block pages or resources that you don't want Google to crawl at all.", ...D23 },
  { id: 'g-move-old-removals', says: "After buying a used domain, check Search Console for removals the last owner left, above all a whole-site one.", grade: 'A', topic: 'named', source: gs('crawling-indexing/site-move-with-url-changes'), quote: "Make sure that there aren't any URL removals left over from the previous owner, especially a site-wide URL removal.", ...D23 },
  { id: 'g-move-disavow', says: 'Moving to a new domain: upload your disavow file again for the new site.', grade: 'A', topic: 'found', source: gs('crawling-indexing/site-move-with-url-changes'), quote: "If you've uploaded a file to disavow links on your old site, we recommend that you re-upload it again using the Search Console account of the new site.", ...D23 },
  { id: 'g-paywall-ok', says: "A paywall is not cloaking if Google can see the full content and you follow its Flexible Sampling guidance.", grade: 'A', topic: 'found', source: SPAM, quote: "we don't consider this to be cloaking if Google can see the full content of what's behind the paywall just like any person who has access to the gated material and if you follow our Flexible Sampling general guidance", ...D23 },
  { id: 'g-sitemap-one-version', says: 'If phone and desktop pages have different addresses, list only one of them in the sitemap.', grade: 'A', topic: 'found', source: gs('crawling-indexing/sitemaps/build-sitemap'), quote: 'If you have different URLs for mobile and desktop versions of a page, we recommend pointing to only one version in a sitemap.', ...D23 },
  { id: 'g-favicon-no-promise', says: 'Google may not show a site icon even when every rule is met.', grade: 'A', topic: 'found', source: gs('appearance/favicon-in-search'), quote: "A favicon isn't guaranteed to appear in Google Search results, even if all guidelines are met.", ...D23 },

  // ---- The Shield: what never to do, and each place's own rules (read 23 Dec 2026) ------------------------------------
  { id: 'g-no-bought-links', says: 'Buying or selling links to rank is link spam.', grade: 'A', topic: 'shield', source: gs('essentials/spam-policies'), quote: 'Buying or selling links for ranking purposes.', checked: READ, expires: SIX_MONTHS },
  { id: 'g-no-link-swaps', says: 'Swapping links in bulk ("link to me and I\'ll link to you") is link spam.', grade: 'A', topic: 'shield', source: gs('essentials/spam-policies'), quote: 'Excessive link exchanges ("Link to me and I\'ll link to you")', checked: SHIELD_READ, expires: SHIELD_SIX_MONTHS },
  { id: 'g-no-robot-links', says: 'Links made by programs or services are link spam.', grade: 'A', topic: 'shield', source: gs('essentials/spam-policies'), quote: 'Using automated programs or services to create links to your site', checked: SHIELD_READ, expires: SHIELD_SIX_MONTHS },
  { id: 'g-no-mass-ai-pages', says: 'Making many pages with AI that add nothing for people is spam.', grade: 'A', topic: 'shield', source: gs('essentials/spam-policies'), quote: 'Using generative AI tools or other similar tools to generate many pages without adding value for users', checked: SHIELD_READ, expires: SHIELD_SIX_MONTHS },
  { id: 'reddit-no-spam', says: 'Reddit: take part where you really belong, and never spam.', grade: 'A', topic: 'shield', place: 'reddit', source: REDDIT, quote: 'Participate authentically in communities where you have a personal interest, and do not spam or engage in disruptive behaviors (including content manipulation) that interfere with Reddit communities.', checked: SHIELD_READ, expires: SHIELD_SIX_MONTHS },
  { id: 'reddit-no-impersonation', says: 'Reddit: never pretend to be someone else to mislead people.', grade: 'A', topic: 'shield', place: 'reddit', source: REDDIT, quote: 'do not intentionally mislead others or impersonate an individual or entity in a deceptive manner', checked: SHIELD_READ, expires: SHIELD_SIX_MONTHS },
  { id: 'hn-show-playable', says: 'Show HN is for something people can try now.', grade: 'A', topic: 'shield', place: 'hackernews', source: hn('showhn.html'), quote: "Show HN is for something you've made that other people can play with.", checked: SHIELD_READ, expires: SHIELD_SIX_MONTHS },
  { id: 'hn-show-not-signup', says: 'A sign-up page, newsletter or blog post is not a Show HN.', grade: 'A', topic: 'shield', place: 'hackernews', source: hn('showhn.html'), quote: 'Off topic: blog posts, sign-up pages, newsletters, lists, and other reading material.', checked: SHIELD_READ, expires: SHIELD_SIX_MONTHS },
  { id: 'hn-no-vote-asking', says: 'Hacker News: never ask for upvotes or comments.', grade: 'A', topic: 'shield', place: 'hackernews', source: hn('newsguidelines.html'), quote: "Don't solicit upvotes, comments, or submissions.", checked: SHIELD_READ, expires: SHIELD_SIX_MONTHS },
  { id: 'hn-not-for-promotion', says: 'Hacker News is not mainly for promotion.', grade: 'A', topic: 'shield', place: 'hackernews', source: hn('newsguidelines.html'), quote: "Please don't use HN primarily for promotion.", checked: SHIELD_READ, expires: SHIELD_SIX_MONTHS },
  { id: 'betalist-new', says: 'BetaList wants products most readers have not seen yet, launched or not.', grade: 'A', topic: 'shield', place: 'betalist', source: { url: 'https://betalist.com/criteria', publisher: 'BetaList' }, quote: "what matters is that most of our readers haven't come across it yet, not whether you've launched", checked: SHIELD_READ, expires: SHIELD_SIX_MONTHS },
  { id: 'betalist-signup', says: 'BetaList: visitors must be able to sign up or get in from your page.', grade: 'A', topic: 'shield', place: 'betalist', source: { url: 'https://betalist.com/criteria', publisher: 'BetaList' }, quote: 'The point of being featured is to get people into your product (or onto your waitlist).', checked: SHIELD_READ, expires: SHIELD_SIX_MONTHS },
  { id: 'devhunt-dev-tools', says: 'DevHunt is for tools made for developers.', grade: 'A', topic: 'shield', place: 'devhunt', source: { url: 'https://devhunt.org/the-story', publisher: 'DevHunt' }, quote: 'to create an awesome platform specifically for launching developer tools', checked: SHIELD_READ, expires: SHIELD_SIX_MONTHS },
  { id: 'g2-no-fake-reviews', says: 'G2: never write, ask for or post fake reviews.', grade: 'A', topic: 'shield', place: 'g2', source: G2, quote: "creating, soliciting, or submitting fake or otherwise inauthentic reviews that don't reflect a genuine service or buying experience with a business", checked: SHIELD_READ, expires: SHIELD_SIX_MONTHS },
  { id: 'g2-no-own-reviews', says: "G2: the product's own team may not review it.", grade: 'A', topic: 'shield', place: 'g2', source: G2, quote: "Employees working for the product's company and employees of a direct competitor may not leave reviews", checked: SHIELD_READ, expires: SHIELD_SIX_MONTHS },
  { id: 'capterra-real-users', says: "Capterra's reviews follow G2's rules: real users' honest experiences only.", grade: 'A', topic: 'shield', place: 'capterra', source: G2, quote: 'Our goal is to ensure that all reviews on G2, Capterra, Software Advice, and GetApp accurately reflect the honest and authentic experiences of real users.', checked: SHIELD_READ, expires: SHIELD_SIX_MONTHS },
  { id: 'linkedin-no-spam', says: 'LinkedIn: never spam people or the platform.', grade: 'A', topic: 'shield', place: 'linkedin', source: LINKEDIN, quote: 'Do not spam members or the platform.', checked: SHIELD_READ, expires: SHIELD_SIX_MONTHS },
  { id: 'linkedin-no-fake-engagement', says: 'LinkedIn: never push up likes or comments artificially.', grade: 'A', topic: 'shield', place: 'linkedin', source: LINKEDIN, quote: "Don't do things to artificially increase engagement with your content.", checked: SHIELD_READ, expires: SHIELD_SIX_MONTHS },
  { id: 'linkedin-no-fake-profile', says: 'LinkedIn: never make a fake profile.', grade: 'A', topic: 'shield', place: 'linkedin', source: LINKEDIN, quote: 'Do not create a fake profile or falsify information about yourself', checked: SHIELD_READ, expires: SHIELD_SIX_MONTHS },
  { id: 'gbp-real-name', says: "Google Business Profile: use the business's real name, as customers know it.", grade: 'A', topic: 'shield', place: 'google-business', source: GBP, quote: "Your name should reflect your business's real-world name, as used consistently on your storefront, website, stationery, and as known to customers.", checked: SHIELD_READ, expires: SHIELD_SIX_MONTHS },
  { id: 'gbp-no-keyword-categories', says: 'Google Business Profile: categories are not a place for keywords.', grade: 'A', topic: 'shield', place: 'google-business', source: GBP, quote: 'Do not use categories solely as keywords or to describe attributes of your business.', checked: SHIELD_READ, expires: SHIELD_SIX_MONTHS },

  // Google's spam policies, read 23 Dec 2026
  { id: 'g-no-cloaking', says: 'Never show search engines different content from what people see (cloaking).', grade: 'A', topic: 'shield', source: SPAM, quote: 'Cloaking refers to the practice of presenting different content to users and search engines with the intent to manipulate search rankings and mislead users.', ...D23 },
  { id: 'g-no-doorways', says: 'Never make many near-identical pages just to rank for similar searches (doorways).', grade: 'A', topic: 'shield', source: SPAM, quote: 'Doorway abuse is when sites or pages are created to rank for specific, similar search queries.', ...D23 },
  { id: 'g-no-hidden-text', says: 'Never hide text or links for search engines, such as white text on white.', grade: 'A', topic: 'shield', source: SPAM, quote: 'Hidden text or link abuse is the practice of placing content on a page in a way solely to manipulate search engines and not to be easily viewable by human visitors.', ...D23 },
  { id: 'g-no-sneaky-redirects', says: 'Never send people somewhere other than what they, or search engines, expected.', grade: 'A', topic: 'shield', source: SPAM, quote: "Sneaky redirecting is the practice of doing this maliciously in order to either show users and search engines different content or show users unexpected content that doesn't fulfill their original needs.", ...D23 },
  { id: 'g-no-scraping', says: "Never copy other sites' content to rank with it.", grade: 'A', topic: 'shield', source: SPAM, quote: 'Scraping refers to the practice of taking content from other sites, often through automated means, and hosting it with the purpose of manipulating search rankings.', ...D23 },
  { id: 'g-no-thin-affiliate', says: "Affiliate pages that only copy the merchant's descriptions break Google's rules.", grade: 'A', topic: 'shield', source: SPAM, quote: 'Thin affiliation is the practice of publishing content with product affiliate links where the product descriptions and reviews are copied directly from the original merchant without any original content or added value.', ...D23 },
  // ---- Read on 25 Dec 2026: what Google wrote down in November and December, and what two studies measured -----------
  // AI answers, in Google's words
  { id: 'g-spam-covers-ai', says: "Google's spam rules cover its AI answers too.", grade: 'A', topic: 'read', source: gs('essentials/spam-policies'), quote: 'attempting to manipulate generative AI responses in Google Search', ...D25 },
  { id: 'g-ai-switch', says: "Google's AI answers show a site only while its switch in Search Console is on.", grade: 'A', topic: 'read', source: AI_GUIDE, quote: 'a site must be included in Search generative AI features in Search Console to be eligible for display in generative AI features on Google Search', ...D25 },
  { id: 'g-extended-grounding', says: 'Google-Extended is about more than training: it also decides whether the Gemini app may answer from your pages.', grade: 'A', topic: 'read', source: G_EXTENDED, quote: 'grounding (providing content from the Google Search index to the model at prompt time to improve factuality and relevancy) in those Google products, aside from Search', ...D31 },
  { id: 'g-extended-not-search', says: 'Keeping Google-Extended out does not change your place in Google Search.', grade: 'A', topic: 'read', source: G_EXTENDED, quote: "Google-Extended doesn't impact a site's inclusion in Google Search nor is it used as a ranking signal in Google Search.", ...D31 },
  { id: 'g-training-line', says: 'From early 2027 Google plans to read one shared line in robots.txt that says no to AI training.', grade: 'A', topic: 'read', source: G_EXTENDED, quote: 'Google intends to support the shared machine-readable training preference signal', ...D31 },
  { id: 'g-training-line-gemini', says: 'If the shared line says no and Google-Extended is not named, Google plans to read it as a no to Google-Extended too.', grade: 'A', topic: 'read', source: { url: 'https://developers.google.com/search/blog/2026/10/ai-training-control', publisher: G }, quote: 'Google plans to interpret that as if the publisher had disallowed Google-Extended', ...D31 },
  { id: 'g-robots-softer', says: 'When two rules in robots.txt disagree, Google follows the softer one.', grade: 'A', topic: 'read', source: { url: 'https://developers.google.com/crawling/docs/robots-txt/robots-txt-spec', publisher: G }, quote: 'in case of conflicting rules, Google uses the least restrictive rule', ...D31 },
  { id: 'cf-robots-lines', says: 'Cloudflare can put its own lines above your robots.txt.', grade: 'A', topic: 'read', source: { url: 'https://developers.cloudflare.com/bots/additional-configurations/managed-robots-txt/', publisher: 'Cloudflare' }, quote: 'Cloudflare prepends managed directives and the Content Signals Policy to your robots.txt only when', ...D31 },
  { id: 'g-ai-starts-from-rank', says: "Google's AI Overviews start from the pages that already rank for the search.", grade: 'A', topic: 'read', source: gs('fundamentals/gen-ai-attribution-factuality'), quote: "the first step is to examine the ranked results returned to make sure they're relevant to the user's search query", ...D25 },
  { id: 'g-ai-only-you', says: 'Google: a page that sums up what others said adds nothing new. Write what only you know.', grade: 'A', topic: 'read', source: AI_GUIDE, quote: 'a summary of existing content simply restates information already available elsewhere', ...D25 },
  { id: 'g-ai-no-rewrite', says: 'Google: no need to write in a special way for its AI answers.', grade: 'A', topic: 'read', source: AI_GUIDE, quote: "You don't need to write in a specific way just for generative AI search.", ...D25 },
  { id: 'g-ai-pictures', says: "Good pictures and videos give a page more ways into Google's AI answers.", grade: 'A', topic: 'read', source: AI_GUIDE, quote: 'our generative AI search features can bring in relevant images and video', ...D25 },
  { id: 'g-ai-no-fake-mentions', says: 'Google: planting mentions of yourself around the web helps less than it seems.', grade: 'A', topic: 'shield', source: AI_GUIDE, quote: 'seeking inauthentic "mentions" across the web isn\'t as helpful as it might seem', ...D25 },
  { id: 'g-gsc-ai-clicks', says: "Search Console counts the clicks from Google's AI answers, back to 18 May 2026.", grade: 'A', topic: 'read', source: { url: 'https://developers.google.com/search/blog/2026/12/search-console-api-ai-platforms', publisher: G }, quote: 'historical data going back to May 18, 2026', ...D25 },
  { id: 'g-gsc-ai-no-queries', says: 'Google does not say which questions brought you up in its AI answers.', grade: 'A', topic: 'read', source: { url: 'https://developers.google.com/search/blog/2026/12/search-console-api-ai-platforms', publisher: G }, quote: "average position and query-level breakdowns aren't included", ...D25 },
  { id: 'g-uk-ai-mark', says: "Google marks clicks from its AI answers for people in the UK: the address ends in googsrc=ai-uk.", grade: 'A', topic: 'read', source: gs('monitor-debug/identify-google-search-traffic'), quote: 'The parameter is only added to organic links in Search generative AI features', ...D25 },
  { id: 'openai-user-not-search', says: "Blocking ChatGPT-User doesn't take a site out of ChatGPT search. Blocking OAI-SearchBot does.", grade: 'A', topic: 'read', source: { url: 'https://developers.openai.com/api/docs/bots', publisher: 'OpenAI' }, quote: 'ChatGPT-User is not used to determine whether content may appear in Search.', ...D25 },
  { id: 'perplexity-user-ignores', says: 'Perplexity-User comes when a person asks for a page, and generally ignores robots.txt.', grade: 'A', topic: 'read', source: { url: 'https://docs.perplexity.ai/docs/resources/perplexity-crawlers', publisher: 'Perplexity' }, quote: 'Since a user requested the fetch, this fetcher generally ignores robots.txt rules.', ...D25 },
  { id: 'openai-one-day', says: 'ChatGPT search takes about a day to notice a change in robots.txt.', grade: 'A', topic: 'read', source: { url: 'https://developers.openai.com/api/docs/bots', publisher: 'OpenAI' }, quote: "it can take ~24 hours from a site's robots.txt update", ...D25 },
  // AI answers, measured by others: one study, so C until our own results say the same
  { id: 's-ai-match', says: 'In 468,037 AI citations, pages whose title and text match the question were cited more.', grade: 'C', topic: 'read', source: CITED, quote: 'pages whose title and paragraphs match the questions people ask are cited more', ...D25 },
  { id: 's-ai-no-boxes', says: 'The same study: FAQ blocks, schema, summary boxes and speed only looked helpful. Inside one site they made no difference.', grade: 'C', topic: 'read', source: CITED, quote: 'FAQ blocks, structured data, summary boxes and page speed appear effective only across websites', ...D25 },
  { id: 's-ai-retrieved', says: 'The same study: every page ChatGPT cited was one its own search had brought back.', grade: 'C', topic: 'read', source: CITED, quote: 'Every page ChatGPT cites is one its own search retrieved', ...D25 },
  { id: 's-ai-own-results', says: "ChatGPT's own searches rarely bring back the pages Google or Bing show, so check both.", grade: 'C', topic: 'read', source: CITED, quote: "for sub-queries the model rewrites on every answer and that rarely coincide with Google's or Bing's results", ...D25 },
  { id: 's-ai-named-by-others', says: "For small unknown brands, somebody else's page naming them raised the odds ChatGPT names them about 40 times.", grade: 'C', topic: 'read', source: CITED_FULL, quote: 'a niche vendor is named mainly when a cited third-party page names it', ...D25 },
  { id: 's-ai-weeks', says: 'The pages AI answers cite change over weeks, so look every week, question by question.', grade: 'C', topic: 'read', source: CITED_FULL, quote: "the cited set changes over weeks and a brand's standing is specific to the question", ...D25 },
  { id: 's-ai-unseen', says: "When ChatGPT's search met neither the brand nor its site, it named the brand 2.8% of the time.", grade: 'C', topic: 'read', source: { url: 'https://arxiv.org/abs/2609.23162', publisher: 'From Prompt to Recommendation (arXiv, Sep 2026)' }, quote: 'target mention rates are 2.8% for GPT and 3.8% for Gemini', ...D25 },
  { id: 's-ai-subject-place', says: 'In 252,000 trials on six AIs, being on the subject and being listed first decided most which page was cited first.', grade: 'C', topic: 'read', source: WHAT_CITED, quote: 'topical relevance and list position are the biggest drivers of being cited first', ...D26 },
  { id: 's-ai-price-date', says: 'The same trials: a page that gives its price and a recent date is cited first more often.', grade: 'C', topic: 'read', source: WHAT_CITED, quote: 'Including explicit price information and a recent timestamp also helps consistently.', ...D26 },
  { id: 's-ai-layout', says: 'The same trials: changing only the layout did next to nothing.', grade: 'C', topic: 'read', source: WHAT_CITED, quote: 'formatting-only edits have little impact', ...D26 },
  { id: 's-ai-certain', says: 'The same trials: a page that hedges, leaves out the facts or contradicts itself loses to one that does not.', grade: 'C', topic: 'read', source: { ...WHAT_CITED, url: 'https://arxiv.org/html/2605.25517' }, quote: 'completeness (Missing Specifications, Less Comprehensive), trust (Hedged Language, Claims With Evidence, Internal Contradictions)', ...D26 },
  // When Google changes its ranking
  { id: 'g-update-notice', says: 'Google says before a big ranking change, and posts the day it starts and ends.', grade: 'A', topic: 'found', source: gs('ranking/stay-informed'), quote: 'We publish pre-announcements, rollout start dates, and completion notices on the Search Status Dashboard', ...D25 },
  { id: 'g-update-wait', says: 'After a Google update ends, wait a full week before judging your numbers.', grade: 'A', topic: 'found', source: gs('ranking/core-updates'), quote: 'We recommend waiting at least a full week after a core update completes before analyzing your site in Search Console.', ...D25 },
  { id: 'g-update-small-drop', says: 'A small slip after an update, like second to fourth, needs no big change.', grade: 'A', topic: 'found', source: gs('ranking/core-updates'), quote: "There's no need to take drastic action", ...D25 },
  { id: 'g-update-no-quick-fix', says: 'After an update, skip quick fixes. Change what helps people and will last.', grade: 'A', topic: 'found', source: gs('ranking/core-updates'), quote: 'Avoid doing "quick fix" changes', ...D25 },
  { id: 'g-update-delete-last', says: 'Deleting pages is the last thing to try after a drop.', grade: 'A', topic: 'found', source: gs('ranking/core-updates'), quote: "Deleting content is a last resort, and only to be considered if you think the content can't be salvaged.", ...D25 },
  { id: 'g-update-months', says: 'It can take Google several months to see that a whole site got better.', grade: 'A', topic: 'found', source: gs('ranking/core-updates'), quote: 'it could take several months for our systems to learn and confirm that the site as a whole is now producing helpful, reliable, people-first content', ...D25 },
  { id: 'g-rank-by-use', says: 'Google ranks every kind of result by how useful it is for the search.', grade: 'A', topic: 'found', source: gs('ranking/principles-for-ranking-results'), quote: 'All of our systems evaluate and rank information based on utility, which we define as how useful a result is for the query.', ...D25 },
  { id: 'g-referrer-no-words', says: 'Google does not tell a website what its visitors searched for.', grade: 'A', topic: 'found', source: gs('monitor-debug/identify-google-search-traffic'), quote: "The Referer header doesn't include the search query that the user entered.", ...D25 },
  // Links from other websites, and what a domain's strength is worth
  { id: 'g-links-signal', says: 'Google uses links to judge what a page is about, and to find new pages.', grade: 'A', topic: 'found', source: gs('crawling-indexing/links-crawlable'), quote: 'Google uses links as a signal when determining the relevancy of pages and to find new pages to crawl.', ...D25 },
  { id: 'g-pagerank-now', says: 'PageRank, the sum of who links to whom, is still part of how Google ranks.', grade: 'A', topic: 'found', source: gs('appearance/ranking-systems-guide'), quote: 'How PageRank works has evolved a lot since then, and it continues to be part of our core ranking systems.', ...D25 },
  { id: 'g-links-one-of-many', says: 'Links are only one of the many things Google looks at.', grade: 'A', topic: 'found', source: SG, quote: 'We have many ranking signals, and PageRank is just one of those.', ...D25 },
  { id: 'g-rank-pages', says: "Google ranks single pages. A strong site doesn't lift every page, and a weak one doesn't sink them all.", grade: 'A', topic: 'found', source: gs('appearance/ranking-systems-guide'), quote: 'Having some good site-wide signals does not mean that all content from a site will always rank highly', ...D25 },
  { id: 'g-no-weak-directories', says: 'Links from low-quality directories and bookmark sites are link spam.', grade: 'A', topic: 'shield', source: gs('essentials/spam-policies'), quote: 'Low-quality directory or bookmark site links', ...D25 },
  { id: 's-mentions-over-links', says: "In 75,000 brands, being named on other websites went with showing up in Google's AI answers three times as closely as links did.", grade: 'C', topic: 'read', source: { url: 'https://ahrefs.com/blog/ai-overview-brand-correlation/', publisher: 'Ahrefs (75,000 brands, May 2025)' }, quote: 'Web mentions (0.664) correlate much more strongly than backlinks (0.218).', ...D25 },
  // SEO tools and advice, this one included
  { id: 'g-tools-no-inside', says: "No SEO tool sees Google's own ranking data, and none can promise a result.", grade: 'A', topic: 'trusted', source: gs('fundamentals/third-party-seo'), quote: "Third-party tools don't have access to our internal ranking data. They can't guarantee performance.", ...D25 },
  { id: 'g-good-advice', says: "Google: good SEO advice either says it is an opinion or links to Google's own words.", grade: 'A', topic: 'trusted', source: gs('fundamentals/third-party-seo'), quote: 'good advice either qualifies their claims as opinion based on data or experience, or backs up their claims by citing official Google Search guidance', ...D25 },
  { id: 'g-ai-check-facts', says: 'Google: check AI-written text by hand before it goes live, titles and descriptions too.', grade: 'A', topic: 'trusted', source: gs('fundamentals/using-gen-ai-content'), quote: 'It is critical to manually factcheck and review all AI-generated content for accuracy and trustworthiness before publishing.', ...D25 },
  { id: 'g-no-stitched-pages', says: 'Rewording, translating or stitching other pages together at scale is spam too, with or without AI.', grade: 'A', topic: 'shield', source: gs('essentials/spam-policies'), quote: 'Stitching or combining content from different web pages without adding value', ...D25 },
  // Tools, and one website instead of many
  { id: 'g-tools-are-content', says: 'Google counts what works on a page, like a calculator or an online tool, as its main content.', grade: 'A', topic: 'wanted', source: HC, quote: 'Interactive features: Built-in functionality such as calculators, online tools, games, or search functionality.', ...D26 },
  { id: 'g-no-many-sites', says: 'Never spread your pages over several websites to hide how many there are.', grade: 'A', topic: 'shield', source: SPAM, quote: 'Creating multiple sites with the intent of hiding the scaled nature of the content', ...D26 },
  { id: 'g-no-twin-sites', says: 'Never make a second, nearly same website to show up twice for one search.', grade: 'A', topic: 'shield', source: SPAM, quote: 'Having multiple websites with slight variations to the URL and home page to maximize their reach for any specific query', ...D26 },
  { id: 's-ai-no-tool', says: "An AI answer can explain a sum. It can't hand over a calculator that works.", grade: 'C', topic: 'wanted', source: { url: 'https://ahrefs.com/blog/the-free-tools-seo-strategy/', publisher: 'Ahrefs' }, quote: "it can't hand the user the working converter or the interactive calculator", ...D26 },
  { id: 's-blogs-fell', says: "On one agency's 70 client sites, the November 2026 update took 13% of blog clicks and gave product pages 6%.", grade: 'C', topic: 'wanted', source: { url: 'https://www.searchenginejournal.com/googles-core-update-saw-blog-traffic-fall-as-store-pages-gained/600168/', publisher: 'Search Engine Journal (TJ Digital)' }, quote: 'clicks on blog articles decreased by 13%', ...D26 },

  // ---- D: what is wrong, so it is never said -----------------------------------------------------------------------
  { id: 'd-schema-for-ai', says: 'Schema markup gets a page into AI answers.', grade: 'D', topic: 'read', source: AI_GUIDE, quote: "Structured data isn't required for generative AI search, and there's no special schema.org markup you need to add.", ...D25, never: /(schema|structured data|json-ld)[^.]{0,60}(gets?|puts?|helps?|boosts?|lifts?)[^.]{0,40}(ai answers?|ai overviews?|chatgpt|cited|quote the right)/i },
  { id: 'd-faq-for-ai', says: 'An FAQ box gets a page cited by ChatGPT.', grade: 'D', topic: 'read', source: CITED, quote: 'FAQ blocks, structured data, summary boxes and page speed appear effective only across websites', ...D25, never: /faqs?( block| box| section)?s?[^.]{0,50}(gets?|helps?|boosts?)[^.]{0,40}(cited|quoted|chatgpt|ai answers?)/i },
  { id: 'd-chunks-for-ai', says: 'Chop pages into small chunks so AI can read them.', grade: 'D', topic: 'read', source: AI_GUIDE, quote: "There's no requirement to break your content into tiny pieces for AI to better understand it.", ...D25, never: /\b(chop|break|split)[^.]{0,30}(chunks|tiny|small pieces)/i },
  { id: 'd-google-bans-ai', says: 'Google bans pages written with AI.', grade: 'D', topic: 'trusted', source: gs('fundamentals/using-gen-ai-content'), quote: 'Generative AI can be particularly useful when researching a topic, and to add structure to original content.', ...D25, never: /google[^.]{0,20}(bans?|penali[sz]es|punish(es)?|removes?)[^.]{0,20}\bai\b/i },
  { id: 'd-tool-knows-google', says: "An SEO tool can show you Google's own score for your page.", grade: 'D', topic: 'trusted', source: gs('fundamentals/third-party-seo'), quote: "Third-party tools don't have access to our internal ranking data.", ...D25, never: /google(['’]s)? (own |secret |hidden )?(score|rating) (for|of) (your|the|a) (page|site)/i },
  { id: 'd-domain-score', says: 'Google ranks a site by its Domain Authority or Domain Rating.', grade: 'D', topic: 'found', source: { url: 'https://moz.com/learn/seo/domain-authority', publisher: 'Moz, who made Domain Authority' }, quote: 'Domain Authority is not a Google ranking factor and has no effect on the SERPs', ...D25, never: /(domain (authority|rating)|\b(DA|DR)\b)[^.]{0,40}(is a|as a|a) (google )?ranking (factor|signal)|google (uses|looks at|ranks by)[^.]{0,30}(domain (authority|rating)|\b(DA|DR)\b)/i },
  { id: 'd-meta-keywords', says: 'A keywords meta tag helps a page rank in Google.', grade: 'D', topic: 'found', source: gs('crawling-indexing/special-tags'), quote: 'The meta-keyword tag is not used by Google Search, and it has no effect on indexing and ranking at all.', checked: READ, expires: SIX_MONTHS, never: /(add|write|use|set)[^.]{0,30}(meta[- ]?keywords?|name="keywords")/i },
  { id: 'd-fid', says: 'First Input Delay (FID) is a Core Web Vital.', grade: 'D', topic: 'found', source: { url: 'https://web.dev/blog/inp-cwv-launch', publisher: 'web.dev (Google Chrome)' }, quote: 'Interaction to Next Paint is now a stable Core Web Vital metric, replacing First Input Delay.', checked: READ, expires: SIX_MONTHS, never: /\bFID\b|first input delay/i },
  { id: 'd-keyword-density', says: 'Repeat the main keyword often (a keyword density) to rank.', grade: 'D', topic: 'wanted', source: gs('essentials/spam-policies'), quote: 'Repeating the same words or phrases so often that it sounds unnatural.', checked: READ, expires: SIX_MONTHS, never: /keyword density|repeat (the|your) (main )?keyword/i },
  { id: 'd-llms-for-google', says: 'An llms.txt file helps a site show up in Google, or its AI answers.', grade: 'D', topic: 'read', source: AI_GUIDE, quote: "as Google Search itself doesn't use them", checked: READ, expires: SIX_MONTHS, never: /llms\.txt[^.]{0,80}(helps?|gets?|boosts?)[^.]{0,40}(google|rank)/i },
  { id: 'd-robots-hides', says: 'Disallowing a page in robots.txt keeps it out of Google.', grade: 'D', topic: 'found', source: gs('crawling-indexing/robots/intro'), quote: 'it is not a mechanism for keeping a web page out of Google', checked: READ, expires: SIX_MONTHS, never: /(disallow|robots\.txt)[^.]{0,40}(keeps?|hides?|removes?)[^.]{0,30}out of (google|search)/i },
  { id: 'd-faq-rich', says: 'FAQ schema gets a page question boxes in Google results.', grade: 'D', topic: 'read', source: { url: 'https://developers.google.com/search/updates', publisher: G }, quote: 'The FAQ rich result feature is no longer shown in Google Search results', ...D23, never: /faq rich result|faq (schema|markup|structured data)[^.]{0,80}(rich result|box|dropdown|stand out)/i },
  { id: 'd-howto-rich', says: 'HowTo schema gets your steps shown in Google results.', grade: 'D', topic: 'read', source: { url: 'https://developers.google.com/search/blog/2023/08/howto-faq-changes', publisher: G }, quote: 'Google Search no longer shows How-to rich results on desktop, which means this result type is now deprecated.', ...D23, never: /how-?to (rich result|schema|markup|structured data)[^.]{0,80}(google|results|shown)/i },
  { id: 'd-lang-for-google', says: "Google uses the lang attribute to know a page's language.", grade: 'D', topic: 'found', source: gs('specialty/international/managing-multi-regional-sites'), quote: "We don't use any code-level language information such as lang attributes, or the URL.", checked: READ, expires: SIX_MONTHS, never: /search engines[^.]{0,30}use (this|the lang)/i },
  { id: 'd-word-count', says: 'A page needs a certain number of words to rank.', grade: 'D', topic: 'wanted', source: SG, quote: "The length of the content alone doesn't matter for ranking purposes (there's no magical word count target, minimum or maximum", ...D23, never: /\b(minimum|ideal|magic(al)?|target|recommended|optimal) word count\b|\bat least \d{3,} words\b/i },
  { id: 'd-keyword-domain', says: 'Keywords in the domain name or address help a site rank.', grade: 'D', topic: 'named', source: SG, quote: 'the keywords in the name of the domain (or URL path) alone have hardly any effect beyond appearing in breadcrumbs', ...D23, never: /exact[- ]match domain|keywords? in (the |your )?(domain|URL|address)[^.]{0,40}\b(rank|boost)/i },
  { id: 'd-heading-order', says: 'Headings out of order hurt a page in Google.', grade: 'D', topic: 'read', source: SG, quote: "from Google Search perspective, it doesn't matter if you're using them out of order", ...D23, never: /heading(s)? (out of order|order|hierarchy)[^.]{0,40}\b(rank|Google|SEO)\b/i },
  { id: 'd-eeat-factor', says: 'E-E-A-T is a ranking factor.', grade: 'D', topic: 'trusted', source: SG, quote: "Thinking E-E-A-T is a ranking factor No, it's not.", ...D23, never: /E-?E-?A-?T\W{1,3}(is )?(a )?(direct )?ranking (factor|signal)/i },
  { id: 'd-duplicate-penalty', says: 'Google penalises a site for duplicate content.', grade: 'D', topic: 'found', source: SG, quote: "If you have some content that's accessible under multiple URLs, it's fine; don't fret about it.", ...D23, never: /duplicate[- ]content penalt/i },
  { id: 'd-fresh-churn', says: 'Adding or deleting lots of pages makes a site look fresh to Google.', grade: 'D', topic: 'found', source: HC, quote: "because you believe it will help your search rankings overall by somehow making your site seem \"fresh?\" (No, it won't)", ...D23, never: /look(s)? fresh(er)? to Google|(update|change) (the )?(date|timestamp)[^.]{0,30}\bfresh/i },
  // ---- Shops, local, languages, moving and falling, pictures and video ------------------------------------------------
  ...SUBJECT_CLAIMS,
];

/**
 * Which claims each check's reason rests on, by "section:id". A check measured on the site itself (a status, a time,
 * a count) states what we saw; the claim is the reason it matters.
 */
export const CHECK_SOURCES: Record<string, string[]> = {
  'found:robots': ['g-robots-not-hiding', 'g-links-find-pages'],
  'found:noindex': ['g-noindex-needs-crawl', 'g-noindex-not-in-robots'],
  'found:sitemap': ['g-sitemap-discover'],
  'found:sitemap-health': ['g-sitemap-discover'],
  'found:sitemap-missing': ['g-sitemap-discover'],
  'found:sitemap-robots': ['g-sitemap-discover'],
  'found:canonical': ['g-one-address', 'g-redirect-signal'],
  'found:www': ['g-one-address', 'g-redirect-signal'],
  'found:https': ['g-no-https-to-http', 'g-one-address'],
  'found:mixed': ['g-no-https-to-http'],
  'found:titles': ['g-title-every-page', 'g-title-concise'],
  'found:descriptions': ['g-description-used', 'g-description-unique'],
  'found:speed': ['g-core-web-vitals'],
  'found:server-speed': ['g-crawl-slows'],
  'found:mobile': ['g-mobile'],
  'found:hreflang': ['g-hreflang'],
  'found:lang': ['w3c-lang-assistive', 'g-lang-from-words'],
  'found:soft-404': ['g-soft-404'],
  'found:broken-links': ['g-links-find-pages', 'g-404-normal'],
  'found:copies': ['g-no-mass-ai-pages', 'g-no-doorways'],
  'found:alts': ['g-alt-text'],
  'found:depth': ['g-links-find-pages'],
  'read:ai-robots': ['openai-searchbot', 'openai-user-not-search', 'anthropic-searchbot', 'perplexity-bot'],
  'read:gemini-app': ['g-extended-grounding', 'g-extended-not-search', 'g-training-line-gemini', 'g-robots-softer'],
  'read:ai-firewall': ['openai-searchbot', 'perplexity-bot'],
  'read:no-js': ['g-ssr'],
  'read:llms': ['g-ai-no-special-files'],
  'read:llms-true': ['llms-md-copy'],
  'read:org-schema': ['g-org-who', 'g-org-logo'],
  'read:authors': ['g-who-wrote'],
  'named:site-name': ['g-site-name'],
  'trusted:empty-words': ['g-people-first'],
  // Sourced 23 Dec 2026
  'found:reachable': ['g-5xx-ignored'],
  'found:h1': ['g-title-from-h1'],
  'read:answers': ['s-ai-match', 'ms-precise-words'],
  'read:definition': ['ms-precise-words'],
  'read:facts': ['geo-stats-quotes', 'geo-no-stuffing'],
  'read:page-schema': ['g-schema-understand', 's-ai-no-boxes'],
  'read:schema-valid': ['g-schema-test'],
  'read:twin': ['llms-md-copy'],
  'trusted:404-page': ['g-custom-404'],
  'trusted:contact': ['stanford-contact'],
  'trusted:five-seconds': ['nng-ten-seconds'],
  'trusted:fresh': ['stanford-updated'],
  'trusted:old-year': ['stanford-updated', 'g-hc-no-fake-dates'],
  'trusted:legal': ['apple-privacy-policy'],
  'trusted:one-button': ['hicks-law'],
  'trusted:open-form': ['gh-form-get-leak'],
  'trusted:people': ['g-about-page', 'stanford-people'],
  'trusted:proof': ['spiegel-five-reviews', 'ftc-no-fake-reviews'],
  'trusted:reading': ['nng-scan'],
  'trusted:share': ['fb-og-guess'],
  'named:name-in-title': ['g-title-site-name'],
  'named:name-known': ['g-autocomplete-real'],
  'named:name-plus': ['g-search-words'],
  'named:one-spelling': ['g-site-name-consistent'],
  'named:misspellings': ['g-spelling-corrected'],
  'named:spell-risk': ['g-spelling-corrected'],
  'named:collisions': ['g-site-name-unique'],
  'named:wikidata': ['wikidata-machines'],
  'named:typo-domains': ['ms-typosquatting'],
  'wanted:buying-words': ['g-search-words'],
  'wanted:category-words': ['g-search-words'],
  'wanted:coverage': ['g-search-words'],
  'wanted:questions': ['g-search-words'],
  'wanted:specialty': ['g-search-words'],
  'wanted:gsc': ['g-gsc-clicks'],
  'chosen:audience': ['dunford-positioning'],
  'chosen:compare-pages': ['g-reviews-compare'],
  'chosen:different': ['g-reviews-apart'],
  'chosen:features-as-pages': ['g-search-words'],
  'chosen:positioning': ['dunford-positioning'],
  'chosen:price-public': ['nng-show-price'],
  'chosen:rivals': ['dunford-alternatives'],
  'chosen:their-words': ['g-search-words'],
};

/**
 * Checks still waiting for a claim. This list may only get shorter: a new check needs a claim before it ships, and
 * the exam fails if this grows (WAITING_MOST in rulebook.test.ts).
 */
export const WAITING = [
  // Measured on the site's own name: still needs a page that says why the rank for your own name matters.
  'named:name-rank',
];

const byId = new Map(CLAIMS.map((c) => [c.id, c]));

export const claimOf = (id: string): Claim | undefined => byId.get(id);

/** The claim ids behind one check's reason: what an owner or their AI opens to see why. */
export const sourcesOf = (section: string, id: string): string[] => CHECK_SOURCES[`${section}:${id}`] ?? [];

/** A claim counts while it is in date. D claims never count as advice. */
export function counts(c: Claim, today = new Date().toISOString().slice(0, 10)): boolean {
  return c.grade !== 'D' && c.expires >= today;
}

// ---- reading a page for its quote ------------------------------------------------------------------------------------

/** A page's words: no tags, scripts or styles, entities decoded, quotes straightened, spaces squashed. */
export function pageWords(html: string): string {
  return html
    .replace(/<(script|style|noscript|svg|template)\b[^>]*>[\s\S]*?<\/\1>/gi, ' ')
    .replace(/<[^>]+>/g, ' ')
    .replace(/&nbsp;|&#160;/gi, ' ')
    .replace(/&amp;/gi, '&')
    .replace(/&lt;/gi, '<')
    .replace(/&gt;/gi, '>')
    .replace(/&quot;|&#34;/gi, '"')
    .replace(/&#39;|&#x27;|&apos;|&rsquo;|&lsquo;|[\u2018\u2019]/gi, "'")
    .replace(/&ldquo;|&rdquo;|[\u201c\u201d]/gi, '"')
    .replace(/&mdash;|&ndash;|&hellip;/gi, ' ')
    .replace(/&#x([0-9a-f]+);/gi, (_, n) => String.fromCharCode(parseInt(n, 16)))
    .replace(/&#(\d+);/g, (_, n) => String.fromCharCode(Number(n)))
    .replace(/\s+/g, ' ')
    .trim();
}

/** Letters and digits only, lower case: a quote still matches when a page changes a space, a comma or a curly quote. */
const loose = (s: string) => s.toLowerCase().replace(/[^a-z0-9]+/g, ' ').trim();

/** Is the claim's quote on the page? */
export function quoteOnPage(html: string, quote: string): boolean {
  const want = loose(quote);
  return want.length > 0 && loose(pageWords(html)).includes(want);
}
