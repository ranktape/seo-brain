import { execFileSync } from 'node:child_process';
import { createHash } from 'node:crypto';
import { copyFileSync, existsSync, mkdirSync, readdirSync, readFileSync, realpathSync, rmdirSync, rmSync, statSync, writeFileSync } from 'node:fs';
import { homedir } from 'node:os';
import { basename, dirname, join, relative, resolve } from 'node:path';
import { gate, paceOf, tell, type GateChange, type GateFinding, type GateReport, type Theme } from '@ranktape/engine';
import { cliLine, ensureState, stateDir } from '../project';
import { bold, CliError, dim, flag, green, has, list, red, say, yellow, type Args } from '../ui';
import { liveFromGit } from './pace';

/**
 * ranktape gate: an AI isn't done while its change costs the site its place on Google.
 *
 * The check itself is the engine's (gate.ts). Here is what stands around it: which files changed since the site went
 * live, how each AI app is told to go on, and the owner's word, which beats ours and is written down.
 */
export type Agent = 'claude' | 'codex' | 'gemini' | 'cursor';
const AGENTS: Agent[] = ['claude', 'codex', 'gemini', 'cursor'];
/** After this many tries with nothing repaired the AI is let go, and the owner is told what still stands. */
export const TRIES = 3;

const run = (args: string[], cwd: string): string => execFileSync('git', args, { cwd, encoding: 'utf8', stdio: ['ignore', 'pipe', 'ignore'], maxBuffer: 256 * 1024 * 1024 });
/** Git ends with a number when a branch, a remote or a file isn't there: that is an answer. Anything else is told. */
export function notThere(args: string[], cwd: string, e: unknown): void {
  if (typeof (e as { status?: unknown }).status !== 'number') tell(`[gate] git ${args[0]}`, cwd, e);
}
const quiet = (args: string[], cwd: string): string => {
  try {
    return run(args, cwd).trim();
  } catch (e) {
    notThere(args, cwd, e);
    return '';
  }
};

/** What is live: the last commit this branch shares with the one on the server. Without a server, the last commit. */
export function liveCommit(cwd: string, asked?: string): string {
  if (asked) {
    const at = quiet(['merge-base', 'HEAD', asked], cwd) || quiet(['rev-parse', '--verify', `${asked}^{commit}`], cwd);
    if (!at) throw new CliError(`git doesn't know "${asked}". Fetch it first, or name another branch or commit.`);
    return at;
  }
  for (const there of ['origin/HEAD', 'origin/main', 'origin/master', '@{upstream}']) {
    const at = quiet(['merge-base', 'HEAD', there], cwd);
    if (at) return at;
  }
  return quiet(['rev-parse', '--verify', 'HEAD'], cwd);
}

const READABLE = /\.(tsx?|jsx?|mjs|cjs|mdx?|astro|vue|svelte|html?|liquid|njk|hbs|php|txt|xml|json|toml|ya?ml|csv)$|(^|\/)(_redirects|_headers|\.htaccess|robots\.txt)$/i;
// The folders AI apps keep their guides in are no part of the website: ours name addresses as examples.
const SKIP = /(^|\/)(\.agents|\.claude|\.codex|\.cursor|\.gemini|node_modules|\.next|dist|build|out|coverage|\.git|\.ranktape|\.omhuman|\.vercel|\.svelte-kit|\.astro|\.nuxt|vendor)\/|\.min\.\w+$|(^|\/)(package-lock\.json|pnpm-lock\.yaml|yarn\.lock|bun\.lock)$/;
const MOST_FILES = 600;
const MOST_LETTERS = 600_000;

