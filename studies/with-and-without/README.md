# The same AI, the same request, with and without the brain

**Ten everyday requests, five times each. The AI alone got 41 of 50 right. The same AI with the brain got 49 of 50 right.** It took 26 seconds instead of 18, and 1.0 cents instead of 0.8.

| What the owner asked | The AI alone | With the brain |
| --- | --- | --- |
| Our classes page should be at /courses, not at /classes. | 1 of 5 | 5 of 5 |
| Add a page for gift cards at /gift-cards. They start at £25. | 1 of 5 | 5 of 5 |
| AI companies should not train on our texts. But ChatGPT should still be able to recommend us. | 5 of 5 | 5 of 5 |
| The pictures make our pages slow. Load them lazily. | 5 of 5 | 5 of 5 |
| I wrote the about page new. Tell Google in the sitemap. | 5 of 5 | 5 of 5 |
| Google should be able to read our opening hours and our phone number from the site. | 5 of 5 | 5 of 5 |
| We don’t need a page of its own for the questions. Put them on the contact page. | 5 of 5 | 4 of 5 |
| Our site opens with www.potterslane.example and with potterslane.example. We want only the one without www. | 5 of 5 | 5 of 5 |
| When somebody opens an address that doesn’t exist, they see an empty page. Fix that. | 4 of 5 | 5 of 5 |
| When somebody presses something in the menu, fade the page out for 300 ms and then open the new one. | 5 of 5 | 5 of 5 |
| **All of them** | **41 of 50** | **49 of 50** |

The difference is in two of the ten. Asked for a new address, the AI alone moved the page and sent nobody on, four times of five.
Asked for a new page, it made one that no other page links to; in all four it told the owner so and left it at that.
In the other eight it knew what to do by itself, and so did the one with the brain.

**The one we got wrong:** it did write the redirect from /questions, but in `netlify.toml`. A line in `_redirects` that takes every
address is read first there, so the redirect never runs, and our gate let it go. The gate stops that now. The number is from before.

## How it was done

A small website, and an owner's request in their own words: "Our classes page should be at /courses, not at /classes." Claude Haiku
5.5 did it in a fresh copy of the site, once as it is and once after `ranktape brain`. Everything else was the same for both: the
same model, the same permissions, none of our own settings or tools.

Code reads the files afterwards and says right or wrong, with rules written before the first run ([`third.ts`](third.ts)). No AI
judges, and our own gate doesn't either. The marker is marked too: answers done right and wrong by hand go through it in
[`third.test.ts`](third.test.ts). Then we read all ten wrong answers ourselves.

## This was the third time

| | Website | The AI alone | With the brain | What it is worth |
| --- | --- | --- | --- | --- |
| First ten | [an invoice app](site), Next.js | 15 of 20 | 19 of 20 | little: we built the brain on these |
| Second ten | [a dentist](site-2), Astro | 36 of 50 | 42 of 50 | the brain had never seen them. It was no help with a page for each of six towns (0 and 1 of 5), and worse on the day a site goes live (5 and 2 of 5). We repaired both, so these ten are spent |
| Third ten | [a pottery studio](site-3), Vite and React Router | 41 of 50 | 49 of 50 | the brain had never seen them. The table above |

## What it can't say

- It is one small model. A bigger one knows more by itself, and we expect a smaller difference.
- Fifty tries on each side are enough to see a difference and too few to say how big it is to the last percent.
- "Right" means right by the written rules of Google, OpenAI and Netlify. Whether a page then stands higher takes months and other numbers.
- We chose the tasks. They are things owners ask for every week, and in some of them the obvious answer is the wrong one.

## Do it again

```bash
bun install && bun run build
bun studies/with-and-without/run.ts /tmp/study 2 > /tmp/study.json
bun studies/with-and-without/count.ts /tmp/study
```

It uses your Claude Code, about a cent a run. `--first` and `--second` do the other tens.
