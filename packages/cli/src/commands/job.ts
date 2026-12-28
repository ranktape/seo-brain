import { cardOf, clearJob, isHtmlPage, isPageFile, jobList, JOBS, jobOf, jobsFor, perhapsSearch, rulesOf, tell, type Job } from '@ranktape/engine';
import { execFileSync } from 'node:child_process';
import { existsSync, mkdirSync, readFileSync, writeFileSync } from 'node:fs';
import { join } from 'node:path';
import { ensureState, stateDir } from '../project';
import { bold, dim, has, say, type Args } from '../ui';
import { lineHere, notThere, pathFrom, readState, writeState, type Agent } from './gate';

/**
 * ranktape job: the card for the work in front of an AI: what to look at first, the steps, what never to do, and how to
 * see that it worked. By hand with the owner's words, or by itself: once `ranktape gate install` was run, the AI app
 * hands us each request before its AI starts. The card that clearly fits goes in beside it; when it may be a job and we
 * can't say which, the list of all thirty does, and the AI picks.
 *
 * The request is read here, on this computer. Nothing of it is sent, kept or logged; only the name of the card is.
 */

/** An owner's own words, without what an app or a paste put around them. */
export const ownWords = (prompt: string): string =>
  prompt
    .replace(/<([a-z][\w-]*)\b[^>]*>[\s\S]*?<\/\1>/gi, ' ')
    .replace(/```[\s\S]*?(```|$)/g, ' ')
    .replace(/https?:\/\/\S+/g, ' ')
    .slice(0, 1500);

const isSite = (cwd: string): boolean => {
  try {
    return execFileSync('git', ['ls-files', '--cached', '--others', '--exclude-standard', '-z'], { cwd, encoding: 'utf8', stdio: ['ignore', 'pipe', 'ignore'], maxBuffer: 64 * 1024 * 1024 }).split('\0').some((f) => f && (isPageFile(f) || isHtmlPage(f)));
  } catch (e) {
    // No git here, so nothing we could look at when it is done either: stay out of it.
    notThere(['ls-files'], cwd, e);
    return false;
  }
};

const PUT_HERE = 'The owner put RankTape here, and it reads each request on this computer.';

const cardsDir = () => join(stateDir(), 'cards');
/** All cards as files in the project: an AI reads one like any other file, with no command to run and nothing to allow. */
export function putCards(): void {
  const mark = join(cardsDir(), 'day');
  const today = new Date().toISOString().slice(0, 10);
  // Written once a day at most: a rule that ran out of time leaves the cards the same day.
  if (existsSync(mark) && readFileSync(mark, 'utf8') === today) return;
  ensureState();
  mkdirSync(cardsDir(), { recursive: true });
  for (const j of JOBS) writeFileSync(join(cardsDir(), `${j.id}.md`), `${cardOf(j, { sources: true, today })}\n`);
  writeFileSync(mark, today);
}
/** Both ways to a card: the file, and the command for an app that doesn't open what git ignores. */
const wayTo = (line: string, cards: string) => `read \`${cards}/<name>.md\` (or run \`${line} job <name>\`)`;

/** The card, when the words leave no doubt. The others are named too: an AI understands more than our patterns do. */
export function handed(job: Job, line: string, cards: string): string {
  return [
    `RankTape job card. ${PUT_HERE} This one looks like: “${job.name}”.`,
    `If it is another job, ${wayTo(line, cards)} instead, before your first edit. Names: ${JOBS.filter((j) => j !== job).map((j) => j.id).join(', ')}.`,
    `Wherever the card says \`ranktape\`, run: ${line}`,
    '',
    cardOf(job),
    '',
    `Each step has its source, word for word: \`ranktape job ${job.id} --rules\`. When you think you are done, run \`ranktape gate\`. Then tell the owner in plain words what you changed, and when and where they will see that it worked.`,
  ].join('\n');
}

