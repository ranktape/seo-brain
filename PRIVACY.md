# What each command contacts

`ranktape test` runs on your computer. It contacts:

- **The site you test**: its pages (up to `--pages`, default 30), robots.txt, sitemaps, and the home page once as each AI and search crawler (to check firewalls). It introduces itself as `RankTapeTest/1.0`; if the site refuses that, it retries once as a normal browser.
- **Search-box suggestions** from Google, Bing and DuckDuckGo, for your name, its likely misspellings, your category and keywords. These are the same public endpoints a browser's search box uses, called slowly and cached. Skip with `--no-search`.
- **Competitor sites** found or named, to read their home and pricing pages.
- **Wikidata**, to see if your name has a public entry.
- **DNS**, to see whether lookalike domains are registered.
- **Optional services, only with your key**: Google PageSpeed (`PAGESPEED_API_KEY`), Serper (`SERPER_API_KEY`), Brave Search (`BRAVE_API_KEY`).

`ranktape gaps` asks Google's search box about the thing you name ("meal planner for a", "for b" …), as your browser does when you type. The count of websites is read on your computer, from a file of 24 MB that is fetched once from our releases on GitHub: which searches you look up in it is told to nobody. With a website instead of words it reads that site's home page and sitemap.

`ranktape blind` contacts your page, the pages it is compared with, and the AI you chose (`--ai`, or the first one it finds: Claude Code, Codex, Gemini CLI, Ollama on this computer, or your key). That AI gets the question and a few lines of each page, with the sites' names taken off, and with no tools and no files. Without `--against` or a search key it also asks that AI to search the web for the question. With `--map` it reads up to 60 pages of your site, and that AI sees their titles and first lines to work out the questions. In a folder connected to RankTape the count goes to your dashboard: the question, the pages, how often each was used and the line used most (`--no-publish` stops it).

`ranktape unanswered` reads up to 60 pages of your site, asks Google's search box what people type around your subjects (`--about` or `--questions` choose them), and opens the pages a web search gives for each question. The AI you chose sees your pages' titles and first lines, the questions, and lines of all those pages. `ranktape answer` sends that AI your site's lines about one question and the facts you wrote down for it, and opens the same pages again. `ranktape links` does the same and asks RankTape's free address (`/api/strength`) what one link would do: it gets your domain and the other website's, nothing else, and keeps neither. Everything they write stays in `.ranktape/reports/`, and no mail is ever sent. In a folder connected to RankTape, what `unanswered` found goes to your dashboard: the questions, the pages and the lines that answer (`--no-publish` stops it).

`ranktape job` and `ranktape gate` contact nobody. They read the files and the git history in this folder. After `ranktape brain` (or `ranktape gate install`) your AI app starts them by itself: `job` reads your request to find the card that fits, on this computer, and keeps only the card's name; `gate` looks at what changed when your AI wants to stop. Neither sends, stores or logs what you wrote. The file your AI app runs is `.ranktape/hook.mjs`, thirty lines you can read. It starts the copy of this program in `~/.ranktape/cli/`; a computer that has no copy yet fetches it once with `npx`. `ranktape brain off` takes all of it out.

`ranktape dp --log` reads the log file you name on this computer and sends nothing: no address in it leaves the machine, and none is written down. `ranktape dp` without a log asks the dashboard this folder is connected to.

`ranktape road`, `ranktape domain` and `ranktape links` ask our server, app.ranktape.com, because the map of 126 million websites and their links is too big to
send you. They send the names of the domains you ask about, and nothing from your files. No key and no account.

`ranktape week` reads Google's and Bing's own news and status pages.

Nothing else is sent to RankTape unless you run `ranktape connect` and then publish (publishing happens automatically after a test once a site is connected; use `--no-publish` to stop it). What is sent is the report itself: the same JSON written to `.ranktape/reports/`.

Your connection key is stored in `~/.ranktape/config.json` with permissions only you can read. `ranktape disconnect` removes it.
