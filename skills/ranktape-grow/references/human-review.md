# Why people leave: using real visits

If the site is connected to RankTape:

```bash
npx ranktape leave /pricing          # measured reasons people leave this page
npx ranktape leave /pricing --country IN
npx ranktape data clicks --path /pricing --limit 500
```

`leave` compares visitors who hit something (slow load, clicks that do nothing, angry repeated clicks, hesitation, copying the price, a country, a device, a source) with visitors on the same page who didn't, and reports how much more often the first group left. It's a measured link, not proof of cause, and it says how confident it is.

Turn each strong reason into a small change:

- Clicks that do nothing on an image or text → make it a link to what they expected, or make it look less clickable.
- Hesitation on a price → show what's included right there, and the trial terms.
- Copying the price → they're comparing: a comparison table or "vs" page may help.
- A country leaving much more → currency, language, payment methods or speed for that country.
- Phones leaving much more → check that page on a phone first.

Explain each to the owner in human terms (what they expected, what made them doubt, what felt like effort), then make the smallest change that addresses it. Never record or replay individual sessions: RankTape doesn't, and you shouldn't ask for it.
