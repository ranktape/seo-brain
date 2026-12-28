# Building pages locally, in their theme

1. Pick the template: the existing page most like the one you're building.
2. Copy its structure, not its words. Keep the header, footer, wrappers and components.
3. Write the content:
   - First screen: the answer to the search, in one or two sentences, then the proof.
   - Then details people need to act: steps, prices, limits, examples, screenshots from the real product.
   - A clear next step using their existing button.
   - Real facts only. Mark anything you need from the owner as `[ASK: …]` and ask with `npx ranktape agent ask`.
   - A fact that isn't about the owner's product is linked, in the sentence, to where it comes from. Start with the sources `npx ranktape grow brief` lists, and open each one first. See [sourced.md](sourced.md).
4. Metadata: unique title, description, canonical, and JSON-LD only for facts on the page.
5. Add the page to the sitemap and link it from one related page (not the main menu unless the owner wants that).
6. Run the site locally. Screenshot the new page next to an existing one and compare. Run `npx ranktape guard <files>`.
7. Log it: `npx ranktape agent file "<path>" "New page for '<search>'"`.

Don't publish: the owner reviews the branch first.