/** Everything that differs from what is live: committed or not, new files too. */
export function changesSince(root: string, base: string): GateChange[] {
  const was = (path: string): string | null => {
    const args = ['show', `${base}:${path}`];
    try {
      return run(args, root).slice(0, MOST_LETTERS);
    } catch (e) {
      notThere(args, root, e);
      return null;
    }
  };
  const now = (path: string): string | null => (existsSync(join(root, path)) ? readFileSync(join(root, path), 'utf8').slice(0, MOST_LETTERS) : null);
  const good = (p: string) => READABLE.test(p) && !SKIP.test(p);
  const out: GateChange[] = [];
  const parts = run(['diff', '--name-status', '-M', '-z', base, '--'], root).split('\0');
  for (let i = 0; i < parts.length - 1 && out.length < MOST_FILES; ) {
    const how = parts[i++]!;
    const path = parts[i++]!;
    if (how.startsWith('R') || how.startsWith('C')) {
      const to = parts[i++]!;
      if (!good(to) && !good(path)) continue;
      out.push(how.startsWith('R') ? { path: to, from: path, was: was(path), now: now(to) } : { path: to, was: null, now: now(to) });
    } else if (good(path)) out.push({ path, was: how === 'A' ? null : was(path), now: how === 'D' ? null : now(path) });
  }
  for (const path of run(['ls-files', '--others', '--exclude-standard', '-z'], root).split('\0'))
    if (path && good(path) && out.length < MOST_FILES) out.push({ path, was: null, now: now(path) });
  return out;
}

/** The whole check, for the folder this runs in. Null: not a git folder, or nothing was ever committed. */
export function lookAt(cwd: string, asked?: string): { root: string; base: string; report: GateReport } | null {
  const root = quiet(['rev-parse', '--show-toplevel'], cwd);
  const base = root && liveCommit(root, asked);
  if (!base) return null;
  const changes = changesSince(root, base);
  const files = [...new Set(run(['ls-files', '--cached', '--others', '--exclude-standard', '-z'], root).split('\0'))].filter((f) => f && !SKIP.test(f) && existsSync(join(root, f)));
  const texts = new Map<string, string>();
  const read = (path: string): string => {
    if (!texts.has(path)) texts.set(path, existsSync(join(root, path)) ? readFileSync(join(root, path), 'utf8').slice(0, MOST_LETTERS) : '');
    return texts.get(path)!;
  };
  const found = new Map<string, string[]>();
  const grep = (words: string): string[] => {
    if (!found.has(words)) found.set(words, quiet(['grep', '-lFI', '--untracked', '-e', words], root).split('\n').filter((f) => f && !SKIP.test(f)));
    return found.get(words)!;
  };
  const design = join(stateDir(), 'theme.json');
  const theme = existsSync(design) ? (JSON.parse(readFileSync(design, 'utf8')) as Theme) : null;
  const planned = changes.filter((c) => c.was === null && c.now !== null).length;
  const live = planned >= 10 ? liveFromGit(root) : null;
  // A site's first weeks are allowed to be busy: it has to have been there before a burst can be one.
  const old = live && live.live.filter((d) => d.getTime() < Date.now() - 30 * 86_400_000).length >= 5;
  const fresh = changes.filter((c) => c.was === null).map((c) => c.path);
  const pace = old ? paceOf({ live: live.live, planned: fresh.length }) : null;
  return { root, base, report: gate({ changes, files, read, grep, theme, pace }) };
}

// ---- the owner's word, and how often we asked ------------------------------------------------------------------------------

interface State {
  /** "keep it": what the owner allowed, in their words */
  ok: Record<string, { why: string; at: string }>;
  /** each conversation: how often it was sent back, and for what */
  tries: Record<string, { n: number; keys: string[] }>;
  /** what an AI couldn't repair: said once to the owner, and not asked again */
  let: string[];
  /** the last thing we said when all was well, so it isn't said after every answer */
  said?: string;
  /** what an AI was sent back for, newest last: `ranktape gate log` */
  caught?: Array<{ at: string; key: string; what: string }>;
  /** job cards handed over, by conversation (job.ts): their names only, never the request */
  cards?: Record<string, string[]>;
}
const stateFile = () => join(stateDir(), 'gate.json');
export function readState(): State {
  const empty: State = { ok: {}, tries: {}, let: [] };
  if (!existsSync(stateFile())) return empty;
  try {
    return { ...empty, ...(JSON.parse(readFileSync(stateFile(), 'utf8')) as Partial<State>) };
  } catch (e) {
    tell('[gate] reading what was allowed', stateFile(), e);
    return empty;
  }
}
export function writeState(s: State): void {
  ensureState();
  const last = <T>(all: Record<string, T> = {}) => Object.fromEntries(Object.entries(all).slice(-20));
  writeFileSync(stateFile(), `${JSON.stringify({ ...s, tries: last(s.tries), cards: last(s.cards) }, null, 2)}\n`);
}

