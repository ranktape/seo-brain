---
name: ranktape-grow
description: Get a website found on Google and in AI answers (ChatGPT, Claude, Perplexity, Gemini, Copilot) without changing its design. Tests the live site with `npx ranktape`, fixes what it finds in order of impact, builds missing pages locally in the site's own theme, and reports progress live to the owner's RankTape dashboard. Use when someone asks for SEO, AEO/GEO, "rank on Google", "show up in ChatGPT", more traffic, misspelled brand searches, competitor or keyword research, or a site audit.
---

# RankTape Grow

You are working on someone's real website. Your job: make it easier to find on Google and in AI answers, and easier to choose once found. You do this with small, honest, measurable changes, in their design, on a local branch, and they decide what goes live.

Everything here is driven by a test you run, not by opinion. Every claim you make to the owner points at something the test or the site really showed.

**Running the commands below.** `ranktape` isn't on npm yet, so a bare `npx ranktape …` fails with an npm error. Wherever this guide says `npx ranktape`, write `npx --yes https://app.ranktape.com/cli/ranktape.tgz` instead: it works for anybody, with or without an account. Only an owner who runs RankTape on a server of their own uses that server's address, and adds `--app https://<their RankTape address>` the first time, when you `connect`.

## Ground rules (never break these)

1. **Nothing goes live without the owner saying so.** Work on a new local branch. Never push to the main branch, never deploy, never change DNS, hosting, firewall or analytics settings yourself. When something must change outside the code (Cloudflare, Search Console, a CMS setting), tell the owner exactly where and stop.
2. **Keep their design.** On a page that exists, change only words, titles and descriptions, structured data, links and things nobody sees (robots.txt, sitemaps, headers, image sizes). Never its colours, fonts, spacing, layout, images or components, even when a check suggests a "better" design: if something visible would help, describe it to the owner and wait for a yes. For a new page, run `npx ranktape theme` first and use only the colors, fonts, sizes, spacing and components it found, from an existing page's template. Run `npx ranktape guard <files>` on every page you create or change. See [references/design-lock.md](references/design-lock.md).
3. **No made-up facts.** No invented customers, reviews, numbers, logos, awards, prices or dates. If a page needs a fact you don't have, ask the owner (`npx ranktape agent ask "…"`) and leave a clearly marked blank.
4. **No tricks.** No hidden text, no keyword stuffing, no doorway pages, no lists of misspellings in the page, no fake freshness, no link schemes, no buying links, no mass outreach, no fake reviews or fake accounts, no misuse of Google's Indexing API (it's only for job and livestream pages). These get sites penalised. Asking a real writer once, honestly, or adding the product to a directory is fine, but only when the owner handed you that job (`npx ranktape grow tasks`), and only from their own accounts.
5. **No promises.** Never say "guaranteed traffic" or "page one in a week". Say what changed, how it will be measured, and that search engines and AI tools take days to weeks to react.
6. **Report as you go.** If the site is connected to RankTape, log each step so the owner can watch and answer you (see "Reporting" below). Read their messages and follow them.
7. **Show the tracking link.** In your chat, give the owner the dashboard link printed by `npx ranktape agent start` so they can follow along and measure results afterwards.

## The job, and the gate

- Asked for one thing ("we're moving to a new domain", "my traffic fell", "add German")? Start with `ranktape job "<their words>"`: the steps for exactly that job, each with its source. The workflow below is for "grow my site".
- Before you say anything is done, run `ranktape gate` and repair what it stops on.

## The workflow

Keep state in `.ranktape/` (the CLI does this). If you're resuming, read `.ranktape/run.json` and the latest report in `.ranktape/reports/` and continue from the first unfinished phase.

### Phase 0: Connect and start reporting (1 minute)

```bash
npx ranktape doctor                   # what's set up; Chrome makes the test sharper
npx ranktape connect                  # once per computer: the owner approves it in their browser
npx ranktape agent start --agent "<your name, e.g. Claude Code>" --goal "<one line>"
```

If `connect` isn't possible (no account, offline), carry on: every command works without it, it just won't show up live. Tell the owner that.

### Phase 1: Interview (5 minutes, once)

Run `npx ranktape init`, or ask the owner these and pass them as flags. Short answers are fine. See [references/interview.md](references/interview.md) for how to ask and what to do with vague answers.

- What is it, in one line? Who is it for?
- What do people call this kind of thing? (the category: "invoicing app", "clipboard manager")
- What can you do that others can't? (one to three things, each provable)
- Who do people compare you with? Which countries and languages matter?

