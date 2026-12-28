import { cpSync, existsSync, mkdirSync, readFileSync, rmSync, writeFileSync } from 'node:fs';
import { dirname, join } from 'node:path';
import { createInterface } from 'node:readline/promises';
import { fileURLToPath } from 'node:url';
import { findBrowser } from '../browser';
import { dropEmpty, gateCommand, LOCAL, lineHere } from './gate';
import { allLinks, currentLink, readProject, stateDir, writeProject, type ProjectFile } from '../project';
import { bold, CliError, dim, flag, green, has, list, say, yellow, type Args } from '../ui';

const QUESTIONS: Array<{ key: keyof ProjectFile; ask: string; hint: string; many?: boolean }> = [
  { key: 'url', ask: 'Your site address', hint: 'clipten.com' },
  { key: 'brand', ask: 'What is it called, written exactly', hint: 'ClipTen' },
  { key: 'oneLine', ask: 'What does it do, in one line', hint: 'Keeps ten things on your clipboard at once' },
  { key: 'category', ask: 'What would someone search if they had never heard of you', hint: 'clipboard manager' },
  { key: 'audience', ask: 'Who gets the most from it', hint: 'support teams who paste the same things all day' },
  { key: 'unique', ask: 'What do you do that others don\'t (separate with commas)', hint: 'ten separate clipboards, a shortcut for each', many: true },
  { key: 'rivals', ask: 'Who do people compare you with (separate with commas)', hint: 'maccy.app, paste', many: true },
  { key: 'keywords', ask: 'Words your customers use that you\'d like to be found for (optional)', hint: '', many: true },
  { key: 'countries', ask: 'Countries that matter most (optional)', hint: 'US, IN', many: true },
];

/** A short interview. The answers make every later test sharper, and they stay in your repo. */
export async function initCommand(a: Args): Promise<void> {
  const current = readProject();
  const next: ProjectFile = { ...current };
  const fromFlags: Array<[keyof ProjectFile, string]> = [['url', 'url'], ['brand', 'brand'], ['oneLine', 'one-line'], ['category', 'category'], ['audience', 'audience'], ['language', 'language']];
  let anyFlag = false;
  for (const [key, name] of fromFlags) {
    const v = flag(a, name);
    if (v) {
      (next as Record<string, unknown>)[key] = v;
      anyFlag = true;
    }
  }
  for (const key of ['unique', 'rivals', 'keywords', 'countries'] as const) {
    const v = list(a, key);
    if (v) {
      (next as Record<string, unknown>)[key] = v;
      anyFlag = true;
    }
  }
  if (!anyFlag && process.stdin.isTTY && !has(a, 'yes')) {
    const rl = createInterface({ input: process.stdin, output: process.stdout });
    say(`${bold('A few quick questions.')} ${dim('Press Enter to skip any of them.')}`);
    say();
    for (const q of QUESTIONS) {
      const had = current[q.key];
      const shown = Array.isArray(had) ? had.join(', ') : (had as string | undefined);
      const hint = shown ? `[${shown}]` : q.hint ? dim(`e.g. ${q.hint}`) : '';
      const answer = (await rl.question(`${q.ask} ${hint}\n> `)).trim();
      if (answer) (next as Record<string, unknown>)[q.key] = q.many ? answer.split(',').map((s) => s.trim()).filter(Boolean) : answer;
      say();
    }
    rl.close();
  }
  writeProject(next);
  say(`${green('Saved ranktape.json.')} Keep it in your repo: your AI agent reads it too.`);
  if (next.url) say(`Next: npx ranktape test ${next.url}`);
}

function packageRoot(): string {
  let dir = dirname(fileURLToPath(import.meta.url));
  for (let i = 0; i < 5; i++) {
    if (existsSync(join(dir, 'skills', 'ranktape-grow', 'SKILL.md'))) return dir;
    dir = dirname(dir);
  }
  throw new CliError('The skill files are missing from this install.');
}

const SKILLS = ['ranktape-grow', 'ranktape-setup', 'seo-brain'];

const MARK_START = '<!-- ranktape:start -->';
const MARK_END = '<!-- ranktape:end -->';
/** What we wrote under our old name. It is replaced, never left next to the new: an AI reading both would run dead commands. */
const OLD_BLOCK = /<!-- omhuman:start -->[\s\S]*?<!-- omhuman:end -->/;
const OLD_SKILLS = ['omhuman-grow', 'omhuman-setup'];

/** The two moments that matter, for apps that read a rule but let no tool speak up by itself. */
const FIRST_LAST = (line: string) => `Before the first edit, get the steps for exactly that job: \`${line} job "<the owner's words>"\`.
Before you say it is done: \`${line} gate\`. Repair what it names, or ask the owner.`;

