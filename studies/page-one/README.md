# What stands on Google's page one?

Some searches ask a question. Others ask for a thing: "late fee calculator". We wanted to know, before anybody spends an
afternoon building one, how often Google answers such a search with things that work on their page, and what those pages
have in common.

Read on 26 December 2026. The numbers live in
[`pageone-counts.ts`](../../packages/engine/src/pageone-counts.ts); `ranktape tool` and the hosted RankTape use them.

## What we found

Of 220 searches, the first ten results of each. "Three or more" means at least three of the ten: a kind of page Google
clearly gives people for that search, not one stray result.

| The search says | Results that are tools | Three or more tools | Results that are templates | Three or more templates |
| --- | --- | --- | --- | --- |
| … calculator | 75% | 9 of 11 | 0% | 0 of 11 |
| … converter, heic to jpg | 58% | 8 of 11 | 0% | 0 of 11 |
| … generator, … maker | 58% | 9 of 11 | 0% | 0 of 11 |
| how to calculate … | 44% | 8 of 11 | 1% | 0 of 11 |
| … checker, … test | 37% | 5 of 11 | 0% | 0 of 11 |
| free …, … online | 18% | 2 of 11 | 0% | 0 of 11 |
| … app, … software | 8% | 2 of 11 | 2% | 0 of 11 |
| … cost, … price | 8% | 2 of 11 | 0% | 0 of 11 |
| … planner, … tracker | 5% | 1 of 11 | 25% | 4 of 11 |
| … template, … form | 2% | 0 of 11 | 45% | 9 of 11 |
| how, what, why, which, best, vs, ideas, examples, how much | 0 to 6% | 0 or 1 of 11 | 0 to 11% | 0 to 2 of 11 |
| none of these words | 0% | 0 of 11 | 0% | 0 of 11 |

"How to calculate …" is the surprise. It reads like a question for an article, and on 8 of 11 page ones at least three
results were calculators. For "how to calculate pregnancy from last period" it was eight of the ten.

**What the tools have in common.** We read the HTML of 314 of them, as it arrives, before any script has run:

| | |
| --- | --- |
| The tool is in the HTML itself | 239 of 314 |
| Words in front of it | 51 or fewer on half of them, 101 or fewer on three in four |
| No sign-in in front of it | 237 of 241 |
| The title says what it does | 237 of 254 |
| It leads on to the rest of the site | 217 of 239 |
| Every field has a name a screen reader can say | 109 of 214 |
| Says how the answer is worked out | 111 of 239 |
| Arrives with an example already filled in | 76 of 177 |
| Shows a worked example | 86 of 239 |

The first five are what nearly all of them do. The last four are what more than half, or nearly half, leave out: that is
where a small site can be the better page. The second number changes because a test only counts pages it can be made on.

**Small websites get in, and it isn't the tool that opens the door.** We looked up all 1,263 websites that stood on these
page ones in RankTape's list of 126 million, ordered by who links to them. YouTube, Reddit and other places where anybody
can post are left aside.

| Websites beyond the first 100,000 | |
| --- | --- |
| On page ones that ask for a tool (calculator, converter, generator, checker, how to calculate) | 47% (40 to 54%) |
| On all other page ones | 35% (31 to 39%) |
| Page ones with at least three of them: asking for a tool | 41 of 55 |
| Page ones with at least three of them: all others | 76 of 165 |

So these searches are more open to a small website. But beside the tools stood ordinary pages, and their websites were just
as small: 47% beyond the first 100,000 too. The search is what's easier, not the calculator.

## How it was done

1. **The searches are ones people type.** 62 everyday topics (invoice, mortgage, pregnancy, font…) with 24 openings and
   endings went into Google's search box, and its suggestions came back: 13,650 searches. English, two to nine words,
   nothing local or adult: 13,456.
2. **A draw, not a choice.** Each search was sorted by its own words into one of 20 signs
   ([`signOf`](../../packages/engine/src/pageone.ts)) and 11 of each were drawn by a random draw with a fixed start.
3. **Page one** was read from Google's Web tab, US English, on one day, through DataForSEO.
4. **What each result is** was told from its address and title alone, by plain rules
   ([`kindOf`](../../packages/engine/src/pageone.ts)). No AI, so the same ten results always read the same.
5. **How big a website is** came from its place in the public [Common Crawl](https://commoncrawl.org) web graph, looked up
   on 26 December 2026. The ranges in brackets hold in 95 of 100 redraws of the searches.

## How often the rules are right

We opened results in a browser and looked. After the first 150 the rules were mended. Then 120 others were drawn at
random and opened, and nothing was changed after seeing them. 109 of them let us in:

| The rules said | Opened | Right |
| --- | --- | --- |
| a tool | 39 | 38 |
| a template | 13 | 11 |
| something else | 57 | 54 were neither a tool nor a template |

So a page called a tool nearly always is one, and about one real tool in ten is missed. The counts above are, if
anything, a little low.

## What it can't tell you

- One day, one country, one language, and 11 searches for each sign. "9 of 11" is not "82% of all searches".
- The Web tab, not the main page: AI answers, maps and shopping boxes are left out.
- That tools stand there doesn't prove that being a tool is why. Many belong to old, strong websites.
- The rules read English words.

## Do it again

`count.ts` turns the folder with what was read into the numbers the engine carries. The folder is not here: the results
belong to who sold them, and the pages to who wrote them.

```
bun studies/page-one/count.ts <folder> 2026-12-26
```

The hosted RankTape keeps counting: every page one it reads for a website is added to its sign, as numbers only, without
the search or the website. Once a sign has 60 of them, they are used in place of this study.
