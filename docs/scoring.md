# How the score works

Plain arithmetic, on purpose, so you can check it.

## Checks

Every check has a status and a weight (1 to 5).

| Status | Counts as |
|---|---|
| pass | 1 |
| warn | 0.5 |
| fail | 0 |
| info | not counted: worth knowing, not scored |
| unknown | not counted: we couldn't measure it (no key, no browser, no answer) |

## Sections

A section's score is the weighted average of its counted checks, times 100. A section where nothing could be measured has no score and is left out.

## Overall

The weighted average of the sections that have a score:

| Section | Weight |
|---|---|
| Found | 25 |
| Read | 20 |
| Named | 15 |
| Wanted | 15 |
| Chosen | 10 |
| Trusted | 15 |

## Fix order

Fixes are ranked by severity (fail before warn) times impact (1 to 3), then the check's weight, then how quick it is to do and how soon it can work. Two checks that need the same fix show it once.

## What the score is not

It is not a prediction of rankings or traffic. It measures how much is in the way of being found, read and chosen. Comparing two tests shows what changed on your site; whether traffic follows is measured separately, from real visits.
