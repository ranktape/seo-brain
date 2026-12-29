# The other tools

Each works alone, without the brain and without an account. `npx ranktape help` prints every command.

## What people type, and who has made the page

```bash
npx ranktape gaps "meal planner"
npx ranktape gaps yoursite.com
npx ranktape gaps --check keywords.txt
```

Two questions, and an AI knows the answer to neither:

1. **Does anybody type it?** Google's search box is asked the way a person types: "meal planner for", then "for a", "for b"… The
   sooner it names a search, the more people type it.
2. **How many websites have made that page?** Counted in the addresses of one whole crawl of the public web, 2.36 billion of them.
   "Best CRM for dentists", "dental-practice-crm" and "crm-software-for-dentist" are one page, so they are counted together.

The count lives in one file of 24 MB: 10 million pages that three websites or more have made, kept as pieces of a hash. It is
fetched once, and each question reads half a kilobyte of it. Nothing you look up in it leaves your computer.

`--check` takes a list, from an AI or a tool, and sorts it: room, crowded, typed by nobody. `--picture` draws it. `--has "dentists,
vets"` leaves out customers you have a page for; with a website it finds them itself. `--country IN` asks as somebody in India
would. `--json` is for your AI.

How far to trust it: [studies/gaps](../studies/gaps).

## Find the question nobody has answered

It takes what people type about your trade, opens the pages that stand there, reads them line by line, and shows you what none of
them says. Be the page that does.

```bash
npx ranktape unanswered yoursite.com
```

<p align="center"><img src="pictures/unanswered.svg" width="760" alt="How to track AI citations. Nine pages stand there. The asker needs six things, and one of them nobody says: how long after publishing a page starts getting cited."></p>

A real one, from 27 December 2026. Nine pages explain how to track AI citations. None of the nine says how long it takes until a
new page gets cited. A keyword tool calls this search hard, because strong websites stand there. It counts their links. It
never opened the pages.

You need Node 20 and one AI you already have: Claude Code, Codex, or a key. No account with us. About two minutes.

### Write the page

```bash
npx ranktape answer 1
```

It asks you for what only you know: a price, a number, what happened with a customer. **If you have nothing to add, it won't
write the page.** One that says what the others say has no reason to rank.

With your facts it writes, and throws away any number or name you didn't give it. Then it takes all names off, sets your page among
the ones that stand there, and lets an AI answer the question six times. Used less than theirs? It reads why, and writes again.

### Tell the people who left it out

```bash
npx ranktape links 1 --page https://yoursite.com/your-new-page
```

Every page that writes about this and leaves out your fact has a reason to link to you: its readers are missing it. You get those
pages, the sentence where it belongs, a first mail with the fact in it, and what one link from each would do for your domain:

| One link to a website nobody links to yet | brings it to |
| --- | --- |
| from hubspot.com, which links to 31,560 websites | #6,090,179 |
| from stape.io, much smaller, which links to 503 | **#3,682,689** |

