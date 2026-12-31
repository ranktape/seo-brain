# Writing pages that deserve to rank

Every test below runs in `ranktape write <page>`. It prints the line, the reason and the fix. Run it after every draft and again after every fix. A page goes live only when nothing is marked ✗.

## 1. Answer first

The first sentence under the title, and under every question heading, is the answer.

- Bad: "When it comes to building a website, there are many factors to consider."
- Good: "A basic website costs $500 to $3,000 in 2026."

A question that asks for a number (cost, price, how long, how many) gets a number in its first sentence. Google's rater guidelines (5.2.2): put "the most helpful and essential MC near the top of the page so that visitors can immediately access it". MC is the page's main content. Filler placed ahead of the answer is rated Low.

## 2. Sentence rhythm

Mix short sentences with long ones. Ten sentences of thirteen words each read like a machine reading a list.

- Bad: "The tool saves time. The tool exports data. The tool has an API. The tool costs nine dollars."
- Good: "It broke. We spent three nights tracing the bug through the payment code and two old cron jobs nobody remembered. The cause? A time zone."

This is for readers, not for detectors. Studies disagree on whether rhythm tells AI text apart, and Google doesn't measure it. The test reports the spread of sentence lengths, and flags a run of six or more sentences of about the same length.

## 3. Something new (information gain)

Ask: if this page vanished tomorrow, what would the internet lose? If the answer is "nothing", the page has no reason to rank.

Things only this site can add:

- what you tested, measured, paid or saw, with numbers ("we moved 1,200 contacts in 40 minutes and lost 3 notes");
- your own data: prices, usage, survey answers, support tickets;
- a mistake you made and what it cost;
- a photo, a screenshot, a table nobody else has;
- a clear call that others are too careful to make.

**Ask before you write.** The owner has most of this and won't think to say it. One question at a time, in their language:

1. What did you try, count or measure about this yourself?
2. What do most people get wrong about it?
3. When did it last go wrong, for you or a customer, and what fixed it?
4. What does it really cost, in money or hours, and what makes it cost more?
5. Who should not buy it, and what do you tell them?
6. What does a new customer ask first, in their words?

A general answer ("it depends", "quality matters") gets one more question: "When did that last happen?" Keep their words. Never fill in an answer for them, and leave the part out if they don't know.

Google asks: "Does the content provide original information, reporting, research, or analysis?" and "Are you mainly summarizing what others have to say without adding much value?" Give `--rivals` the pages that rank today: the test marks every paragraph that is mostly already on them, and lists the facts that appear only on yours.

## 4. Varied openings

Read only the first sentence of every paragraph, one after another. If they open the same way ("Additionally," "Moreover," "In today's", "When it comes to"), so does the reader's patience.

- Bad: three paragraphs that start with "Additionally,".
- Good: a question, then a number, then a name, then a short verdict.

The test flags stock openers, and any first word that starts three or more paragraphs and at least 30% of them (Bet: our setting).

## 5. The swap test

Replace the subject with another: Miami with Denver, your product with a rival's. Any sentence that stays true says nothing about this subject.

- Fails: "Miami offers a lot of opportunities for professionals."
- Passes: "Miami-Dade's minimum wage is $15.69 since September 2025."

Give `--subject` the city, product or person. Without it, the test still flags a page where fewer than one sentence in five carries a concrete detail (a number, a name, a quote, a source).

## 6. Say it shorter

If 30 words can say it in 15, use 15. The test lists wordy phrases with their short form, and any sentence over 40 words.

| Wordy | Short |
| --- | --- |
| "in order to" | "to" |
| "due to the fact that" | "because" |
| "has the ability to" | "can" |
| "it is important to note that" | cut it |
| "a wide range of" | "many" |
| "at this point in time" | "now" |

## 7. Make a real call

A page that helps someone choose must say what to pick, why, and what would change the answer.

- Bad: "There are many great CRMs. It depends on your needs."
- Good: "Pick Folk if you have under 500 contacts, because it imports Gmail in one click. Switch to HubSpot once you need email sequences."

On any page, more than about four hedges in a hundred words ("may", "might", "could", "potentially", "generally") reads as a writer afraid to commit. Say when it is true instead.

## 8. Facts with sources

Every percentage, multiple ("3x"), large number or "studies show" links its source, or comes from the owner's own data, or is cut. The page's own prices and counts ("Pro costs $9", "3 plans") are facts the owner gave you and need no link.

Google: "It is critical to manually factcheck and review all AI-generated content for accuracy and trustworthiness before publishing." The rater guidelines (5.2.3) rate pages that "mislead people in milder ways" Low, such as "clearly exaggerated claims". One invented statistic on a page is enough.

## 9. Honest dates

Change the year in a title only when the content changed this year. Give `--before` the live version: if the year moved and 80% of the sentences are the same, the test fails (Bet: our setting). Without `--before`, a year in the title that nothing on the page backs up fails too.

Google asks: "Are you changing the date of pages to make them seem fresh when the content has not substantially changed?"

## 10. Sections stand alone

AI answers quote a passage without the heading above it. Google's AI Mode sends a question out as many related searches (query fan-out) and pulls passages for each. So:

- a section's first sentence names its subject ("Folk is the easiest to set up", not "It is the easiest to set up");
- no stretch longer than about 350 words goes without a heading;
- headings say what the section answers.

## 11. Machine phrases

Cut phrases readers now take as machine-made: "delve", "tapestry", "in today's fast-paced", "digital landscape", "unlock the power", "seamless", "game-changer", "it's important to note", "a testament to". One is a slip. Several, and the reader stops trusting the page.

## Before you call a page done

- [ ] `ranktape write` shows no ✗.
- [ ] Every fact is something you checked, with its source.
- [ ] The page says something the ranking pages don't.
- [ ] `ranktape pace` allows it to go live today.
- [ ] The owner has read it and said yes.
