# Keep their design

The owner chose how their site looks. Your changes must be invisible as "changes": a new page should look like it was always there.

## Before you write anything

1. `npx ranktape theme .` (or the live URL). It reads CSS variables, colours, fonts, font sizes, corner radii and button classes into `.ranktape/theme.json`.
2. Open two existing pages in the code: the home page and the closest match to what you're building (a blog post for a guide, the pricing page for a comparison).
3. Find their building blocks: layout component, header, footer, section wrapper, button, card, heading styles. In React frameworks these are components; in WordPress, blocks or template parts; in plain HTML, the classes used on existing pages.

## While you write

- Only use colours, fonts and sizes from `theme.json`. If you need a shade that isn't there, use the nearest one.
- Reuse their components and classes. Don't add a UI library, an icon pack or new fonts.
- Copy the spacing rhythm of an existing page (same section padding, same max width).
- Images: use real product screenshots or images already in the repo. Never generate fake product shots, fake avatars or stock "happy team" photos. If an image is needed and none exists, leave a marked placeholder and ask.
- Diagrams: simple SVG drawn from theme colours is fine.

## Words that read as AI-written

People and search engines both discount text that sounds generated. Avoid: "unlock", "elevate", "seamless", "robust", "leverage", "in today's fast-paced world", "whether you're a … or a …", "look no further", "game-changer", "delve", "embark", lists of three adjectives, and a summary paragraph that repeats the page. `ranktape guard` flags many of these.

Write like the owner's existing pages: same tone, same sentence length, same person (we/you/I).

## After you write

```bash
npx ranktape guard path/to/new-page.tsx path/to/changed.css
```

It checks for colours and fonts outside the theme, AI-sounding phrases, and proof you can't back up (customer counts, ratings, testimonials). Fix every finding or explain to the owner why it's fine. If connected, report failures with `npx ranktape agent log --kind guard "…"`.

Then run the site locally and look at the page next to an existing one. If it looks different, it is different: fix it.