function block(path: string, line: string): string {
  return `${MARK_START}
## Connecting this site to RankTape

When asked to set up, install or connect RankTape, or to connect payments to it, follow \`${path.replace('ranktape-grow', 'ranktape-setup')}/SKILL.md\`.

## Any work on how this site is found

${FIRST_LAST(line)}

## Growing this site's search and AI traffic

When asked to improve SEO, AI search visibility, traffic, or to "grow this site", follow \`${path}/SKILL.md\` exactly.
It keeps the design as it is, works on a local branch, and never deploys without the owner's say-so.

## Writing pages and making SEO calls

Before writing or rewriting a page, planning content or links, or answering "will this rank?", read \`${path.replace('ranktape-grow', 'seo-brain')}/SKILL.md\`.
${MARK_END}
`;
}

function writeBlock(file: string, text: string): void {
  mkdirSync(dirname(file), { recursive: true });
  const before = existsSync(file) ? readFileSync(file, 'utf8') : '';
  const had = before.replace(OLD_BLOCK, before.includes(MARK_START) ? '' : `${MARK_START}${MARK_END}`);
  const start = had.indexOf(MARK_START);
  const end = had.indexOf(MARK_END);
  const next = start >= 0 && end > start ? `${had.slice(0, start)}${text.trim()}${had.slice(end + MARK_END.length)}` : `${had}${had && !had.endsWith('\n') ? '\n' : ''}${had ? '\n' : ''}${text}`;
  writeFileSync(file, next);
}

/** Our part out of a file, and the file with it when nothing else was in there. */
function dropBlock(file: string): boolean {
  if (!existsSync(file)) return false;
  const text = readFileSync(file, 'utf8');
  const start = text.indexOf(MARK_START);
  const end = text.indexOf(MARK_END);
  if (start < 0 || end < start) return false;
  const before = text.slice(0, start).replace(/\n+$/, '');
  const after = text.slice(end + MARK_END.length).replace(/^\n+/, '');
  const rest = [before, after].filter(Boolean).join('\n\n');
  if (rest) writeFileSync(file, rest.endsWith('\n') ? rest : `${rest}\n`);
  else rmSync(file);
  return true;
}

/** Teach your AI agent the full playbook, in the place each tool looks for it. */
export function skillCommand(a: Args): void {
  const sub = a._[0] ?? 'install';
  if (sub !== 'install') throw new CliError('Usage: ranktape skill install [--target claude|cursor|codex|copilot|all]');
  const root = packageRoot();
  const target = flag(a, 'target') ?? 'auto';
  const wanted = new Set<string>(target === 'all' ? ['claude', 'cursor', 'copilot', 'agents'] : target === 'auto' ? [] : target.split(',').map((t) => (t === 'codex' || t === 'gemini' ? 'agents' : t)));
  if (target === 'auto') {
    if (existsSync('.claude') || existsSync('CLAUDE.md')) wanted.add('claude');
    if (existsSync('.cursor') || existsSync('.cursorrules')) wanted.add('cursor');
    if (existsSync('.github')) wanted.add('copilot');
    wanted.add('agents');
    if (!wanted.has('claude') && !wanted.has('cursor')) wanted.add('claude');
  }
  for (const name of OLD_SKILLS) {
    for (const at of [join('.claude', 'skills', name), join('.agents', 'skills', name), join('.cursor', 'rules', `${name}.mdc`)]) rmSync(at, { recursive: true, force: true });
  }
  const done: string[] = [];
  if (wanted.has('claude')) {
    for (const name of SKILLS) cpSync(join(root, 'skills', name), join('.claude', 'skills', name), { recursive: true });
    done.push('.claude/skills/ranktape-setup, ranktape-grow and seo-brain (Claude Code)');
  }
  if (wanted.has('cursor') || wanted.has('copilot') || wanted.has('agents')) {
    mkdirSync(stateDir(), { recursive: true });
    // These tools need to read it from a file that's in your repo, so this one folder isn't ignored.
    for (const name of SKILLS) cpSync(join(root, 'skills', name), join('.agents', 'skills', name), { recursive: true });
  }
  const path = '.agents/skills/ranktape-grow';
  const line = flag(a, 'line') ?? lineHere();
  if (wanted.has('cursor')) {
    mkdirSync(join('.cursor', 'rules'), { recursive: true });
    writeFileSync(join('.cursor', 'rules', 'ranktape-grow.mdc'), `---\ndescription: Improve SEO, AI search visibility and traffic. Keeps the design, works locally, measures results.\nalwaysApply: false\n---\n\nFollow \`${path}/SKILL.md\` exactly.\n`);
    writeFileSync(join('.cursor', 'rules', 'ranktape-setup.mdc'), `---\ndescription: Set up RankTape analytics on this site and connect payments.\nalwaysApply: false\n---\n\nFollow \`.agents/skills/ranktape-setup/SKILL.md\` exactly.\n`);
    writeFileSync(join('.cursor', 'rules', 'seo-brain.mdc'), `---\ndescription: Write or rewrite a page, plan content, earn links, or answer "will this rank?" like a senior SEO.\nalwaysApply: false\n---\n\nFollow \`.agents/skills/seo-brain/SKILL.md\`.\n`);
    writeFileSync(join('.cursor', 'rules', 'ranktape.mdc'), `---\ndescription: Any work on how this site is found by people, Google or AI.\nalwaysApply: true\n---\n\nWhen the work is about how this site is found:\n${FIRST_LAST(line)}\n`);
    done.push('.cursor/rules (Cursor)');
  }
  if (wanted.has('copilot')) {
    writeBlock(join('.github', 'copilot-instructions.md'), block(path, line));
    done.push('.github/copilot-instructions.md (GitHub Copilot)');
  }
  if (wanted.has('agents')) {
    writeBlock('AGENTS.md', block(path, line));
    done.push('AGENTS.md (Codex and other agents)');
  }
  for (const d of done) say(`${green('✓')} ${d}`);
  if (has(a, 'quiet')) return;
  say();
  say('Now tell your agent: "Set up RankTape on this site." Or: "Grow this site. Keep my design, and work on a local branch."');
}

