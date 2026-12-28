---
name: ranktape-page
description: Write or improve one page of the user's website so people find it on Google and in AI answers, and check it before it goes live. Use for "write a page for…", "improve this page", "will this rank?".
---

# One page, done properly

**Is it a page at all?** When the search asks for a thing that works, like "late fee calculator" or "how to calculate a late fee", call `what_to_build` first. Google often shows tools there, and one small tool is then the better answer.

1. **Before writing:** `draft` with the search the page is for. It gives what the pages on top cover, the questions they answer, what this page is missing, and sources worth linking. If it asks for search results first, tell the user what is missing.
2. **Write the answer first.** The first sentence answers the search. One heading for each question people really ask. Take facts from the user or from a source you opened, and link it. Never invent a number, a customer or a review.
3. **Check it:** `check_writing` with the draft. Fix every line it names, then run it again until it passes.
4. **Before it replaces an old page:** `ship` says what the old one brings in today, and whether it is safe to change.
5. **The user decides.** Nothing goes live without their yes. When it is live, `ship` with `live: true` starts the count, and `prove` reads the result at 7, 14 and 28 days.

Say how sure you are. Nobody can promise a place on Google.
