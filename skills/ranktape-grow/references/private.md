# Keeping a private area private

For an admin panel, a back office, a staff area: any address only the owner and their team should open.

RankTape gives the owner eyes on it, not a lock. The lock is the website's own sign-in, and that is your job. RankTape then proves from outside that it holds, and tells the owner when someone new gets in.

## What to run

```
npx ranktape private                  what the owner watches, who opened it, what a stranger gets
npx ranktape private check /admin     try one address from outside, as a stranger with no sign-in
```

`check` works on any address of the site. It opens the address as a browser with no sign-in and reports only what came back. Lines marked `FIX` have the change to make. After you deploy, run it again: that is the proof.

Only the owner can add or remove a watched address, in RankTape. The command prints the link to give them.

## The rules, strongest first

1. **Decide on the server, before anything is sent.** Check who is signed in on the server for every address under the area, pages and API alike. A page that loads for everyone and hides itself with a script afterwards has already handed its code and its addresses to a stranger.
2. **Answer "not found" (404) to anyone who is not allowed.** A sign-in page or a "not allowed" (401, 403) tells a stranger the address is real. A 404 tells them nothing. Keep the sign-in itself at an address nobody would guess, or behind the owner's main sign-in.
3. **Never name the address in robots.txt.** Anyone can open that file, so a `Disallow: /admin` line is a signpost. Google says the same about what the file is for: "it is not a mechanism for keeping a web page out of Google", and "Don't use a robots.txt file as a means to hide your web pages" ([Google Search Central, robots.txt introduction](https://developers.google.com/search/docs/crawling-indexing/robots/intro)).
4. **Stay out of search with a header instead.** Send `X-Robots-Tag: noindex, nofollow` with every answer under the area. For this to work "the page or resource must not be blocked by a robots.txt file", otherwise "the crawler will never see the `noindex` rule" ([Google Search Central, block indexing](https://developers.google.com/search/docs/crawling-indexing/block-indexing)).
5. **Out of the sitemap, and no links from public pages.** Not in the footer, not in a comment, not in a script that every visitor downloads.
6. **Never kept, never framed, never passed on.** `Cache-Control: no-store, private`, `X-Frame-Options: DENY` (or `frame-ancestors 'none'`), `Referrer-Policy: no-referrer`.
7. **Slow down guessing.** Limit sign-in tries per address and per account, and use long, unique passwords with a second step where the platform has one.
8. **Keep the RankTape tag on these pages too.** That is how the owner sees who opened them. Visits there never count as traffic. If the site's "not found" page carries the tag, the owner also hears when a stranger tries the address and is turned away.

## What RankTape can and cannot see

- It sees a page opening in a browser that runs the tag: where from (city, country) and on what (browser, device). Never an IP address.
- It does not see a visit from a browser that blocks the tag, or a program that only downloads the page. So "nobody new" means nobody new was seen.
- "Someone new" means a place and kind of device not seen in this area before. A stranger in the same city on the same kind of device as the owner is listed as another person, but not announced.
- What a stranger gets is measured from outside at the moment of the check. A page that answers 200 and then protects itself with a script reads as "a stranger gets a page here": say so, and fix it on the server.

Never tell the owner an area is "secure". Say what was measured: "a stranger is told there is nothing here, nothing names the address, and nobody new opened it this month".