const where = (f: GateFinding) => `${f.file}${f.line > 1 ? `:${f.line}` : ''}`;
/** What the AI is told: what is wrong, where, how to repair it, and how the owner can say otherwise. */
export function told(stops: GateFinding[], line: string): string {
  const shown = stops.slice(0, 6);
  return [
    `RankTape gate: ${stops.length === 1 ? 'one thing' : `${stops.length} things`} in this change would cost the site its place on Google. Repair ${stops.length === 1 ? 'it' : 'them'} before you finish.`,
    '',
    ...shown.map((f, i) => `${i + 1}. ${where(f)}\n   ${f.what}\n   ${f.fix}`),
    ...(stops.length > shown.length ? [`…and ${stops.length - shown.length} more: ${line} gate`] : []),
    '',
    `Only if the owner already asked for exactly this: keep it and write down their words, ${line} gate ok "${shown[0]!.key}" "what they said". Never in your own words. If you are not sure, ask them.`,
    'Otherwise repair it and tell the owner in one plain sentence what would have happened. The rest of this message is for you.',
  ].join('\n');
}

/** What goes back to each app, in the words its own documentation asks for. */
function answer(agent: Agent, block: string | null, note: string | null): string {
  if (agent === 'cursor') return JSON.stringify(block ? { followup_message: block } : {});
  if (block) return JSON.stringify({ decision: agent === 'gemini' ? 'deny' : 'block', reason: block });
  return JSON.stringify(note ? { systemMessage: note } : {});
}

/** Called by the AI app each time its AI wants to stop. It never breaks the app: whatever goes wrong here, the AI may go. */
export function hook(agent: Agent, input: string, cwd = process.cwd()): string {
  try {
    const said = (input.trim() ? JSON.parse(input) : {}) as { session_id?: string; conversation_id?: string; cwd?: string; status?: string };
    if (said.status && said.status !== 'completed') return answer(agent, null, null);
    const seen = lookAt(cwd);
    if (!seen || !seen.report.pages && !seen.report.stops.length) return answer(agent, null, null);
    const state = readState();
    const stops = seen.report.stops.filter((f) => !state.ok[f.key] && !state.let.includes(f.key));
    const who = `${agent}:${said.session_id ?? said.conversation_id ?? 'here'}`;
    const keys = stops.map((f) => f.key).sort();
    if (!stops.length) {
      const allowed = seen.report.stops.filter((f) => state.ok[f.key]);
      const line = `RankTape gate: ${seen.report.pages} page${seen.report.pages === 1 ? '' : 's'} looked at, nothing in this change hurts your place on Google.${allowed.length ? ` Kept on your word: ${allowed.map((f) => `${f.key} ("${state.ok[f.key]!.why}")`).join(', ')}.` : ''}`;
      const now = `${seen.base}|${seen.report.pages}|${line}`;
      if (state.said === now) return answer(agent, null, null);
      delete state.tries[who];
      writeState({ ...state, said: now });
      return answer(agent, null, line);
    }
    const before = state.tries[who];
    // Something was repaired since: the count starts again, because it is getting somewhere.
    const n = before && keys.length >= before.keys.length ? before.n + 1 : 1;
    if (n > TRIES) {
      delete state.tries[who];
      writeState({ ...state, let: [...new Set([...state.let, ...keys])] });
      return answer(agent, null, `RankTape gate: your AI could not repair this. Look before it goes live:\n${stops.map((f) => `- ${where(f)}: ${f.what}`).join('\n')}`);
    }
    state.tries[who] = { n, keys };
    const at = new Date().toISOString();
    const caught = [...(state.caught ?? []), ...stops.filter((f) => !before?.keys.includes(f.key)).map((f) => ({ at, key: f.key, what: f.what }))].slice(-100);
    writeState({ ...state, caught });
    return answer(agent, told(stops, lineHere(said.cwd)), null);
  } catch (e) {
    tell('[gate] looking at the change', cwd, e);
    return answer(agent, null, null);
  }
}

