# Read, but not quoted

An AI that searches the web opens about ten pages for a question and quotes about half of them. The other half it had in
front of it, and left out. What did the quoted ones have that the others didn't?

We took 563 questions that real people asked, the pages the AI had in front of it for each, and which of those its answer
pointed at: 2,210 quoted pages and 1,923 left out. Then we compared them **inside the same question**: take one of each,
and ask which of the two has more of something. If that something doesn't matter, it's a coin: 50%.

## What we found

| The quoted page has … | How often, out of 100 pairs |
| --- | --- |
| a better place in the AI's own list | 62.8 ±2.3 |
| the question's words in a heading | 53.5 ±1.9 |
| the question's words together in one passage | 53.3 ±2.1 |
| more links to other websites | 52.1 ±2.2 |
| a table | 51.9 ±1.5 |
| the question's words in its title | 51.8 ±1.8 |
| a list | 51.7 ±1.5 |
| a price or a percentage | 51.3 ±1.6 |
| the current year near the top | 51.2 ±1.3 |
| more links | 51.1 ±2.3 |
| more numbers | 50.8 ±2.4 |
| a date in its code | 50.7 ±1.5 |
| a question-and-answer block (FAQ) | 50.6 ±1.1 |
| more words | 50.4 ±2.4 |
| more headings | 50.1 ±2.2 |
| a title like "10 best …" | 49.2 ±0.8 |
| its best passage in the first fifth of the page | 48.6 ±1.7 |

**You can't get quoted by decorating a page.** Among pages an AI already has in its hands, FAQ blocks, dates in the code,
length and the number of headings are a coin. What helps a little is saying what was asked, in one place, under a heading
that says so. What helps most is being found high up, and that is ordinary SEO.

**A page doesn't have to work without JavaScript to be quoted here.** Pages with no words before their scripts run were
quoted 46% of the time, the others 54%. That is this AI, which has its own way of reading pages. Others open them the way
they arrive.

**Linking out is a coin, or a hair better.** Links to other websites, in the page's own words and without social buttons:
the quoted page had more of them in 52.1 of 100 pairs, ±2.2. Asked another way, whether a page has three such links or more,
it is 52.3 ±1.7. (Counted on 31 December 2026, on the same saved pages. "More links" above counts every full address on the
page, the menu and its own pages too.)

## So we tried it instead of guessing

If no single thing on the page tells you, let an AI try the pages. For 80 of the questions we took the few lines of each
page that speak to the question, took the names off, shuffled them, and had **another company's AI** write the answer.
Twice each, in two orders. We didn't tell it where the pages stood or which had been quoted.

| | |
| --- | --- |
| It gave more of its answer to a page that had really been quoted than to one left out | 64.1 of 100 pairs, ±5.0 |
| The same, for the page that was quoted most | 68.2 ±6.9 |
| The page it used most had really been quoted | 60 of 80 questions. By chance: 44 |
| For comparison: the pages' places alone | 63.6 ±5.8 |

It says as much as knowing every page's place, and it never saw the places. That is `ranktape blind`, and it runs on your
page with an AI you already have. It asks ten times, not twice.

This fits what others found the other way round. [What Gets Cited](https://arxiv.org/abs/2605.25517) (Vishwakarma, Kumar
and Jamidar, SIGIR 2026) changed one thing at a time in made-up pairs of pages, 252,000 trials on six AIs: being on the
subject, a price, a recent date and place decide it, and layout does next to nothing. Testing pages in a small answer
engine goes back to [GEO](https://arxiv.org/abs/2311.09735) (Aggarwal et al., KDD 2024).

## How it was done

1. **The questions** come from [Search Arena](https://huggingface.co/datasets/lmarena-ai/search-arena-24k), where people
   asked two AIs at once and the pages each one had were kept. Only Perplexity's models list pages they had and didn't
   quote, so it is Perplexity's answers from 18 March to 9 May 2025. `answers.sql`
2. **600 of them, drawn by lot**, of 3 to 30 words, with at least two quoted pages and two left out. `drawn.txt` holds
   which ones, so you get the same. `questions.ts`
3. **Each page was opened once**, on 26 December 2026, robots.txt first, one at a time from a website, never again after a
   refusal. 4,275 had words in their HTML. `read.ts`
4. **Counted with the engine's own code**, the same that cuts your page into passages. `count.ts`. The numbers are from the
   engine as it was that day. Today's reads 23 of the 4,275 pages as too short to count, and moves no number by more than 0.5.
5. **The blind rounds** with Claude Haiku 5.5, no tools, no memory. `taste.ts`

± is where 95 of 100 such studies would land. The numbers are in [`counts.json`](counts.json).

## What it can't tell you

- **The pages are 19 months older than the answers.** Some were changed in between. That blurs everything here towards 50,
  the blind test too.
- One company's AI, in spring 2025, in English. Google's AI answers and ChatGPT were not measured here.
- "Quoted" is what the answer pointed at. An AI can use a page and not say so.
- 64 of 100 is better than a coin and far from certain. Read ten rounds as a strong hint, not a promise.
- These are pages the AI had already found. If it never finds yours, no words on it will help: see `ranktape test`.

## Do it again

Neither the questions' answers nor the pages are here: they belong to who wrote them.

```
clickhouse local -q "$(cat answers.sql)" > <folder>/answers.jsonl
bun questions.ts <folder>
bun read.ts <folder> 600
bun count.ts <folder>
bun taste.ts <folder> 80 1 && bun taste.ts <folder> 80 2 && bun taste.ts <folder> --count
```
