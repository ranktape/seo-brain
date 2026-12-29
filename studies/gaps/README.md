# What people type, and who has made the page

`ranktape gaps` answers two questions about a search: does anybody type it, and how many websites have made that page? Neither answer
comes from Google's own books, so we held both against things we could count.

## 1. Does the search box know what people search?

We asked an AI (Claude Haiku 5.5, 28 December 2026) for 25 "low-competition keywords that people really search for" for each of 20
products. It gave 505 different ones. Then we asked Google's search box about each, the way a person types it, and looked every one up
in Google's own monthly numbers for the United States.

| Google's box | keywords | with any searches | searches a month, together |
| --- | --- | --- | --- |
| names it before a letter is typed ("crm for") | 13 | 7 | 5,060 |
| names it at the first letter ("crm for d") | 69 | 28 | 3,410 |
| finishes it only when it is typed out | 77 | 16 | 1,440 |
| never finishes it | **346** | 6 | **80** |

So **448 of the 505 had no searches Google would put a number on**, and a free question to the box finds nearly all of those: what it never
finishes holds 80 of the 9,990 searches.

The other way round it works better than the AI. Of 788 searches the box itself named for the same products, 86 of 100 had searches
when it named them before a letter, and 58 of 100 at the first letter. Of the AI's own, 11 of 100 did.

The 505, each with what the box and the map say: [keywords.json](keywords.json). Do it again, with any model: [ask.ts](ask.ts).

## 2. Does the count say how crowded Google is?

We drew 108 searches the box had named, opened Google's first page for each (United States, desktop, 28 December 2026), and counted how
many of its first ten results are made for exactly that search: the product and the customer both stand in the title or the address.

| websites with that page | searches | made for it, of Google's first ten | three or fewer |
| --- | --- | --- | --- |
| 0–2 | 40 | 2.1 | 32 |
| 3–9 | 22 | 2.2 | 16 |
| 10–39 | 20 | 4.2 | 8 |
| 40 and more | 26 | 4.7 | 11 |

Under ten, a third of the searches (21 of 62) had no page made for them on Google's first page at all. Over ten, 6 of 46.


**A small number means about half the competition, not none.** In 14 of 62 searches with a small count, four or more of the first ten were made for
it all the same. Look at the page before you write.

## How the count is made

1. Common Crawl publishes the addresses of the pages it reads. We read all of December 2026 (CC-MAIN-2026-51): 2,362,232,526 of them.
2. We keep the last part of each English page's address as words, `/blog/best-crm-for-dentists`, and cut it to its roots. "Best", "free",
   "online", years and the order fall away. "Software", "app", "tool" and "platform" are one word. "Dental office", "dentists" and "dental
   practice" are one customer.
3. For each page we count websites, not addresses: a site with forty copies counts once.
4. Pages that three websites or more have made go into the file: 10.4 million, each as the first 33 bits of its hash and a step on a scale
   of sixteen. That is why the answer is "0–2", "3", "40+", and why the file is 24 MB.

Build it yourself, from the crawl to the file: [build.ts](build.ts). `RANKTAPE_MAP=your.map ranktape gaps …` uses yours.

## Where it goes wrong

- **It reads addresses, not pages.** A page at `/p?id=81` that is made for your search isn't counted. A page whose address has more words than your
  search is another page to it.
- **No crawl sees every page.** Common Crawl reads a few billion a month, small sites less often than big ones.
- **English only**, and short searches: up to four words that carry meaning, or five when it says what for whom. Longer ones aren't counted, because
  hardly any address has all their words.
- **Once in about eight hundred questions** the hash of your search meets another one's. Then the count is too high.
- **The box says that people type, not how many.** It differs by country (`--country IN`), and it is Google's to change.
- The monthly numbers are Google's, rounded, and it calls anything under about ten a month nothing. We bought them, so we print sums, not the
  list. Twenty products and one small model are a sample, not every AI.