/** Take every guide of ours out again. What somebody else wrote in the same files stays, letter for letter. */
function skillsOut(): string[] {
  const out: string[] = [];
  for (const name of [...SKILLS, ...OLD_SKILLS, 'ranktape'])
    for (const at of [join('.claude', 'skills', name), join('.agents', 'skills', name), join('.cursor', 'rules', `${name}.mdc`)])
      if (existsSync(at)) {
        rmSync(at, { recursive: true, force: true });
        out.push(at);
      }
  for (const file of ['AGENTS.md', join('.github', 'copilot-instructions.md')]) if (dropBlock(file)) out.push(`our part of ${file}`);
  dropEmpty('.claude/skills', '.agents/skills', '.agents', '.cursor/rules');
  return out;
}

/**
 * ranktape brain: everything an AI app needs to work on a website like a senior SEO, in one command. The guides it reads,
 * the steps for the job at hand when the owner asks, and the check before it may say "done". It says what it wrote and
 * where, because it changes how somebody's AI behaves.
 */
export function brainCommand(a: Args): void {
  const sub = a._[0];
  if (sub === 'off') {
    const out = skillsOut();
    gateCommand({ _: ['off'], flags: {} });
    return void say(out.length ? `Taken out: ${out.join(', ')}.` : 'No guides of ours were in here.');
  }
  if (sub) throw new CliError('ranktape brain [--for claude,codex,gemini,cursor] [--action] · ranktape brain off');
  const asked = list(a, 'for');
  skillCommand({ _: ['install'], flags: { quiet: true, line: LOCAL(), ...(asked ? { target: asked.includes('all') ? 'all' : asked.join(',') } : {}) } });
  gateCommand({ _: ['install'], flags: a.flags });
  say();
  say(`Try it: open your AI here and say ${bold('"get my site found on Google"')}.`);
}

/** What's set up, and what would make the test sharper. */
export function doctorCommand(a: Args): void {
  const browser = findBrowser();
  const link = currentLink();
  const project = readProject();
  const major = Number(process.versions.node.split('.')[0]);
  const rows: Array<[string, boolean, string]> = [
    ['Node 20 or newer', major >= 20, `You have ${process.version}.`],
    ['A real browser', Boolean(browser), browser ? 'Used to compare your page with what people see, and to take a screenshot.' : 'Install Chrome for a sharper "Read" score. Everything else works without it.'],
    ['ranktape.json', Boolean(project.url || project.brand), project.url ? 'Your answers make the test sharper.' : 'Run `ranktape init`. Two minutes, and every later test gets sharper.'],
    ['Search rankings', Boolean(process.env.SERPER_API_KEY || process.env.BRAVE_API_KEY), process.env.SERPER_API_KEY ? 'Using your Serper key.' : process.env.BRAVE_API_KEY ? 'Using your Brave key.' : 'Optional. Set SERPER_API_KEY or BRAVE_API_KEY, or let your agent search (`ranktape tasks`).'],
    ['Phone speed', Boolean(process.env.PAGESPEED_API_KEY), process.env.PAGESPEED_API_KEY ? 'Using your Google key.' : 'Optional. A free key from Google: set PAGESPEED_API_KEY.'],
    ['Connected to RankTape', Boolean(link), link ? `${link.domain} at ${link.app}.` : `Optional. Run \`ranktape connect\` to track results.${allLinks().length ? ' You have other sites connected: run this in the right folder, or pass --site.' : ''}`],
  ];
  if (has(a, 'json')) return void say(JSON.stringify(rows.map(([name, ok, detail]) => ({ name, ok, detail }))));
  for (const [name, ok, detail] of rows) {
    say(`${ok ? green('✓') : yellow('·')} ${bold(name)}`);
    say(`  ${dim(detail)}`);
  }
}
