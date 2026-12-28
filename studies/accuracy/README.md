# Is the test right?

A test that says "fix this" and is wrong wastes your afternoon, and you stop reading it. So on 28 December 2026 we took
websites the test had never seen, ran `ranktape test`, and opened every page it complained about to see whether it was so.

| Round | Websites | Things it told them to fix | Right |
|---|---|---|---|
| 1 | 12 | 24 | 16 (67%) |
| 2 | 12 | 17 | 12 (71%) |
| 3 | 9 new | 14 | 10 (71%) |
| 4 | 12 | 8 | 7 (88%) |
| 5 | 11 new, small products by one or a few people | 10 | 9 (90%) |

After each round the cause of every mistake was fixed, and the page that showed it became a test. Then the next round had
new websites, so no round was graded on answers we already knew.

It also says less now: from two things a website to fewer than one. A tip we can't be sure of is left out.

## What it got wrong

- **"Pocket Base"**: our own reader put a space between two coloured halves of a name (PocketBase), and then said the name was
  written in two ways.
- **"You have no privacy page"**: it was there, on an address no link we read led to. Now it knocks on the usual doors first.
- **"This page is a second copy"**: `sse-vs-websockets` was taken for a page about a rival. It explains two techniques.
- **"Your tag pages hide from search"**: they do, on purpose, and they should.
- **"Ghost, from $8.99"**: that was ghost.app, another company. It now goes by what your own page says about them.
- **"Intercom costs $0.99"**: that is what one answer of its robot costs. On 24 real price pages the reader now names the
  price a person would name on 23. On betterstack.com, a card with 162 amounts, it doesn't.

## What this doesn't say

- We looked for claims that are wrong, not for problems it missed. Nobody knows that second number yet.
- 56 websites and 73 claims are a small sample. With 9 of 10 right, the true share could well be anywhere from 60 to 98%.
- One of us judged, by opening the pages.

Found a wrong one? [Tell us the address](https://github.com/ranktape/seo-brain/issues). It becomes a test.

## Do it again

```sh
npx ranktape test https://a-website-you-know.com
```

Open each page it names, and count. The tests are in `packages/engine/src/keptout.test.ts`, `aged.test.ts`, `price.test.ts` and
`rivals.test.ts`.
