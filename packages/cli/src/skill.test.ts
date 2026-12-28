import { afterEach, expect, test } from 'bun:test';
import { existsSync, mkdtempSync, readFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { skillCommand } from './commands/setup';

const home = process.cwd();
afterEach(() => process.chdir(home));

test('skill install puts the SEO brain next to the other skills, for Claude Code and for every other agent', () => {
  const dir = mkdtempSync(join(tmpdir(), 'omh-skill-'));
  process.chdir(dir);
  skillCommand({ _: ['install'], flags: { target: 'all' } });
  for (const base of ['.claude/skills', '.agents/skills']) {
    expect(existsSync(join(dir, base, 'seo-brain', 'SKILL.md'))).toBe(true);
    expect(existsSync(join(dir, base, 'seo-brain', 'references', 'writing.md'))).toBe(true);
  }
  expect(readFileSync(join(dir, '.cursor', 'rules', 'seo-brain.mdc'), 'utf8')).toContain('.agents/skills/seo-brain/SKILL.md');
  expect(readFileSync(join(dir, 'AGENTS.md'), 'utf8')).toContain('.agents/skills/seo-brain/SKILL.md');
});

test('the copy the CLI ships is the same as skills/, file by file', () => {
  const root = join(import.meta.dir, '..', '..', '..');
  const files = (at: string) => new Map([...new Bun.Glob('**/*').scanSync({ cwd: join(root, at) })].map((f): [string, string] => [f, readFileSync(join(root, at, f), 'utf8')]));
  const [ours, shipped] = [files('skills'), files('packages/cli/skills')];
  expect([...shipped.keys()].sort()).toEqual([...ours.keys()].sort());
  expect([...ours].filter(([f, text]) => shipped.get(f) !== text).map(([f]) => f)).toEqual([]);
});
