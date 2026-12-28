# Tools: when to build one instead of writing

Some searches are not a question. They are a wish for a thing: "late fee calculator", "heic to jpg", "invoice template". An article has no place there, however good it is.

## Look before you build

Search for it and open the first ten results. Build only when:

- **at least three of the ten are the thing itself**: a tool that works on its page, or a template people can take; and
- **no single website holds four of them.** Then people look for that website, not for a tool like it.

If the ten are articles, lists or shops, say so and stop. That answer saves the owner an afternoon.

What we counted on 26 December 2026 (*Measured*: 220 searches, US English; `studies/page-one` in the RankTape repo): at least three tools stood on 9 of 11 "… calculator" page ones, 9 of 11 "… generator", 8 of 11 "… converter", 5 of 11 "… checker". The surprise is "how to calculate …": it reads like a question, and calculators stood there on 8 of 11. "What is", "best", "ideas" and "examples": none. "… template": templates on 9 of 11, tools on none.

Google counts it as content. Its page on helpful content names "Built-in functionality such as calculators, online tools, games, or search functionality" as part of a page's main content.

Ahrefs, on why it matters more now: "AI Overviews can describe how to convert a file or calculate a margin, but it can't hand the user the working converter or the interactive calculator." So a tool should keep its visitors where articles lose theirs (*Bet*: nobody has measured it well yet).

## Build the smallest one that helps

1. **One wish, one page.** All the ways of saying it go on the same page. Never a second page with a word swapped, and never a second website for the same thing: Google lists "multiple websites with slight variations to the URL and home page" among its examples of doorway abuse.
2. **On a page Google already shows for it,** when there is one within the first thirty places. Above the text.
3. **At most four fields.** The answer on the page at once. No sign-up, no e-mail address: 237 of the 241 we could test ask for neither.
4. **In the HTML itself,** heading, fields and words. A page that arrives empty shows nothing to a bot that runs no scripts.
5. **Near the top.** Half of them have 51 words or fewer in front of the tool, three in four have 101 or fewer.
6. **A title that says what it does and for what:** "Late Fee Calculator", not "Acme tools".

## Be better where they are weak

About half of the tools on page one, or more, leave each of these out. Each is a small job:

- every field has a label (109 of 214 do);
- it arrives with a real example in it, so the answer already stands there (76 of 177);
- one worked example in words: what goes in, what comes out (86 of 239);
- two sentences on how it is worked out, with the page the rule comes from (111 of 239).

If a wrong answer could cost somebody money or harm them (tax, law, health, safety), take the rule from the official source, put its name and date on the page, and say who should check it before it goes live.

## Check it

Work out five cases by hand, with a zero, a very big number and a wrong entry among them. Then:

`ranktape tool <its address> --for "late fee calculator"`

It runs the ten tests above on the page's HTML. Every ✗ is something the tools on page one have and this page lacks. Every ○ is a chance to be better than them.

Then link to it from two or three pages people already visit, and give it six weeks before you judge it (*Bet*: Google finds, reads and tries out a new page over weeks).

## What doesn't work

- **Splitting it over several domains.** Every link you earn then helps only one of them, and "creating multiple sites with the intent of hiding the scaled nature of the content" is on Google's list of spam.
- **Fifty tools at once.** The same pace holds as for articles: `ranktape pace`.
- **A tool nobody typed.** No searches, no wish.
