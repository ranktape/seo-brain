# Does the website with the stronger links have more people?

A domain score made of links is read as if it said how a website does. Some websites show their visitors to everybody, so it can
be held against the truth.

**Three times in four, yes. One time in four, no.** Of 287 pairs of websites where one had at least twice as many people, the one
with the stronger links had fewer of them in 70 (24%).

| A website | Links to it | Strength of its links, of 100 | People in 28 days | [Domain Performance](../../docs/tools.md#is-your-domain-growing) |
| --- | --- | --- | --- | --- |
| a personal blog | 127 | 40.5 | 333 | 25.2 |
| a library’s book finder | 16 | 12.7 | 2,061 | 33.1 |

## How it was done

On 27 December 2026 we looked through public code on GitHub for websites that count with Plausible, and kept those whose owner
shows the numbers to everybody and whose address is a domain of their own: 27. People are the unique visitors of the 28 days
before. Strength is `ranktape domain`, from the public map of 126 million websites. `data.json` has all 27, without names: they
chose to show their numbers, not to stand in our table. `bun studies/links-and-people/count.ts` counts it again.

## What it can't say

Twenty-seven is few, and they are not everybody: people who put their code on GitHub and their visitors on show. Unique visitors
there include any who came through an ad. And it uses our own open strength. Ahrefs' DR is made of the same three things
(who links, how strong they are, how many others they link to), but we haven't held DR itself against these numbers.
