# Showing up in AI answers

ChatGPT, Claude, Perplexity, Gemini and Google's AI Overviews and AI Mode answer a question by searching, reading pages, and citing a few of them. Three things decide whether a site is in the answer: the app can fetch it, its own search brings it back, and somebody has named it.

## The two questions to keep apart

- **Is my page cited?** Only a page the app's own search brought back can be. "Every page ChatGPT cites is one its own search retrieved" ([158,099 answers, 468,037 citations, October 2026](https://arxiv.org/abs/2610.15033)).
- **Is my brand named?** That can happen with no link at all, when the model knows you, or when a page it reads names you.

A site can win one and lose the other. Measure both.

## What gets a page cited

The same study compared pages of the *same* website, which takes away the effect of big names:

| On the page | Across websites | Inside one website |
| --- | --- | --- |
| Title and paragraphs answer the question in its own words | helps | **still helps** (about 14 to 16% more citations) |
| A box marked FAQ, schema, a summary box, page speed | looks helpful | **no gain** |

Two more studies, done in other ways, say the same. In [252,000 trials on six AIs](https://arxiv.org/abs/2605.25517) with one difference between two pages, being on the subject, a stated price, a recent date and being listed first decided it, and "formatting-only edits have little impact". And in [563 real Perplexity questions](https://ranktape.com/ai-citations/), the pages it quoted had FAQ blocks, dates in the code, headings and length no more often than the ones it had read and left out.

So: put the question's own words in the title, answer it in the first paragraph under the heading, and name your subject in that sentence so it still makes sense when quoted alone. Don't build boxes for robots. Google agrees: "You don't need to write in a specific way just for generative AI search."

## Try the words before you publish them

No single thing on a page tells you whether it will be used, so test it: `ranktape blind <page> "<question>"`. It takes the few lines of your page that speak to the question, sets them among the lines of the pages that answer the same thing, takes the names off, shuffles, and has an AI write the answer ten times. On 80 real questions the page it used most had really been quoted by Perplexity in 60. By chance it would be 44.

1. Read what it kept using from the winner, and what it saw of yours.
2. If a fact is missing (it says which), ask the owner for it. Never fill it in yourself.
3. `--rewrite`, or write it yourself and run `--with draft.md`.
4. Keep the new words only if they win more of the answer, by more than luck. If they don't, keep the old ones and say so.
5. Then `ranktape write` on the whole page. A paragraph that wins here still has to be true, and worth reading.

It tests words an AI already has in front of it. If its search never brings your page back, work on that first.

## What gets a small brand named

- **A page of somebody else that names you.** In a market of small vendors it raised the odds of ChatGPT naming one about 40 times, and Gemini 18 times ([the study's niche market](https://arxiv.org/html/2610.15033)). Comparison pages, directories people really read, reviews, a newsletter in your field.
- **Being met at all.** When ChatGPT's search met neither the brand nor its site, it named the brand 2.8% of the time. With the brand's own page cited: 49% ([34,960 answers, September 2026](https://arxiv.org/abs/2609.23162)).
- **Mentions more than links.** Across 75,000 brands, mentions on the web went with Google AI Overviews three times as closely as backlinks did (0.664 against 0.218, a correlation). [Ahrefs](https://ahrefs.com/blog/ai-overview-brand-correlation/)

Never plant them. Google: "seeking inauthentic 'mentions' across the web isn't as helpful as it might seem". Ask real writers, once, from the owner's own account.

## ChatGPT is not Google

97% of the pages ChatGPT fetched in that study weren't in Google's first 50 for the same searches. A good place on Google doesn't carry over, so look at each app by itself. Google's own AI answers do start from pages that already rank.

## Doors to keep open

- `OAI-SearchBot` and `PerplexityBot` decide whether you can be in ChatGPT's search and Perplexity's results. Let them in.
- `GPTBot` is training only: keeping it out is a fair choice and costs no answers.
- `Google-Extended` is training **and** answers in the Gemini app: keeping it out takes the site out of those answers, not out of Google Search ([Google](https://developers.google.com/crawling/docs/google-extended)). Cloudflare can add that line by itself. Two lines in the site's own file, `User-agent: Google-Extended` and `Allow: /`, win over it.
- `__usage_ai-training` is a shared line that says no to training by all AI companies at once. Google [plans to read it](https://developers.google.com/search/blog/2026/10/ai-training-control) in early 2027, and will take a no there as a no to Google-Extended too, unless that is named.
- `ChatGPT-User` and `Perplexity-User` come when a person asks for a page. Keeping them out doesn't take you out of search.
- Google shows a site in its AI answers only while its switch in Search Console is on.

## What to ignore

- **llms.txt for Google.** "Google Search itself doesn't use them." Keep one for other tools if you like.
- **Special schema for AI.** "There's no special schema.org markup you need to add."
- **Chopping pages into chunks.** "There's no requirement to break your content into tiny pieces."

## Measure it

- **Ask the same question again.** Two answers to one question on the same day shared 15% of the pages they cited. One answer is a coin toss; a week of them, app by app, is a number. With RankTape: `week` and Grow → AI answers.
- **Visits.** chatgpt.com, perplexity.ai, gemini.google.com and claude.ai show as referrers, but not always. For people in the UK, Google adds `googsrc=ai-uk` to clicks from its AI answers. RankTape reads all of these.
- **Google's own count.** Since 18 May 2026 Search Console has the clicks AI Overviews and AI Mode gave each page. They are inside the web totals already, and Google doesn't say which searches.
- **A crawler's read** proves a page was fetched, not that an answer changed (`seen_it` with RankTape).
