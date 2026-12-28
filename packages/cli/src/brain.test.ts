import { afterEach, expect, test } from 'bun:test';
import { execFileSync } from 'node:child_process';
import { mkdirSync, mkdtempSync, readdirSync, readFileSync, rmSync, statSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { brainCommand } from './commands/setup';

const home = process.cwd();
const made: string[] = [];
afterEach(() => {
  process.chdir(home);
  for (const d of made.splice(0)) rmSync(d, { recursive: true, force: true });
});
/** Every file with its words, git's own aside. */
const all = (dir: string, at = ''): Record<string, string> =>
  Object.assign({}, ...readdirSync(join(dir, at)).filter((f) => f !== '.git').map((f) => (statSync(join(dir, at, f)).isDirectory() ? all(dir, join(at, f)) : { [join(at, f)]: readFileSync(join(dir, at, f), 'utf8') })));

test('one command puts the guides, the cards and the gate in; one takes them out and leaves the rest as it was', () => {
  const dir = mkdtempSync(join(tmpdir(), 'ranktape-brain-'));
  made.push(dir);
  process.chdir(dir);
  execFileSync('git', ['init', '-q'], { cwd: dir });
  mkdirSync('.claude');
  writeFileSync('.claude/settings.json', `${JSON.stringify({ permissions: { allow: ['Bash(ls)'] }, hooks: { Stop: [{ hooks: [{ type: 'command', command: 'say done' }] }] } }, null, 2)}\n`);
  writeFileSync('AGENTS.md', '# Ours\n\nUse tabs.\n');
  const before = all(dir);

  brainCommand({ _: [], flags: { for: 'claude,codex,gemini,cursor' } });
  const now = all(dir);
  expect(Object.keys(now)).toContain('.claude/skills/seo-brain/SKILL.md');
  expect(now['AGENTS.md']).toStartWith('# Ours\n\nUse tabs.\n');
  expect(now['AGENTS.md']).toContain('job "<the owner\'s words>"');
  for (const f of ['.claude/settings.json', '.codex/hooks.json', '.gemini/settings.json', '.cursor/hooks.json']) expect([f, now[f]!.includes('.ranktape/hook.mjs')]).toEqual([f, true]);
  expect(now['.claude/settings.json']).toContain('say done');
  // Run twice, it is in there once.
  brainCommand({ _: [], flags: { for: 'claude,codex,gemini,cursor' } });
  expect(all(dir)).toEqual(now);

  brainCommand({ _: ['off'], flags: {} });
  expect(all(dir)).toEqual(before);
  // No empty folder of ours either.
  expect(readdirSync(dir).sort()).toEqual(['.claude', '.git', 'AGENTS.md']);
  // What another command wrote stays, and git doesn't see it.
  brainCommand({ _: [], flags: { for: 'claude' } });
  writeFileSync('.ranktape/theme.json', '{}');
  brainCommand({ _: ['off'], flags: {} });
  expect(readdirSync('.ranktape').sort()).toEqual(['.gitignore', 'theme.json']);
  expect(execFileSync('git', ['status', '--porcelain', '.ranktape'], { cwd: dir, encoding: 'utf8' })).toBe('');
  expect(() => brainCommand({ _: ['on'], flags: {} })).toThrow('ranktape brain');
});