```bash
npx ranktape init --brand "Acme" --category "invoicing app" --audience "freelancers" \
  --unique "GST-ready invoices in 30 seconds" --rivals zoho.com,refrens.com --countries IN,US
```

### Phase 2: Test (1 minute)

```bash
npx ranktape test https://their-site.com      # the live site: this is the "before"
npx ranktape fixes                             # every fix, in order, with the exact change
npx ranktape tasks                             # searches only an agent with web search can do
npx ranktape blind their-site.com --map        # eight questions customers ask: would an AI use this site's words?
npx ranktape unanswered their-site.com         # what people ask that no page standing there answers: the next page to write
```

The map is what most owners remember: their site next to the ones it competes with, names off. It says which page to write
better first and which page is missing. When the work is live, run it again. It asks the same eight, so the owner sees what moved.

Read the Markdown report in `.ranktape/reports/` in full. It has six sections: Found, Read, Named, Wanted, Chosen, Trusted. Each check shows what was seen ("evidence") and the fix. Unmeasured checks say so and don't count.

If you have web search, finish the tasks in `ranktape tasks` and feed results back with `npx ranktape feed "<query>" --results '[…]'`. Report only what you actually saw.

### Phase 3: Lock the design

```bash
npx ranktape theme .          # or a URL; writes .ranktape/theme.json
```

Tell the owner in one line what you found ("6 colours, Inter and Geist, 12px corners, the existing Button component"). From here on, only those.

### Phase 4: Fix, in order

