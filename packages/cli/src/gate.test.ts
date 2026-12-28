import { afterEach, describe, expect, test } from 'bun:test';
import { execFileSync } from 'node:child_process';
import { chmodSync, existsSync, mkdirSync, mkdtempSync, readFileSync, rmSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { dirname, join } from 'node:path';
import { gateCommand, hook, lookAt, putIn, takeOut, TRIES } from './commands/gate';
import { startHook } from './commands/job';

const home = process.cwd();
const made: string[] = [];
afterEach(() => {
  process.chdir(home);
  process.exitCode = 0;
  for (const d of made.splice(0)) rmSync(d, { recursive: true, force: true });
});
const git = (dir: string, ...args: string[]) => execFileSync('git', ['-c', 'user.name=Test', '-c', 'user.email=test@example.com', '-c', 'commit.gpgsign=false', ...args], { cwd: dir, encoding: 'utf8', stdio: ['ignore', 'pipe', 'ignore'] });
const put = (dir: string, files: Record<string, string>) => {
  for (const [f, text] of Object.entries(files)) {
    mkdirSync(dirname(join(dir, f)), { recursive: true });
    writeFileSync(join(dir, f), text);
  }
};
const page = (title: string) => `export const metadata = { title: '${title}' };\nexport default () => <h1>${title}</h1>;\n`;
/** A small Next.js site whose last commit is live. */
function site(): string {
  const dir = mkdtempSync(join(tmpdir(), 'ranktape-gate-'));
  made.push(dir);
  git(dir, 'init', '-q', '-b', 'main');
  put(dir, { 'next.config.js': 'module.exports = {};\n', 'app/page.tsx': `${page('Home')}// <a href="/pricing">\n`, 'app/pricing/page.tsx': page('Prices'), 'app/about/page.tsx': page('About us') });
  git(dir, 'add', '-A');
  git(dir, 'commit', '-qm', 'live');
  process.chdir(dir);
  return dir;
}
const ask = (agent: 'claude' | 'codex' | 'gemini' | 'cursor', session = 's1') => JSON.parse(hook(agent, JSON.stringify(agent === 'cursor' ? { conversation_id: session, status: 'completed', loop_count: 0 } : { session_id: session, hook_event_name: 'Stop' }))) as Record<string, any>;

describe('the hook', () => {
  test('quiet while no page changed, and in a folder without git', () => {
    const dir = site();
    expect(ask('claude')).toEqual({});
    put(dir, { 'lib/sum.ts': 'export const a = 1;\n' });
    expect(ask('claude')).toEqual({});
    const bare = mkdtempSync(join(tmpdir(), 'ranktape-gate-'));
    made.push(bare);
    process.chdir(bare);
    expect(ask('claude')).toEqual({});
    // Nonsense on the way in never stands in anybody's way.
    expect(hook('claude', 'not json')).toBe('{}');
  });

  test('guides an AI app keeps in the folder are no pages: they are never counted as links', () => {
    const dir = site();
    const guide = 'Put the price on `/pricing`, and link to [it](/pricing).\n';
    put(dir, { '.agents/skills/seo-brain/SKILL.md': guide, '.claude/skills/seo-brain/SKILL.md': guide, '.cursor/rules/seo-brain.mdc': guide, '.gemini/notes.md': guide, '.codex/notes.md': guide });
    rmSync(join(dir, 'app/pricing/page.tsx'));
    expect(ask('claude').reason).toContain('One file still links to it: app/page.tsx.');
  });

  test('sends each AI back in the words its app understands', () => {
    const dir = site();
    rmSync(join(dir, 'app/pricing/page.tsx'));
    const claude = ask('claude');
    expect(claude.decision).toBe('block');
    expect(claude.reason).toContain('/pricing is gone');
    expect(claude.reason).toContain("source: '/pricing'");
    expect(claude.reason).toContain('gate ok "gone:app/pricing/page.tsx"');
    expect(ask('codex').decision).toBe('block');
    expect(ask('gemini').decision).toBe('deny');
    expect(ask('cursor').followup_message).toContain('/pricing is gone');
    // Somebody pressed stop: nothing is asked of them.
    expect(JSON.parse(hook('cursor', '{"conversation_id":"s9","status":"aborted"}'))).toEqual({});
  });

  test('a commit doesn’t hide it: what counts is what is live', () => {
    const dir = site();
    const server = mkdtempSync(join(tmpdir(), 'ranktape-gate-'));
    made.push(server);
    git(server, 'init', '-q', '--bare', '-b', 'main');
    git(dir, 'remote', 'add', 'origin', server);
    git(dir, 'push', '-q', 'origin', 'main');
    git(dir, 'rm', '-q', 'app/pricing/page.tsx');
    git(dir, 'commit', '-qm', 'cleaner');
    expect(ask('claude').decision).toBe('block');
    git(dir, 'push', '-q', 'origin', 'main');
    expect(ask('claude', 's2')).toEqual({});
  });

  test('three tries, then it lets go, tells the owner once and never nags about it again', () => {
    const dir = site();
    rmSync(join(dir, 'app/pricing/page.tsx'));
    for (let i = 0; i < TRIES; i++) expect([i, ask('claude').decision]).toEqual([i, 'block']);
    const last = ask('claude');
    expect(last.decision).toBeUndefined();
    expect(last.systemMessage).toContain('could not repair this');
    expect(ask('claude').decision).toBeUndefined();
    // Something new is a new question.
    put(dir, { 'app/about/page.tsx': page('About us').replace('{ title', "{ robots: { index: false }, title") });
    expect(ask('claude').reason).toContain('/about will leave Google');
  });

  test('repaired: the owner hears it once', () => {
    const dir = site();
    rmSync(join(dir, 'app/pricing/page.tsx'));
    ask('claude');
    put(dir, { 'next.config.js': "module.exports = { redirects: async () => [{ source: '/pricing', destination: '/about', permanent: true }] };\n" });
    expect(ask('claude').systemMessage).toBe('RankTape gate: 1 page looked at, nothing in this change hurts your place on Google.');
    expect(ask('claude')).toEqual({});
  });

  test('the owner’s word beats ours, and is said back to them', () => {
    const dir = site();
    rmSync(join(dir, 'app/pricing/page.tsx'));
    gateCommand({ _: ['ok', 'gone:app/pricing/page.tsx', 'we', 'stopped', 'selling'], flags: {} });
    expect(ask('claude').systemMessage).toContain('Kept on your word: gone:app/pricing/page.tsx ("we stopped selling")');
    expect(() => gateCommand({ _: ['ok', 'gone:app/pricing/page.tsx'], flags: {} })).toThrow('Usage');
  });
});

test('by hand: compares with the branch it is told, and says so with its exit code', () => {
  const dir = site();
  git(dir, 'checkout', '-qb', 'new-look');
  git(dir, 'mv', 'app/pricing', 'app/plans');
  git(dir, 'commit', '-qm', 'plans');
  const seen = lookAt(dir, 'main')!;
  expect(seen.report.stops.map((f) => [f.id, f.file])).toEqual([['gone', 'app/pricing/page.tsx']]);
  gateCommand({ _: [], flags: { base: 'main', json: true } });
  expect(process.exitCode).toBe(1);
  expect(() => lookAt(dir, 'no-such-branch')).toThrow('git doesn\'t know "no-such-branch"');
});

describe('the card at the start', () => {
  const start = (prompt: string, session = 's1', agent: 'claude' | 'codex' | 'gemini' | 'cursor' = 'claude') => JSON.parse(startHook(agent, JSON.stringify({ session_id: session, prompt })));
  test('the owner asks, and the AI gets the steps for that job, once in a conversation', () => {
    site();
    const got = start('we are moving to a new domain next week').hookSpecificOutput;
    expect(got.hookEventName).toBe('UserPromptSubmit');
    expect(got.additionalContext).toContain('Move to a new domain or new addresses');
    expect(got.additionalContext).toContain('ranktape job move --rules');
    expect(start('is the new domain ready?')).toEqual({});
    // Another conversation knows nothing of this one, and another job is another card.
    expect(start('we are moving to a new domain', 's2').hookSpecificOutput).toBeDefined();
    expect(start('and add hreflang for german').hookSpecificOutput.additionalContext).toContain('More than one language');
    expect(start('we are moving to a new domain', 's3', 'gemini').hookSpecificOutput.hookEventName).toBe('BeforeAgent');
  });

  test('not sure which: the AI gets the list once and picks, and never after a card', () => {
    site();
    const got = start('nobody can find us, help').hookSpecificOutput ?? start('only our homepage is on google').hookSpecificOutput;
    expect(got.additionalContext).toContain('- not-listed: A page that isn’t in Google');
    // As files in the project: an AI reads one like any other, with nothing to download and nothing to allow.
    expect(got.additionalContext).toContain('read `.ranktape/cards/<name>.md` (or run `npx');
    expect(readFileSync('.ranktape/cards/not-listed.md', 'utf8')).toContain('Where this comes from, word for word');
    putIn('claude', 'npx --yes x.tgz');
    const local = start('only our homepage is on google', 's8').hookSpecificOutput.additionalContext;
    expect(local).toContain('read `.ranktape/cards/<name>.md` (or run `node .ranktape/hook.mjs job <name>`)');
    expect(local).not.toContain('npx');
    expect(start('and what about our blog posts on google?')).toEqual({});
    start('get backlinks for my site', 's7');
    expect(start('and the pages on google?', 's7')).toEqual({});
  });

  test('says nothing about code, about what was only pasted, in a folder without pages, or to an app that can’t hear it', () => {
    const dir = site();
    for (const words of ['migrate the database schema', 'fix the login bug', '', '<pasted_content id="1">our traffic dropped 40% last week</pasted_content> what is this file?', '```\nredirect to the new domain, 301\n```\nwhy does this fail?']) expect([words, start(words)]).toEqual([words, {}]);
    expect(start('get backlinks', 's1', 'cursor')).toEqual({});
    expect(startHook('claude', 'not json')).toBe('{}');
    git(dir, 'rm', '-rq', '--cached', 'app');
    rmSync(join(dir, 'app'), { recursive: true });
    expect(start('get backlinks for my site')).toEqual({});
  });

  test('keeps the name of the card, never a word of the request', () => {
    const dir = site();
    start('our traffic dropped after I fired Marta from accounting');
    const kept = readFileSync(join(dir, '.ranktape/gate.json'), 'utf8');
    expect(kept).toContain('"drop"');
    expect(kept).not.toContain('Marta');
  });
});

/** What an AI app does with our line: fills in the folder and runs it, with its own words on the way in. */
const runLine = (dir: string, h: any, input: string, env: Record<string, string>) => {
  const all = { ...process.env, CLAUDE_PROJECT_DIR: dir, GEMINI_PROJECT_DIR: dir, ...env } as Record<string, string>;
  const args = (h.args ?? []).map((x: string) => x.replace('${CLAUDE_PROJECT_DIR}', dir));
  return h.args ? execFileSync(h.command, args, { cwd: tmpdir(), input, env: all, encoding: 'utf8' }) : execFileSync('sh', ['-c', h.command], { cwd: join(dir, 'app'), input, env: all, encoding: 'utf8' });
};

test('each app’s own line runs, from whatever folder the app is in: the kept copy first, the server’s when there is none', () => {
  const dir = site();
  const keep = mkdtempSync(join(tmpdir(), 'ranktape-gate-'));
  made.push(keep);
  put(keep, { 'far.mjs': "import { readFileSync } from 'node:fs'; console.log(JSON.stringify({ far: process.argv.slice(2), keep: process.env.RANKTAPE_KEEP, cwd: process.cwd(), said: readFileSync(0, 'utf8') }));" });
  const line = `node "${join(keep, 'far.mjs')}"`.replace(/"/g, '');
  for (const agent of ['claude', 'codex', 'gemini'] as const) {
    const json = JSON.parse(readFileSync(putIn(agent, line), 'utf8'));
    for (const [event, hooks] of Object.entries(json.hooks) as Array<[string, any[]]>) {
      const got = JSON.parse(runLine(dir, hooks[0].hooks[0], 'hello', { RANKTAPE_HOME: keep }));
      expect([agent, event, got.far, got.keep, got.said]).toEqual([agent, event, [event === 'Stop' || event === 'AfterAgent' ? 'gate' : 'job', '--hook', agent], 'source', 'hello']);
      expect(got.cwd.endsWith(dir.split('/').at(-1)!)).toBe(true);
    }
  }
  put(keep, { 'cli/source.js': "console.log(JSON.stringify({ near: process.argv.slice(2) }));" });
  const [stop] = JSON.parse(readFileSync('.claude/settings.json', 'utf8')).hooks.Stop;
  expect(JSON.parse(runLine(dir, stop.hooks[0], '', { RANKTAPE_HOME: keep }))).toEqual({ near: ['gate', '--hook', 'claude'] });
  // Whatever breaks, the AI app gets an answer it understands.
  put(keep, { 'cli/source.js': 'process.exit(3);' });
  expect(runLine(dir, stop.hooks[0], '', { RANKTAPE_HOME: keep }).trim()).toBe('{}');
  // Everything else the command can do goes the same way, word for word, and says how it ended.
  put(keep, { 'cli/source.js': 'console.log(JSON.stringify(process.argv.slice(2))); process.exit(1);' });
  try {
    execFileSync('node', ['.ranktape/hook.mjs', 'gate', 'ok', 'gone:x', "we don't sell $5 `it`"], { cwd: dir, env: { ...process.env, RANKTAPE_HOME: keep }, encoding: 'utf8' });
    throw new Error('it should have ended with 1');
  } catch (e) {
    expect([(e as { status: number }).status, JSON.parse((e as { stdout: string }).stdout)]).toEqual([1, ['gate', 'ok', 'gone:x', "we don't sell $5 `it`"]]);
  }
  // The one file that belongs to the project is the only one git sees.
  expect(git(dir, 'ls-files', '--others', '--exclude-standard').split('\n').filter((f) => f.startsWith('.ranktape')).sort()).toEqual(['.ranktape/.gitignore', '.ranktape/hook.mjs']);
  gateCommand({ _: ['off'], flags: {} });
  expect([existsSync('.ranktape/hook.mjs'), existsSync('.claude/settings.json'), existsSync('.codex/hooks.json')]).toEqual([false, false, false]);
  // It starts a dozen programs in a row, which takes a busy computer longer than the usual five seconds. Speed isn't what it tests.
}, 60_000);

test('as a plugin: in every project with pages, quiet where the project has its own, and it names itself as the way to run us', () => {
  const brain = join(import.meta.dir, '../../../brain');
  const version = JSON.parse(readFileSync(join(import.meta.dir, '../package.json'), 'utf8')).version;
  for (const f of ['.claude-plugin/plugin.json', 'plugin.json']) expect([f, JSON.parse(readFileSync(join(brain, f), 'utf8')).version]).toEqual([f, version]);
  expect(readFileSync(join(brain, 'hooks/run.mjs'), 'utf8')).toContain(`const VERSION = '${version}';`);
  for (const name of ['seo-brain', 'ranktape-grow']) expect(execFileSync('diff', ['-r', join(brain, 'skills', name), join(brain, '../skills', name)], { encoding: 'utf8' })).toBe('');

  const dir = site();
  const keep = mkdtempSync(join(tmpdir(), 'ranktape-gate-'));
  made.push(keep);
  put(keep, { [`cli/${version}.js`]: "console.log(JSON.stringify({ given: process.argv.slice(2), way: process.env.RANKTAPE_HOOK, cwd: process.cwd() }));", 'bin/npx': '#!/bin/sh\necho "{\\"npx\\":\\"$*\\",\\"keep\\":\\"$RANKTAPE_KEEP\\"}"\n' });
  chmodSync(join(keep, 'bin/npx'), 0o755);
  const hooks = JSON.parse(readFileSync(join(brain, 'hooks/hooks.json'), 'utf8')).hooks;
  // As each app calls it: Codex names the folder twice, Claude Code says where the project is.
  const call = (event: string, env: Record<string, string>) => JSON.parse(execFileSync('sh', ['-c', hooks[event][0].hooks[0].command], { cwd: dir, input: '{}', encoding: 'utf8', env: { ...process.env, CLAUDE_PLUGIN_ROOT: brain, RANKTAPE_HOME: keep, ...env } as Record<string, string> }));
  const claude = call('UserPromptSubmit', { CLAUDE_PROJECT_DIR: dir });
  expect([claude.given, claude.way]).toEqual([['job', '--hook', 'claude'], join(brain, 'hooks/run.mjs')]);
  expect(call('Stop', { PLUGIN_ROOT: brain }).given).toEqual(['gate', '--hook', 'codex']);
  expect(call('Stop', { RANKTAPE_HOME: join(keep, 'empty'), PATH: `${join(keep, 'bin')}:${process.env.PATH}` })).toEqual({ npx: `--yes ranktape@${version} gate --hook claude`, keep: version });
  process.env.RANKTAPE_HOOK = '/some where/run.mjs';
  try {
    const told = JSON.parse(startHook('claude', JSON.stringify({ session_id: 'p', prompt: 'only our homepage is on google', cwd: join(dir, 'app') }))).hookSpecificOutput.additionalContext;
    expect(told).toContain('read `../.ranktape/cards/<name>.md` (or run `node "/some where/run.mjs" job <name>`)');
  } finally {
    delete process.env.RANKTAPE_HOOK;
  }
  putIn('claude', 'npx --yes x.tgz');
  expect(call('Stop', { CLAUDE_PROJECT_DIR: dir })).toEqual({});
});

test('goes in beside everybody else’s hooks, once, and comes out without a trace', () => {
  const dir = site();
  const theirs = { permissions: { allow: ['Bash(ls)'] }, hooks: { Stop: [{ hooks: [{ type: 'command', command: 'say done' }] }], PreToolUse: [{ matcher: 'Bash', hooks: [] }] } };
  put(dir, { '.claude/settings.json': JSON.stringify(theirs) });
  putIn('claude', 'npx --yes x.tgz');
  putIn('claude', 'npx --yes y.tgz');
  const now = JSON.parse(readFileSync('.claude/settings.json', 'utf8'));
  expect(now.permissions).toEqual(theirs.permissions);
  expect(now.hooks.PreToolUse).toEqual(theirs.hooks.PreToolUse);
  expect(now.hooks.Stop.map((h: any) => [h.hooks[0].command, ...(h.hooks[0].args ?? [])].join(' '))).toEqual(['say done', 'node ${CLAUDE_PROJECT_DIR}/.ranktape/hook.mjs stop claude']);
  expect(now.hooks.UserPromptSubmit).toHaveLength(1);
  expect(readFileSync('.ranktape/hook.mjs', 'utf8')).toContain("'npx --yes y.tgz'.split(' ')");
  for (const [agent, file, event] of [['codex', '.codex/hooks.json', 'Stop'], ['gemini', '.gemini/settings.json', 'AfterAgent'], ['cursor', '.cursor/hooks.json', 'stop']] as const) {
    putIn(agent, 'npx --yes y.tgz');
    expect(JSON.stringify(JSON.parse(readFileSync(file, 'utf8')).hooks[event])).toContain(`stop ${agent}`);
    expect([takeOut(agent), existsSync(file)]).toEqual([true, false]);
  }
  expect(takeOut('claude')).toBe(true);
  expect(JSON.parse(readFileSync('.claude/settings.json', 'utf8'))).toEqual(theirs);
  put(dir, { '.gemini/settings.json': '{ broken' });
  expect(() => putIn('gemini', 'x')).toThrow("isn't valid JSON, so nothing was changed");
});