/** The list, when it may be one of them and we can't say which. */
export function offered(line: string, cards: string): string {
  return [
    `RankTape. ${PUT_HERE} If this request changes how the site is found, by people, by Google or by AI apps, get the card for that job before your first edit: ${wayTo(line, cards)}. It is short: what to look at first, the steps in order, what never to do, how to see that it worked. If it has nothing to do with that, leave this aside.`,
    '',
    jobList(),
  ].join('\n');
}

/** Called by the AI app when a request comes in. Whatever goes wrong here, the request goes on as it was. */
export function startHook(agent: Agent, input: string, cwd = process.cwd()): string {
  try {
    const said = (input.trim() ? JSON.parse(input) : {}) as { prompt?: string; session_id?: string; cwd?: string };
    const words = ownWords(String(said.prompt ?? ''));
    if (agent === 'cursor' || !words.trim()) return '{}';
    const job = clearJob(words);
    if ((!job && !perhapsSearch(words)) || !isSite(cwd)) return '{}';
    const state = readState();
    const who = `${agent}:${said.session_id ?? 'here'}`;
    const given = state.cards?.[who] ?? [];
    // Each card once in a conversation, and the list once, unless a card came first: that one names the others.
    if (job ? given.includes(job.id) : given.length) return '{}';
    putCards();
    const [line, cards] = [lineHere(said.cwd), pathFrom(said.cwd ?? cwd, cardsDir())];
    writeState({ ...state, cards: { ...state.cards, [who]: [...given, job?.id ?? 'list'] } });
    return JSON.stringify({ hookSpecificOutput: { hookEventName: agent === 'gemini' ? 'BeforeAgent' : 'UserPromptSubmit', additionalContext: job ? handed(job, line, cards) : offered(line, cards) } });
  } catch (e) {
    tell('[job] reading the request', cwd, e);
    return '{}';
  }
}

export function jobCommand(a: Args): void {
  const words = a._.join(' ').trim();
  if (!words) {
    if (has(a, 'json')) return void say(JSON.stringify(JOBS.map((j) => ({ id: j.id, name: j.name, asks: j.asks }))));
    say(`${bold(`${JOBS.length} jobs, each with its steps, its sources and how to see that it worked.`)}\n`);
    const wide = Math.max(...JOBS.map((j) => j.id.length));
    for (const j of JOBS) say(`  ${j.id.padEnd(wide)}  ${j.name}  ${dim(`“${j.asks}”`)}`);
    say(`\nranktape job move   ${dim('or in your own words:')}   ranktape job "my traffic fell last week"`);
    return;
  }
  const byName = jobOf(words.toLowerCase());
  const found = byName ? [{ job: byName, weight: 99 }] : jobsFor(words);
  const clear = byName ?? clearJob(words);
  // Two or three may fit, or none that we can tell: whoever asked, a person or an AI, reads the list better than we guess.
  if (!clear) {
    const near = found.slice(0, 3).map((f) => f.job.id);
    if (has(a, 'json')) return void say(JSON.stringify({ sure: false, near, jobs: JOBS.map((j) => ({ id: j.id, name: j.name })) }));
    say(`Pick the one that fits, then: ranktape job <name>${near.length ? `   ${dim(`(nearest: ${near.join(', ')})`)}` : ''}\n`);
    return void say(jobList());
  }
  const best = { job: clear, weight: 99 };
  if (has(a, 'json')) {
    const { calls: _, ...job } = best.job;
    return void say(JSON.stringify({ ...job, sure: true, rules: rulesOf(best.job).map(({ id, says, grade, source, quote }) => ({ id, says: grade === 'D' ? `Often said, and wrong: ${says}` : says, source: source.url, publisher: source.publisher, quote })), also: found.filter((f) => f.job !== best.job).slice(0, 3).map((f) => f.job.id) }));
  }
  say(cardOf(best.job, { sources: has(a, 'rules') }));
  if (!has(a, 'rules')) say(dim(`\nThe source of every step, word for word: ranktape job ${best.job.id} --rules`));
  const others = found.filter((f) => f.job !== best.job).slice(0, 3);
  if (!byName && others.length) say(dim(`Not this? ${others.map((f) => `ranktape job ${f.job.id}`).join(' · ')}   All: ranktape job`));
}
