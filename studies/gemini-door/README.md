# Who shuts the Gemini app out, and do they mean to?

Many websites keep `Google-Extended` out in their robots.txt to say no to AI training. That name does a second job. Google also uses it to
decide whether the Gemini app may answer from your pages: [its own page](https://developers.google.com/crawling/docs/google-extended) calls
it training "and grounding". Google Search isn't touched.

So we read the robots.txt of every website shown on Hacker News from 1 to 30 December 2026.

| Of 2,953 websites that answered | |
| --- | --- |
| keep the Gemini app out by name | **152** (5 in 100) |
| of those, let Google, Bing, ChatGPT's, Claude's and Perplexity's search in | 136 |
| of those, had the line in the block Cloudflare writes | 110 |
| already use the shared line about AI training | 5 |

**136 of the 152 let every other AI search in**, so the one door they keep shut may not be shut on purpose.

## If it's you

Open `yoursite.com/robots.txt` and look for `Google-Extended`. To be in the Gemini app's answers, add this to your own file:

```
User-agent: Google-Extended
Allow: /
```

It wins over the lines Cloudflare puts above it, because [Google follows the softer rule](https://developers.google.com/crawling/docs/robots-txt/robots-txt-spec)
when two disagree. It also lets Google train on your pages. Both sides of that are your choice.

In 2027 this gets easier to miss. Google [plans to read one shared line](https://developers.google.com/search/blog/2026/10/ai-training-control),
`__usage_ai-training`, that says no to training by every AI company at once. A no there will count as a no to `Google-Extended` too, unless you
name it yourself. `ranktape test yoursite.com` looks at all three.

## How it was done

`bun studies/gemini-door/count.ts 2026-12-01 2026-12-30` does it again: every "Show HN" of those days from Hacker News' own search, without
pages on somebody else's website (GitHub, app stores, videos), and one request to each for its robots.txt as it stood on 31 December 2026.
3,014 websites, 2,953 answered. "Keeps out" means a group that names `Google-Extended` and shuts the home page. We opened the files of one
day's six by hand, and all six were read right. The numbers are in [counts.json](counts.json), without names.

## What it can't say

Whether the owner meant it: nobody asked them. And these are new websites by people who write code, so a shop or a newspaper may look different.