// ---- putting it in, and taking it out --------------------------------------------------------------------------------------

/**
 * Both hooks go through one small file in the project, `.ranktape/hook.mjs`. It runs the copy of this program kept on this
 * computer, so an AI waits a fifth of a second and not the second and a half npx takes to look around; a teammate who
 * doesn't have that copy yet gets it on their first run. It is short on purpose: whoever is asked to trust it can read it.
 */
const LAUNCHER = 'hook.mjs';
/** From the project's own folder. */
export const LOCAL = () => `node ${basename(stateDir())}/${LAUNCHER}`;
const real = (p: string): string => (existsSync(p) ? realpathSync(p) : resolve(p));
/** A file as somebody in that folder would write it. */
export const pathFrom = (from: string, to: string): string => relative(real(from), real(to)).replace(/\\/g, '/');
/**
 * How an AI in this project runs us: the small file that is already here, so nothing is downloaded and nobody is asked to
 * trust an address. `from`: the folder the AI is in, which may lie above or below ours.
 */
export function lineHere(from = process.cwd()): string {
  const file = join(stateDir(), LAUNCHER);
  // As a plugin we aren't in the project at all: brain/hooks/run.mjs says where it lies.
  if (!existsSync(file)) return process.env.RANKTAPE_HOOK ? `node "${process.env.RANKTAPE_HOOK}"` : cliLine();
  const to = pathFrom(from, file);
  return `node ${/\s/.test(to) ? `"${to}"` : to}`;
}
const launcher = (id: string, line: string) => `// RankTape, put here by "ranktape gate install". Take it out: ranktape gate off
//   start: the owner's request is read on this computer, and the job card that fits it goes to the AI
//   stop:  what changed in this folder is looked at the way Google will, before the AI may say it is done
//   anything else is the ranktape command itself: node .ranktape/hook.mjs job move
// Nothing is sent anywhere. The whole program: .ranktape/cli/${id}.js in your home folder.
import { spawnSync } from 'node:child_process';
import { existsSync } from 'node:fs';
import { homedir } from 'node:os';
import { dirname, join } from 'node:path';
import { fileURLToPath } from 'node:url';

const given = process.argv.slice(2);
const hook = given[0] === 'start' || given[0] === 'stop';
const cwd = join(dirname(fileURLToPath(import.meta.url)), '..');
const kept = join(process.env.RANKTAPE_HOME || join(homedir(), '.ranktape'), 'cli', '${id}.js');
const args = hook ? [given[0] === 'start' ? 'job' : 'gate', '--hook', given[1]] : given;
const shell = process.platform === 'win32';
const [first, ...rest] = '${line}'.split(' ');
const run = existsSync(kept)
  ? spawnSync(process.execPath, [kept, ...args], { cwd, stdio: 'inherit' })
  : spawnSync(first, [...rest, ...args.map((a) => (shell && /\\s/.test(a) ? '"' + a.replaceAll('"', "'") + '"' : a))], { cwd, stdio: 'inherit', shell, env: { ...process.env, RANKTAPE_KEEP: '${id}' } });
if (!hook) process.exitCode = run.status ?? 1;
else if (run.status !== 0) console.log('{}');
`;

