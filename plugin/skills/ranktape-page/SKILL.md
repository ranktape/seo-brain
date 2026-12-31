---
name: ranktape-page
description: Write or improve one page of the user's website so people find it on Google and in AI answers, and check it before it goes live. Use for "write a page for…", "improve this page", "will this rank?".
---

# One page, done properly

**Is it a page at all?** When the search asks for a thing that works, like "late fee calculator" or "how to calculate a late fee", call `what_to_build` first. Google often shows tools there, and one small tool is then the better answer.

1. **Ask before you write:** `interview` with the search the page is for. It has questions only the user can answer, each with the number of their website it stands on. One at a time, in their own words. A general answer gets one more: "When did that last happen?" `save_answers` keeps them for every later page. Never fill one in yourself. If they are in a hurry, ask only the first two.
2. **Then the brief:** `draft` gives what the pages on top cover, the questions they answer, what this page is missing, sources worth linking, and what the user has said before. If it asks for search results first, tell the user what is missing.
3. **Write the answer first.** The first sentence answers the search. One heading for each question people really ask. What the user told you is the part no other page has: put it high. Other facts come from a source you opened, with a link. Never invent a number, a customer or a review.
4. **Check it:** `check_writing` with the draft. Fix every line it names, then run it again until it passes.
5. **Before it replaces an old page:** `ship` says what the old one brings in today, and whether it is safe to change.
6. **The user decides.** Nothing goes live without their yes. When it is live, `ship` with `live: true` starts the count, and `prove` reads the result at 7, 14 and 28 days.

Say how sure you are. Nobody can promise a place on Google.
