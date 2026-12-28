# Measuring what matters

Report clicks, sign-ups and money. Impressions only show that Google tried the page; they pay nothing.

## The numbers, in order of weight

1. **Revenue and sign-ups from search and AI answers.** With RankTape, every sale is tied to the visit that brought it.
2. **Clicks from searches that don't name the brand.** These are new people finding the site. Brand clicks show demand the owner already made elsewhere: keep an eye on them, but growth shows up in non-brand.
3. **Clicks per page,** for the pages that sell.
4. **Where pages rank** for searches people buy from, especially positions 4 to 15, where a better page can climb.
5. **Impressions:** an early sign that Google is trying a page for new searches. Never the result.

## Proving a change worked

1. Before shipping, write down one prediction with the owner: the measure, up or down, by how much, on which page, in 7, 14 or 28 days. With RankTape, `ship` with live: true and `predict` locks it, so it can't be edited afterwards.
2. Compare the same weekdays: 28 days after against the 28 before. One day proves nothing.
3. Check what else happened: a Google update, a launch, a holiday, a viral post. `ranktape week` says what Google is doing now, and `prove` names its ranking updates in the window. While one rolls out, judge nothing. Google: "We recommend waiting at least a full week after a core update completes before analyzing your site in Search Console."
4. Grade it at the date: right, wrong, or can't tell yet. Report the grade first, even when it's wrong.

After a drop, no quick fixes. Google: "Avoid doing 'quick fix' changes", and "Deleting content is a last resort."

Google: "Some changes might take effect in a few hours, others could take several months." So judge content changes over weeks, not days.

## Numbers that are not Google's

Domain Rating, Domain Authority and any "SEO score" are a tool's own opinion. Google: "Third-party tools don't have access to our internal ranking data." Use them to compare two websites, never as the goal. `ranktape domain <site>` gives an open one, worked out link by link from a public map, so you can see what each link does; it isn't Google's either.

A score made of links says nothing about whether anybody comes. On 27 websites that show their visitors to everybody, the one with the stronger links had fewer people in one pair of four (Measured, December 2026, `studies/links-and-people`). To say how a domain is doing, count: `ranktape dp <site>` gives Domain Performance, 10 × log10 of the people who came by themselves in 28 days (10 people are 10, 1,000 are 30, three points more is twice as many), and which way in moved it. It needs the owner's own numbers: a server log, a dashboard, or two counts they read out. Never estimate it for a website nobody here counts.

## Small numbers

Under a few hundred clicks a month, most week-to-week moves are noise. Say so, make fewer changes, and wait longer before judging. RankTape's results say "too few" when the change is smaller than the site's own quiet-week noise.
