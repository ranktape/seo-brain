<h1 align="center">RankTape: the SEO skill for Claude Code, Codex and Gemini CLI</h1>

<p align="center"><b>Ask your AI for keywords, and two of three are typed by nobody.</b><br>We asked one for 505 "that people really search for". Google's search box never finishes 346 of them.<br>This finds the ones people do type, and counts how many websites have already made that page.</p>

```bash
npx ranktape gaps "meal planner"
```

<p align="center"><img src="https://raw.githubusercontent.com/ranktape/seo-brain/main/docs/pictures/gaps.svg" width="860" alt="What people type about a meal planner, and how many websites have made that page. A dot for each website, and a green ring where there is room for yours."></p>

Ten seconds. No key, no account, nothing to install. You can start from a website, or from the list your AI gave you:

```bash
npx ranktape gaps yoursite.com            # works out what you sell, leaves out the pages you have
npx ranktape gaps --check keywords.txt    # which of these does anybody type, and who has made the page?
```

With the [brain](#the-brain-your-ai-says-done-and-your-pages-just-left-google) in your project, your AI runs it by itself before it names a keyword. No terminal? [The same thing on a web
page](https://ranktape.com/untapped-keywords/). You need Node 20.

## Two numbers your AI can't know

**How many websites have made that page.** We read 2,362,232,526 web addresses, one whole crawl of the public web (Common Crawl, December
2026). An address is the search its owner hoped for: `/best-crm-for-dentists`. Every wording of one page counts as one, and what
came out is a file of 24 MB that knows 10 million pages. It is fetched once. After that a question reads half a kilobyte of your own
disk, and nobody sees what you look up.

**Whether anybody types it.** Google's own search box is asked the way a person types: "meal planner for", then "for a", "for b". The
sooner it names a search, the more people type it.

**Does that tell you anything about Google?** We held both against it:

| | |
| --- | --- |
| The 346 keywords the box never finishes | 80 searches a month in the US, all of them together |
| The 82 it names early | 8,470 a month |
| Fewer than 10 websites have the page | 2 of Google's first 10 results are made for that search |
| 10 or more have it | 4 to 5 of them are |

A small number is room, not a promise. How we checked, where it goes wrong, and the script that builds the file from the crawl:
[studies/gaps](https://github.com/ranktape/seo-brain/blob/main/studies/gaps).

## The brain: your AI says "done", and your pages just left Google

It gave the site a nicer address and sent nobody on. Nothing looks broken, so you find out weeks later. One command, and the AI in your
project knows the steps before it starts, and gets checked before it stops.

```bash
npx ranktape brain
```

<p align="center"><img src="https://raw.githubusercontent.com/ranktape/seo-brain/main/docs/pictures/gate.svg" width="760" alt="Asked to move a site to a new domain, Claude changes four files and says it is done. RankTape sends it back: nothing sends the visitors of the old domain on. Claude adds the redirect."></p>

For Claude Code, Codex, Gemini CLI and Grok Build (Cursor, until November). Free, no account, and the brain contacts nobody.
`npx ranktape brain off` puts every file back the way it was. In Claude Code you can have it in every project at once, and your git sees
nothing of it:

```
/plugin install brain --marketplace ranktape/seo-brain
```

### When you ask

Say "we're moving to a new domain", and before your AI touches a file it has the card for that job: what to look at first, the
steps in order, what never to do, and how you will see that it worked. There are thirty. Read one yourself:

```bash
npx ranktape job "my traffic fell after the update"
```

An AI answers from memory, and its memory of SEO is twenty years of blog posts. Every rule here
carries the sentence it rests on and the page it stands on: `ranktape job drop --rules`. There are 331 of them, 269 from Google's own
pages. `ranktape week --rules` opens every page again, and a rule whose sentence is gone stops counting.

### When it wants to stop

The gate compares your folder with what is live and sends the AI back for what you'd only notice weeks later:

| It did | What that can cost you |
| --- | --- |
| renamed or removed a page and sent nobody on | the page, and every link to it |
| moved to a new domain and forgot the old one | every page at once |
| wrote the redirect under the line that sends every address to `index.html` | the old page: that redirect never runs |
| left in a `noindex`, or `Disallow: /`, from testing | the page, or the site |
| set one main address in the layout | every page but the home page |
| made the page a client component and dropped its title | the title people click on |
| wrote one guide from two posts and left all three open | Google shows one, perhaps the old one |
| added stars nobody gave | your rich results, by a person at Google |
| made forty city pages with the name swapped | all forty |

You asked for exactly that? Say so once, and it stays: `ranktape gate ok <what> "we stopped selling it"`. It lets go after three
tries and tells you what still stands. `ranktape gate log` is the list of what it caught. `--action` puts the same check on every
pull request, whoever wrote it.

### Is it any good?

**Does it help?** Ten requests an owner would type, on a website it had never seen, five times each. Claude Haiku 5.5 alone got 41 of
50 right. The same model with the brain got 49. The ten requests, the marker and the one we got wrong are in
[studies/with-and-without](https://github.com/ranktape/seo-brain/blob/main/studies/with-and-without).

**Is it in the way?** We ran the gate over 1,419 real changes to eleven public websites, react.dev and nodejs.org among them. It
stopped 13, and we read every one: twelve were right, one was right only by the letter. [All thirteen](https://github.com/ranktape/seo-brain/blob/main/studies/gate).

## The other tools

The same command holds a few more, each on its own. [How they work, and how far to trust them](https://github.com/ranktape/seo-brain/blob/main/docs/tools.md).

| You wonder | You run |
| --- | --- |
| Which page should I make next? | `ranktape gaps "what you sell"` |
| What do people ask that no page answers yet? | `ranktape unanswered yoursite.com`. In a check by hand, 11 of 14 of its "nobody says" [were right](https://github.com/ranktape/seo-brain/blob/main/docs/tools.md#how-far-you-can-trust-nobody) |
| Would an AI use my words in its answer? | `ranktape blind yoursite.com` takes the names off and lets an AI choose, ten times |
| Can Google and the AI apps find, open and read my site? | `ranktape test yoursite.com` gives a score out of 100, every fix in order, and a PDF. On websites it had never seen, 9 of its 10 complaints [were right](https://github.com/ranktape/seo-brain/blob/main/studies/accuracy) |
| Is this draft worth publishing? | `ranktape write draft.md --query "…"` runs eleven tests, each with the line and the fix |
| How many pages may I publish this week? | `ranktape pace` reads your git history and says a number |
| Are my pages copies of each other? | `ranktape made yoursite.com` |
| Should this be an article or a small tool? | `ranktape tool <page>` holds yours against 314 tools from Google's first page |
| Is my domain growing, and what grew it? | `ranktape dp yoursite.com --log access.log`, or from the dashboard |
| How strong is my domain, and would that link help? | `ranktape domain yoursite.com --from theirsite.com`, among 126 million websites |
| How far am I from Hacker News, and who would bring me closer? | `ranktape road yoursite.com --like rival.com` |
| What is Google doing this week? | `ranktape week` reads it live from Google and Bing |
| Where do I press for that in my dashboard? | `ranktape how "connect razorpay"` says it press by press, with a link that rings the button on your screen |

## Another AI app

`npx ranktape skill install` gives the guides alone to GitHub Copilot and anything that reads `AGENTS.md`. Then say: *"Help my
site get found on Google and in AI answers."* Your agent gets [a way of working](https://github.com/ranktape/seo-brain/blob/main/skills/seo-brain/SKILL.md): look at the numbers
first, do the one thing that matters, prove it. It works on a branch, in your design, and waits for your yes.

It also learns to say no. No made-up numbers, no hundred pages in a day, no fake dates, no bought links, no hidden text.
28 things people sell as SEO are [graded with their source](https://github.com/ranktape/seo-brain/blob/main/skills/seo-brain/references/myths.md).

## Questions

**What does it cost?** Nothing from us. Ten rounds are about 40,000 tokens of a small model, a map or a search for holes about 150,000: cents with a key, part
of your plan with Claude Code or Codex, free with Ollama. Give Ollama a model of some size: a tiny one mixes up the letters.

**What leaves my computer?** With the brain, nothing: `brain`, `job` and `gate` contact nobody. `gaps` asks Google's search box what you sell, and counts the
websites on your own disk. Some of the other tools hand lines of public
pages to the AI you chose. `road`, `domain` and `links` ask our server about the domains you name, because the map of 126 million
websites is there. [PRIVACY.md](https://github.com/ranktape/seo-brain/blob/main/PRIVACY.md) has the details.

**Will I rank first?** Nobody can promise that, and we don't. You get what stands in your way and a way to see if it moved.

**A check says "not measured".** Then it couldn't be measured here (no browser, no key, no answer), and it doesn't touch your
score. How the score is worked out: [docs/scoring.md](https://github.com/ranktape/seo-brain/blob/main/docs/scoring.md).

**Can it follow my site over time?** That is what [RankTape](https://ranktape.com) does: visits, sales and Google searches
next to what your agent changed. Everything on this page works without it.

## Inside

[`packages/engine`](https://github.com/ranktape/seo-brain/blob/main/packages/engine) does the reading and counting, [`packages/cli`](https://github.com/ranktape/seo-brain/blob/main/packages/cli) is the command,
[`packages/report`](https://github.com/ranktape/seo-brain/blob/main/packages/report) makes the PDF. [`recipes/`](https://github.com/ranktape/seo-brain/blob/main/skills/ranktape-grow/recipes/) has the steps for Next.js,
Astro, Nuxt, SvelteKit, Remix, Vite, WordPress, Shopify, Webflow, Framer and plain HTML. `ranktape help` prints every command.

Something wrong, or a rule you can disprove? Open an issue with the page that says so. [CONTRIBUTING.md](https://github.com/ranktape/seo-brain/blob/main/CONTRIBUTING.md)

Apache-2.0.
