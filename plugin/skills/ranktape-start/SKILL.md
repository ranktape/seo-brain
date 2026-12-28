---
name: ranktape-start
description: Set RankTape up for the user's own website and show them their first real number. Use right after RankTape is installed, or for "set up RankTape", "connect my website", "are my visits being counted?".
---

# Set RankTape up

The user wants to see their website's numbers, not a manual. One step at a time, and stop when it works.

1. Call `list_sites`. No website yet? Ask for its address, then `add_site`.
2. Call `get_setup_status`. It knows what is missing.
   - **The line isn't on the site, and you have its code open:** add the line `how_to_install` gives, once, in the file it names. Show what you changed. Publish only if the user asks.
   - **You don't have the code:** give the user the line and the one place it goes, from the same answer.
   - **A security header blocks it:** say which address to allow.
3. When the line is live, give the user `test_visit.url` to open once. Call `get_setup_status` again: it says when the visit arrived.
4. Then say one true thing about the site from `get_overview`. A new site has no visits yet, and that is fine: say so.

**Sales.** If the site sells something, `connect_payment` gives a link where the user connects their payment company, signed in. Never ask for a key, a password or a secret.

**If you may only look,** RankTape says so. Tell the user they can connect again and choose "View and create".