A website shares its strength among everybody it links to, so the famous one is often the weaker link. Ahrefs says the same
of [its Domain Rating](https://ahrefs.com/blog/domain-rating/). Ours is an open sum on the public map of 126 million websites:
`ranktape domain yoursite.com --from stape.io` does it for any two. We don't send your mails, and nothing here buys or swaps a link.

### How far you can trust "nobody"

It writes down what the asker needs before it opens a page, or the pages would decide that. An answer counts only when its words are
really on the page: they are looked up, letter by letter. What nobody seems to say is looked for a second time, five times as deep.

We opened the pages behind 14 of its "nobody says" and searched them by hand. Eleven were right, two could be argued, one was
wrong, and the second look goes deeper since. It can't see a page that didn't open, so it names those and counts the hole
smaller. The pages are the ones a web search gives your AI. With a free `SERPER_API_KEY` they are Google's.

## How far are you from Hacker News?

Links are roads. This finds the shortest one from Hacker News, Wikipedia or any website to yours, through 1.5 billion links.

```bash
npx ranktape road yoursite.com --like rival.com
```

```
  2 links from Hacker News to openstatus.dev

  ○  Hacker News
  │
  ○  hono.dev        #8,012
  │
  ●  openstatus.dev
```

Then it names who would bring you closer: websites that Hacker News links to, that link to your rivals and not to you, each with
the chance of it, learned from 116 real products. For a clipboard app for the Mac it said macstories.net, mjtsai.com and
macrumors.com. No account. Every step can be looked up.

## Is your domain growing?

```bash
npx ranktape dp yoursite.com --log access.log
```

**Domain Performance (DP)** is how many people your domain brings by itself in 28 days, as one number anybody can check:

| People | 10 | 100 | 1,000 | 10,000 | a million | everybody on Earth |
| --- | --- | --- | --- | --- | --- | --- |
| **DP** | 10 | 20 | 30 | 40 | 60 | 99 |

`DP = 10 × log10(people)`. Three points more is twice as many people, for a website born last month as for a giant. When it
moves, it says what moved it: search, AI, links and posts, or people who typed your name. Those points add up to the whole.

A score made of links tells what others did for a domain. Whether anybody comes is another matter: on
[27 websites that show their visitors to everybody](../studies/links-and-people), the one with the stronger links had fewer people
in one pair of four. Ads are left out, so DP can't be bought. And it is counted, never guessed: from your server's log, read on
your computer, from two numbers you have (`--people 1200 --before 800`), or every day on a RankTape dashboard.

## Would an AI use your words?

```bash
npx ranktape blind yoursite.com
```

Take the name off your page, set it among the pages that answer the same question, and let an AI choose. Ten times. Half a minute.

<p align="center"><img src="pictures/blind-test.svg" width="720" alt="Ten blind rounds for the question why is my lovable site not on google. Our page was used in 4 of 10 rounds, and in 10 of 10 with a new answer of sixty words."></p>

That is our own page. An AI had it in hand ten times and used it four times. `--rewrite` told us what readers wanted and
only we could say: how long Google takes, and what to do about a sitemap. So we wrote sixty words, tried them with
`--with new.md` before anybody saw them, and the page was used every time. A third of the answer came from it.
[Watch the rounds](https://ranktape.com/ai-citations/)

This one works with Gemini CLI and Ollama too.

### The whole site at once

```bash
npx ranktape blind yoursite.com --map
```

<p align="center"><img src="pictures/blind-map.svg" width="760" alt="A map of ranktape.com: eight questions, three rounds each. An AI used our words every time for seven of them, and never for the eighth."></p>

It reads your site, works out eight questions people ask before they know your name, finds the page of yours that should
answer each, and plays three rounds for every one. About a minute. The picture is ours, on 26 December 2026: seven won, one
lost. It ends with the one thing to do first.

Run it again next week: the same questions, the same pages beside yours, and it says whether what moved is more than luck.
The questions come from your own pages, so it can't ask about what you never wrote. Give it your own with `--questions file.txt`.

### What happens in those ten rounds

1. It reads your page and works out what your next customer types. Or you say it: `ranktape blind yoursite.com/pricing "how much does a wedding photographer cost"`.
2. It finds the pages that answer the same thing and keeps the few lines of each that speak to the question.
3. Names off. Yours becomes `[name]`, so does everybody else's. Nobody is picked for being famous.
4. An AI writes the answer from those lines, with no tools and no memory. Then again, in a new order, until each page has stood in each place.
5. It counts whose lines were used, shows you the line that kept winning, and says what yours was missing.

Add `--rewrite` for a new paragraph and a second ten rounds. A number or a name that isn't on your page gets the paragraph
thrown away. If the new one is no better, it says so and you keep the old one.

### Does it tell the truth?

We checked it against answers a real AI had already given. 80 questions people asked Perplexity, the pages it had in front
of it for each, and which of them it quoted. The blind test saw only the lines, never the places.

| | |
| --- | --- |
| The page that won the blind test had really been quoted | **60 of 80**, by chance 44 |
| Between a quoted page and one that was left out, it leaned to the quoted one | 64 of 100 pairs, ±5 |

Better than a coin, far from a promise, and as good as knowing where every page stood. On 563 questions we also counted
the usual advice. FAQ blocks, dates in the code, more words, more headings: pages the AI quoted had them no more often
than pages it read and left out. [The whole study](../studies/read-not-quoted/), with its limits and the code to do it again.

It tests words an AI already has in front of it. If nothing finds your page, start here instead:

```bash
npx ranktape test yoursite.com
```
