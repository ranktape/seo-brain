# How often is the gate wrong?

A check that stops an AI for nothing gets switched off on the second day. So we ran it over real work by real people, before
anybody else had to.

**1,419 changes to the pages of eleven websites. It stopped 13 of them.** Twelve were right to stop, one was right only by the letter.

| Website | Changes to its pages | Stopped |
| --- | --- | --- |
| [nodejs.org](https://github.com/nodejs/nodejs.org) | 98 | 4 |
| [ghostty.org](https://github.com/ghostty-org/website) | 249 | 4 |
| [docs.solidjs.com](https://github.com/solidjs/solid-docs) | 106 | 2 |
| [biomejs.dev](https://github.com/biomejs/website) | 88 | 2 |
| [react.dev](https://github.com/reactjs/react.dev) | 249 | 1 |
| [hono.dev](https://github.com/honojs/website) | 149 | 0 |
| [kentcdodds.com](https://github.com/kentcdodds/kentcdodds.com) | 178 | 0 |
| [11ty.dev](https://github.com/11ty/11ty-website) | 118 | 0 |
| [remix.run](https://github.com/remix-run/remix-website) | 76 | 0 |
| [tailwind-nextjs-starter-blog](https://github.com/timlrx/tailwind-nextjs-starter-blog) | 63 | 0 |
| [jamstack.org](https://github.com/jamstack/jamstack.org) | 45 | 0 |

## How it was done

Eleven public websites whose code is on GitHub. (A twelfth, rust-lang.org, keeps its pages in a form the gate doesn't read, so it had nothing to say there.) For each change to their pages, up to the last 300, the gate was asked as if an AI
had just made it: would you let this go? [`replay.ts`](replay.ts) does it again. Nobody there did anything wrong by us; these are
well-kept sites, and most of what the gate says about them is small.

We opened every stop and read the lines behind it.

- **Ghostty, 3:** "TODO" went live on a page: a bullet in the release notes, "configured with `TODO`" in the docs, two links to `#TODO`.
- **Ghostty, 1:** a move to a new router dropped `/download/release` and `/download/tip`. Two addresses did vanish, but they were there by accident, and nobody will miss them. This is the one right by the letter.
- **Node.js, 4:** the page for alpha versions has the title of the archive or of the page for current versions, in four languages, and in three of them nearly the same text.
- **Solid, 2:** "V2 TODO!" went live on a page, and two pairs of pages got one title.
- **React, 1:** two pages called "Installation", and two called "Directives".
- **Biome, 2:** two pairs of pages with one title, and three new pages that differ in the name of a language.

## What we repaired on the way

The first time through it stopped far more often, and most of those stops were wrong. `example.com` in a code sample, "todo" in the
name of a todo app, a date put right by two days, a project moved into a deeper folder, `app/…/page.tsx` in a framework that isn't
Next.js. Each is a test now. So the table is the gate after that repair, on the sites it was repaired on. On yours it will be wrong
in some new way: `ranktape gate ok <what> "why"` lets it pass, and [an issue](https://github.com/ranktape/seo-brain/issues) with the
line repairs it for everybody.

## What it can't say

It counts wrong stops, not missed ones: what the gate should have seen and didn't isn't in here.