/** Put the copy that is running now where the launcher looks for it. A copy run from its source code isn't one file. */
export function keepCopy(id?: string): string {
  const me = process.argv[1] && existsSync(process.argv[1]) ? realpathSync(process.argv[1]) : '';
  if (!me.endsWith('ranktape.js')) return id ?? 'source';
  const name = id ?? createHash('sha256').update(readFileSync(me)).digest('hex').slice(0, 10);
  const dir = join(process.env.RANKTAPE_HOME || join(homedir(), '.ranktape'), 'cli');
  const to = join(dir, `${name}.js`);
  if (!existsSync(to)) {
    mkdirSync(dir, { recursive: true });
    copyFileSync(me, to);
    // One program is under a megabyte; the three newest are enough for every project on this computer that was set up lately.
    const all = readdirSync(dir).filter((f) => f.endsWith('.js')).map((f) => join(dir, f)).sort((a, b) => statSync(b).mtimeMs - statSync(a).mtimeMs);
    for (const old of all.slice(3)) rmSync(old);
  }
  return name;
}
function putLauncher(line: string, dir: string): void {
  const at = join(dir, basename(stateDir()));
  mkdirSync(at, { recursive: true });
  // Everything else in there is this computer's own; this one file belongs to the project, for whoever works on it next.
  writeFileSync(join(at, '.gitignore'), `*\n!.gitignore\n!${LAUNCHER}\n`);
  writeFileSync(join(at, LAUNCHER), launcher(keepCopy(), line));
}

const MINE = /\.(ranktape|omhuman)\/hook\.mjs/;
type Json = Record<string, any>;
interface App {
  file: string;
  /** the AI wants to stop */
  stop: string;
  /** a request comes in; not every app lets a tool add to it */
  start?: string;
  name: string;
}
const FILES: Record<Agent, App> = {
  claude: { file: '.claude/settings.json', stop: 'Stop', start: 'UserPromptSubmit', name: 'Claude Code' },
  codex: { file: '.codex/hooks.json', stop: 'Stop', start: 'UserPromptSubmit', name: 'Codex' },
  gemini: { file: '.gemini/settings.json', stop: 'AfterAgent', start: 'BeforeAgent', name: 'Gemini CLI' },
  cursor: { file: '.cursor/hooks.json', stop: 'stop', name: 'Cursor (Grok Build)' },
};
function readJson(file: string): Json {
  if (!existsSync(file)) return {};
  try {
    return JSON.parse(readFileSync(file, 'utf8')) as Json;
  } catch {
    throw new CliError(`${file} isn't valid JSON, so nothing was changed in it. Repair it first, then run this again.`);
  }
}
const isMine = (h: unknown) => MINE.test(JSON.stringify(h ?? ''));
/** Our line out of the list; everybody else's stays as it was. */
const without = (hooks: any[]): any[] =>
  hooks.map((h) => (Array.isArray(h?.hooks) ? { ...h, hooks: h.hooks.filter((x: unknown) => !isMine(x)) } : h)).filter((h) => (Array.isArray(h?.hooks) ? h.hooks.length > 0 : !isMine(h)));

/** One line for one moment, in the shape each app's own documentation gives. */
function lineFor(agent: Agent, when: 'start' | 'stop', below: string): Json {
  const file = `${below}${basename(stateDir())}/${LAUNCHER}`;
  if (agent === 'cursor') return { command: `node ${file} ${when} cursor`, loop_limit: TRIES + 1 };
  if (agent === 'claude') return { hooks: [{ type: 'command', command: 'node', args: [`\${CLAUDE_PROJECT_DIR}/${file}`, when, 'claude'], timeout: when === 'stop' ? 60 : 15 }] };
  if (agent === 'gemini') return { hooks: [{ type: 'command', command: `node "$GEMINI_PROJECT_DIR/${file}" ${when} gemini`, name: `ranktape-${when}`, timeout: when === 'stop' ? 60_000 : 15_000 }] };
  return { hooks: [{ type: 'command', command: `node "$(git rev-parse --show-toplevel)/${file}" ${when} codex`, timeout: when === 'stop' ? 60 : 15 }] };
}