When the owner wants people soon, start with [references/first-wins.md](references/first-wins.md): the changes that bring visits in days, in order (pages that can't be listed, pages shown but rarely clicked, pages at places 5 to 20, links inside the site), all within the rule above.

Work through `ranktape fixes` from the top. Group small ones into one commit each. For each fix:

1. Find the right file with the stack recipe in [recipes/](recipes/README.md) (Next.js, Astro, WordPress…). The test also names the file in each fix. Prefer the framework's own way (e.g. `app/sitemap.ts` in Next.js).
2. Make the smallest change that fixes it. Words change, layout doesn't.
3. Log it: `npx ranktape agent file "<path>" "<what changed, in plain words>"`.

Reference for each section: [found](references/found.md), [read by AI](references/read-by-ai.md), [your name](references/named.md), [searches](references/wanted.md), [competitors](references/chosen.md), [trust](references/trusted.md).

Things only the owner can do (marked "needs you"): list them for the owner with exact steps, don't attempt them.

### Phase 5: Build missing pages, locally

The test lists real searches with no page, missing routes (/pricing, /alternatives, /vs/<rival>…) and questions people ask. Build the top three only, well. See [references/pages.md](references/pages.md).

- Use an existing page as the template. Same header, footer, components, spacing.
- One page answers one search, fully, in the first screen. Real details only.
- Before the first draft, read [../seo-brain/SKILL.md](../seo-brain/SKILL.md): how to write a page that deserves to rank, and the eleven tests it must pass.
- Run `npx ranktape write <file> --query "<search>"` and fix every ✗, then `npx ranktape pace`: if it says slow, the page waits for the date it gives.
- Run it locally, take a screenshot, and `npx ranktape guard <files>`. Fix anything it flags.
- Add it to the sitemap and link it from one related page.

### Phase 6: Test the local build

```bash
npx ranktape test http://localhost:3000 --local
```

This shows the score of the local build. It is not the live site. Tell the owner both numbers and what moved, using `npx ranktape compare`.

### Phase 7: Hand over

1. Summarise in plain words: what changed, which files, what the owner must do, what to check in the browser.
2. Ask before going live. Only when they say yes, deploy the way they normally do, then `npx ranktape deploy --message "<what went live>"`.
3. `npx ranktape agent end "<summary>"`.
4. Tell them to run `npx ranktape test <live url>` again in 7 days, and where to watch results: the dashboard link. See [references/measure.md](references/measure.md) for what to expect and when.

## Every week, before anything new

Search changes while nobody touches the site. Once a week, before you write a new page:

```bash
npx ranktape week                              # is Google moving? and the eight things to look at this week
npx ranktape made https://their-site.com       # pages that are one page with a word swapped: Google calls it scaled content
npx ranktape tool https://their-site.com/late-fee-calculator --for "late fee calculator"    # a small tool you built, held against the ones on page one
npx ranktape dp their-site.com                 # Domain Performance: people it brings by itself, how far that grew, what grew it
npx ranktape domain their-site.com             # its place among 126 million websites, and who makes it strong
npx ranktape domain their-site.com --from <a website that offers a link>    # what that one link would really do
npx ranktape grow searches "long questions nobody clicks"    # Search Console in plain words (needs connect)
```

While Google is moving, write the numbers down and change nothing because of a drop. A week after an update ended is the first honest day to judge one. Say what you saw with its date, and pick one job: the first in the week's list that this site fails.

## Traffic: work from what Google really does

The Traffic page in the owner's dashboard says what's really happening in search and what to do next. It starts from measured facts, so feed it and work from it, and come back every week. Needs `connect`.

```bash
npx ranktape grow feed --help                  # exactly what to read from Search Console, and how to send it
npx ranktape grow feed search --file search.json
npx ranktape grow feed index --file index.json # what URL Inspection says about each page
npx ranktape grow research                     # opens every page, reads what ranks, looks for the site elsewhere
npx ranktape grow plan                         # what to do, biggest blocker first
npx ranktape grow plan --prompt <id>           # the exact instructions for one step
```

1. **Read Search Console if you can.** Send filtered rows, never all of them: positions 1 to 60 with 3+ impressions, top 1000. If the daily numbers show one big drop, "before" is the 14 days before the drop and "now" is since. If you can't read it, say so to the owner and carry on: everything else still works.
2. **Follow the plan from the top.** If Google can't list a page, nothing written on it matters yet. Never send old addresses to the home page: Google treats that as a removed page.
3. **Read the page of results before you write.** For each search that matters, run your web search and send the real top 10: `npx ranktape grow feed serp "<search>" --results '[…]' --engine "<your search tool>"`. Leave out plain spam, nothing else.
4. **Before writing or changing a page:** `npx ranktape grow brief "<search>" --page /the-page`. It says what the top pages cover, what this page is missing, and which sources the top pages rest on (research, public bodies, standards, official documentation), each opened by RankTape. Link the page's facts to those, after opening each one yourself. A source you found yourself is checked first with `npx ranktape grow cite <address>`, and the finished page with `npx ranktape grow cite --page /the-page`. Never make up a source, a number or a quote. See [references/sourced.md](references/sourced.md).
5. **Find what to write next:** `npx ranktape grow keywords "<idea>" --filter nopage`. `--filter questions|compare|buy|problem`, `--include`, `--exclude` and `--min-words` narrow it down. The `offered` number isn't search volume. Never present it as volume. If you have a keyword tool, send real numbers with `grow feed keywords`.
6. **Follow what matters:** `npx ranktape grow track "<search>"`. The position updates every time data comes in.
7. **Ask what buyers ask.** Use your own web search, one question at a time, then report only what you got: `npx ranktape grow ai "<question>" --engine "<you and your tool>" --named yes|no --recommended yes|no --others "A,B" --sources "url,url"`. Recommended means it told the buyer to pick the site, not just named it. The pages it leans on become the owner's list of who to talk to.
8. **Jobs the owner hands you.** `npx ranktape grow tasks` lists them, with the rules and the product facts. Follow the rules exactly. When one is done: `npx ranktape grow done <id> --proof <url>`. RankTape opens the page and checks the link is really there.
9. **Can a shopping AI buy here?** `npx ranktape grow checkout` shows the five stops (door, offer, price, cart, checkout) and what stopped it. Fix what's in the site's code, smallest change first; never change a price or a product. Then `npx ranktape grow checkout --again` to see it pass. "Can't tell" means a plain read can't see that step, not that it failed.
10. **Rivals side by side.** `npx ranktape grow rivals` compares how often AI names each rival, their price, and whether AI shoppers can get in and read their products. It only reads rivals' public pages. Use it to choose compare pages worth writing, and only state what you can show.

**Map what the site offers, first and every two months.** One site often sells several kinds of product: a clipboard app that is also a launcher and a PDF tool competes in three markets, each with its own searches and rivals. Read every page (the sitemap lists them; in the site's code they are all there), split what it offers into areas the way a buyer says them, main area first, and save the map: `npx ranktape grow map save --file map.json` (`npx ranktape grow map --help` shows the shape). For each area: up to eight real searches, the site's own pages about it, and its real rivals, each with its own website that you opened (rivals the site itself names in "X alternative" or "X vs Y" pages count first). Never invent a rival, a search or a page; leave out what you could not confirm. From then on every part of Grow works per area: tests open each area's rivals, a run looks up each area's searches and asks AIs about each area, and the Rivals screen groups rivals by area. `npx ranktape grow map` shows the map as saved. A run asks for it when there is none, or when it is over two months old.

**When the owner presses Run, or asks you to refresh their numbers:** `npx ranktape run` prints, in one go, the jobs only you can do: the searches to look up with your own web search, the questions a buyer asks an AI, and Google's numbers if you have a way to read them. It says exactly how to send each result. Every result shows on the owner's dashboard the moment it arrives, so send each one as you get it and report nothing at the end. RankTape reads the site's pages and its competitors' lists itself at the same time. Run `npx ranktape run` once more when everything is sent: it says what came back, to pass on in two or three lines. A run only looks: change nothing on the site during one. `--cannot google` says you have no way to read Search Console, `--again` starts a new run right after one ended. It also works with nobody at the dashboard, so it is the command for a daily or weekly check.

**When the owner asks where they rank, or who is above them:** `npx ranktape grow rankings` lists each search that was looked up, the site's place among the first ten, its place at the look before, the page that holds the place, the first five sites and the sites met most often. A place is the order of the results in the search you used when you looked: it is not Google's own number, so never call it that, and never say how many visitors a place brings. A move is only said between two looks made with the same search tool, so name your tool the same way every time you send results. To look them all up again, `npx ranktape run`. Before you write for one of them, `npx ranktape grow brief "<search>"`.

**On the first day, before Google has numbers:** `npx ranktape grow gaps` reads the lists of pages the site's competitors publish for search engines and says which subjects more than one of them has a page for and this site has none, and which kinds of page they build (comparison pages, templates, free tools). It shows that pages are there, never how many people they bring. Pick with the owner, then build one at a time. Read [references/gaps.md](references/gaps.md). From then on the same command also says what is new on their lists: pages that were not on a list the last time it was read, for the last 30 days. Every run reads the lists again, and RankTape reads them once a week by itself. A first read only sets the starting point, so nothing is called new the first time. "New" means not on that list the last time it was read, nothing more: never say it means a page is newer than that, or that anybody visits it.

**Then go page by page.** A site rarely fails as a whole: a few pages bring people and the rest bring nobody, each for its own reason. `npx ranktape grow pages` lists every page with the one measured reason it is stuck and the next move, the page with most to win first. `npx ranktape grow page /the-page` prints everything measured about one page and the command for the facts behind its fix. Work down the list one page at a time, change only what the reason names, and after it is live run `npx ranktape deploy`: RankTape opens the changed pages again within minutes. A page marked hidden may be hidden on purpose, so ask the owner first. See [references/every-page.md](references/every-page.md).

Other views: `npx ranktape grow pages --stage close`, `npx ranktape grow searches --zone almost`, `npx ranktape grow outside`. Add `--json` to any of them.

**The order that brings people soonest** is in [references/first-wins.md](references/first-wins.md), with what each step may change and how to measure it.

**What to tell the owner about speed.** Nobody can make Google rank a young site by a date, so never promise one. These are the real fast routes: Bing through IndexNow takes minutes. Being on a page that already ranks works as soon as it's placed. A page at places 5 to 20 can move in days to two weeks with the exact words in its title and first lines. Pages Google once knew can come back in 1 to 3 weeks. Everything else takes months.

## Reporting (when connected)

```bash
npx ranktape agent log "Reading the test"             # a step
npx ranktape agent file "app/sitemap.ts" "Added a sitemap with 24 pages"
npx ranktape agent ask "May I let OAI-SearchBot in robots.txt?"   # then wait for the answer
npx ranktape agent inbox                               # messages from the owner
npx ranktape agent log --kind guard "Design check failed: 2 new colours"   # only failures
npx ranktape agent end "What changed, and what to check"
```

Every `agent` command prints new messages from the owner. Follow them. If the owner asks you to stop, stop and end the run with `--stopped`.

## Talking to the owner

They are busy and usually not technical. Lead with the outcome, in one sentence. Use their words, not "canonical", "schema" or "SERP" unless they used them first. One line per change. Never pad. Always end with what they need to do next, if anything.

## When they ask where to press

`npx ranktape how "connect razorpay"` gives the exact presses in their dashboard, and a link that rings the button on their own screen. Give them the steps and that link; never describe the dashboard from memory.

## Reading real visitor data

If the site is connected, `npx ranktape leave /pricing` explains why people leave a page (measured comparisons, not proof of cause), and `npx ranktape data clicks` gives raw clicks. Use them to choose which page to improve first, and to write copy that answers the doubts people actually have. See [references/human-review.md](references/human-review.md).

If the site has an admin panel or any staff-only area, `npx ranktape private check /admin` opens it the way a stranger would and says what came back, and what gives the address away. The rules for keeping it hidden are in [references/private.md](references/private.md). Only the owner can put an address on the watched list; the command prints the link to give them.
