# Contributing

The most useful thing you can send is a place where we are wrong.

Anybody can send a change. We read each one, and only we merge. Your copy is yours: the licence is Apache-2.0, the name RankTape stays ours.

**A rule is wrong.** Every rule stands on a sentence somebody published, with its page. Open an issue with the
rule as the tool said it, and the page that says otherwise. If the source changed its mind, so do we.

**The blind test picked badly.** Send the question, the pages, and the `.json` it left in `.ranktape/reports/`. A page that wins
the test and is never quoted by a real AI, or the other way round, teaches more than ten that agree.

**Your AI isn't on the list.** One is about fifteen lines in [`taster.ts`](packages/cli/src/taster.ts): how to ask it a
question with no memory, no tools and no files, because what it reads was written by strangers.

**Run the study on another AI.** [`studies/read-not-quoted`](studies/read-not-quoted/) covers one company's AI in spring 2025. The code
takes any list of questions with the pages an AI had and the ones it quoted. We will put your numbers next to ours, with your name.

**A framework or a site builder we get wrong.** The steps are short files in
[`skills/ranktape-grow/recipes`](skills/ranktape-grow/recipes/).

## Changing the code

```bash
bun install
bun test
bun run typecheck
bun packages/cli/src/main.ts test yoursite.com
```

- A check says what it saw. If it can fail, it carries the exact change that fixes it. What couldn't be measured is `unknown`,
  and `unknown` never costs a point.
- Checks live in `packages/engine/src/checks/`, one file for each part of the score.
- A bug comes with a test that fails without the fix.
- A new stop in the gate needs a test where it stops and one where it rightly doesn't, and the replay in [`studies/gate`](studies/gate/).
  A false stop costs more than a missed one.
- Whoever reads the reports runs a shop, not a search team. Write for them.
- No new dependency without a reason, and nothing under GPL or AGPL.
- Edit `skills/`, never the copy in `packages/cli/skills`: `bun run build` makes that one.