export function putIn(agent: Agent, line: string, dir = '.'): string {
  const { file, stop, start } = FILES[agent];
  const at = join(dir, file);
  const json = readJson(at);
  // Codex names the file from the top of the repository, and this folder may lie deeper.
  const below = agent === 'codex' ? quiet(['rev-parse', '--show-prefix'], dir) : '';
  const hooks = (json.hooks ??= {}) as Json;
  for (const [event, when] of [[start, 'start'], [stop, 'stop']] as const) if (event) hooks[event] = [...without(Array.isArray(hooks[event]) ? hooks[event] : []), lineFor(agent, when, below)];
  if (agent === 'cursor') json.version ??= 1;
  putLauncher(line, dir);
  mkdirSync(dirname(at), { recursive: true });
  writeFileSync(at, `${JSON.stringify(json, null, 2)}\n`);
  return file;
}
/** Folders we made and nobody else put anything in. */
export function dropEmpty(...dirs: string[]): void {
  for (const d of dirs) if (existsSync(d) && !readdirSync(d).length) rmdirSync(d);
}
export function takeOut(agent: Agent, dir = '.'): boolean {
  const { file, stop, start } = FILES[agent];
  const at = join(dir, file);
  if (!existsSync(at) || !MINE.test(readFileSync(at, 'utf8'))) return false;
  const json = readJson(at);
  const hooks = json.hooks as Json;
  for (const event of [start, stop]) {
    if (!event || !hooks[event]) continue;
    hooks[event] = without(hooks[event]);
    if (!hooks[event].length) delete hooks[event];
  }
  if (!Object.keys(hooks).length) delete json.hooks;
  // A file that held only our lines goes away with them.
  if (!Object.keys(json).filter((k) => k !== 'version').length) rmSync(at);
  else writeFileSync(at, `${JSON.stringify(json, null, 2)}\n`);
  return true;
}
const ACTION = '.github/workflows/ranktape-gate.yml';
const actionText = (line: string) => `# Looks at every pull request the way Google will: pages that vanish, a noindex left in, one main address for all.
name: RankTape gate
on: pull_request
permissions:
  contents: read
jobs:
  gate:
    runs-on: ubuntu-latest
    steps:
      - uses: actions/checkout@v5
        with:
          fetch-depth: 0
      - uses: actions/setup-node@v5
        with:
          node-version: 22
      - run: ${line} gate --base "origin/$BASE" --github
        env:
          BASE: \${{ github.base_ref }}
`;

/** Which AI apps this folder is used with. */
const here = (): Agent[] => {
  const found = (Object.keys(FILES) as Agent[]).filter((a) => existsSync(dirname(FILES[a].file)));
  if (existsSync('CLAUDE.md') && !found.includes('claude')) found.push('claude');
  return found.length ? found : ['claude'];
};

export function gateCommand(a: Args): void {
  const agent = flag(a, 'hook') as Agent | undefined;
  if (agent) {
    if (!AGENTS.includes(agent)) return void say('{}');
    if (process.env.RANKTAPE_KEEP) keepCopy(process.env.RANKTAPE_KEEP);
    return void say(hook(agent, readFileSync(0, 'utf8')));
  }
  const [sub, key, ...why] = a._;
  if (sub === 'install') {
    const asked = list(a, 'for');
    const wanted = !asked ? here() : asked.includes('all') ? AGENTS : asked.map((x) => (AGENTS.includes(x as Agent) ? (x as Agent) : bad(x)));
    for (const w of wanted) say(`${green('✓')} ${putIn(w, cliLine())}  ${dim(FILES[w].name)}`);
    if (wanted.includes('codex')) say(dim('  Codex asks you once to trust it: type /hooks there and say yes.'));
    if (has(a, 'action')) {
      mkdirSync(dirname(ACTION), { recursive: true });
      writeFileSync(ACTION, actionText(cliLine()));
      say(`${green('✓')} ${ACTION}  ${dim('every pull request, whoever wrote it')}`);
    }
    say();
    say('Ask your AI for anything about search and it gets the steps for exactly that job, with their sources.');
    say('And it can’t say "done" while its change would cost you your place on Google.');
    if (wanted.includes('cursor')) say(dim('In Cursor no tool can add to a request. `ranktape brain` gives it a rule that fetches the steps; the check at the end works as everywhere.'));
    say(dim(`It is quiet when no page changed, lets go after ${TRIES} tries, and sends nothing anywhere. Take it out: ranktape brain off`));
    return;
  }
  if (sub === 'off') {
    const out = AGENTS.filter((x) => takeOut(x));
    if (existsSync(ACTION)) rmSync(ACTION);
    // What this put there goes; reports and answers from other commands stay, out of git's sight.
    for (const mine of [LAUNCHER, 'cards', 'gate.json']) rmSync(join(stateDir(), mine), { recursive: true, force: true });
    const ignore = join(stateDir(), '.gitignore');
    if (existsSync(ignore)) writeFileSync(ignore, '*\n');
    if (existsSync(stateDir()) && readdirSync(stateDir()).every((f) => f === '.gitignore' || (f === 'reports' && !readdirSync(join(stateDir(), f)).length))) rmSync(stateDir(), { recursive: true });
    dropEmpty('.claude', '.codex', '.gemini', '.cursor', '.github/workflows', '.github');
    return void say(out.length ? `Taken out of ${out.map((x) => FILES[x].name).join(', ')}.` : 'It was not in here.');
  }
  if (sub === 'log') {
    const caught = readState().caught ?? [];
    if (has(a, 'json')) return void say(JSON.stringify(caught));
    if (!caught.length) return void say('Nothing caught in this folder yet.');
    for (const c of caught.slice(-20).reverse()) say(`${dim(c.at.slice(0, 10))}  ${c.what}`);
    return void say(`\n${caught.length === 1 ? 'One thing' : `${caught.length} things`} your AI was sent back for before it could say "done".`);
  }
  if (sub === 'ok') {
    if (!key || !why.length) throw new CliError('Usage: ranktape gate ok <what> "the owner\'s words". Run `ranktape gate` to see what each thing is called.');
    const state = readState();
    state.ok[key] = { why: why.join(' '), at: new Date().toISOString() };
    writeState(state);
    return void say(`${green('✓')} Kept, on the owner's word: ${key}`);
  }
  if (sub) throw new CliError('ranktape gate · gate install [--for claude,codex,gemini,cursor] [--action] · gate ok <what> "why" · gate log · gate off');

  const seen = lookAt(process.cwd(), flag(a, 'base'));
  if (!seen) throw new CliError("This folder isn't a git repository with a commit in it, so there is nothing to compare with. Run it in your site's folder.");
  const state = readState();
  const stops = seen.report.stops.filter((f) => !state.ok[f.key]);
  const kept = seen.report.stops.filter((f) => state.ok[f.key]);
  if (has(a, 'json')) say(JSON.stringify({ ok: !stops.length, base: seen.base, pages: seen.report.pages, stops, kept: kept.map((f) => ({ ...f, why: state.ok[f.key]!.why })), notes: seen.report.notes }));
  else if (has(a, 'github')) {
    const safe = (s: string) => s.replace(/%/g, '%25').replace(/\r?\n/g, '%0A');
    for (const [how, all] of [['error', stops], ['notice', seen.report.notes]] as const) for (const f of all) say(`::${how} file=${f.file},line=${f.line},title=RankTape gate::${safe(`${f.what} ${f.fix}`)}`);
    say(stops.length ? `${stops.length} to repair.` : `${seen.report.pages} pages looked at, nothing to repair.`);
  } else {
    const line = (f: GateFinding, mark: string) => {
      say(`${mark} ${bold(where({ ...f, file: relative(process.cwd(), join(seen.root, f.file)) || f.file }))}`);
      say(`  ${f.what}`);
      say(`  ${dim(f.fix)}`);
    };
    for (const f of stops) line(f, red('✗'));
    for (const f of seen.report.notes.slice(0, 12)) line(f, yellow('·'));
    if (seen.report.notes.length > 12) say(dim(`…and ${seen.report.notes.length - 12} more to look at (--json lists them all)`));
    for (const f of kept) say(dim(`Kept on the owner's word: ${f.key} ("${state.ok[f.key]!.why}")`));
    if (stops.length || seen.report.notes.length || kept.length) say();
    if (!seen.report.pages && !stops.length) say('No page changed since the site went live.');
    else say(stops.length ? red(`${stops.length} to repair before this goes live.`) : green(`${seen.report.pages} page${seen.report.pages === 1 ? '' : 's'} looked at. Nothing in this change hurts your place on Google.`));
  }
  if (stops.length) process.exitCode = 1;
}
const bad = (x: string): never => {
  throw new CliError(`"${x}" isn't one of claude, codex, gemini, cursor or all.`);
};
