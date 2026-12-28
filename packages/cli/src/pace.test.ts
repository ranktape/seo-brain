import { describe, expect, test } from 'bun:test';
import { execFileSync } from 'node:child_process';
import { mkdirSync, mkdtempSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { dirname, join } from 'node:path';
import { isPageFile, liveFromGit, paceCommand, plannedFromGit } from './commands/pace';
import { parseArgs } from './ui';

const DAY = 24 * 60 * 60 * 1000;

/** A real git folder whose pages were committed on the given days ago. */
function site(commits: Array<{ daysAgo: number; files: string[] }>): string {
  const dir = mkdtempSync(join(tmpdir(), 'omh-pace-'));
  const run = (args: string[], date?: string) =>
    execFileSync('git', args, { cwd: dir, stdio: 'ignore', env: { ...process.env, GIT_AUTHOR_DATE: date ?? '', GIT_COMMITTER_DATE: date ?? '', GIT_AUTHOR_NAME: 't', GIT_AUTHOR_EMAIL: 't@t', GIT_COMMITTER_NAME: 't', GIT_COMMITTER_EMAIL: 't@t' } });
  run(['init', '-q']);
  for (const c of commits) {
    for (const f of c.files) {
      mkdirSync(dirname(join(dir, f)), { recursive: true });
      writeFileSync(join(dir, f), `# ${f}\n`);
    }
    run(['add', '-A']);
    run(['commit', '-q', '-m', 'pages'], new Date(Date.now() - c.daysAgo * DAY).toISOString());
  }
  return dir;
}

describe('which files are pages', () => {
  test('content and route files count; components, layouts, APIs and tests do not', () => {
    for (const p of ['content/blog/first.md', 'src/content/posts/a.mdx', 'app/pricing/page.tsx', 'pages/about.tsx', 'src/pages/index.astro', 'src/routes/docs/+page.svelte']) expect(isPageFile(p)).toBe(true);
    for (const p of ['src/components/Nav.tsx', 'app/layout.tsx', 'pages/_app.tsx', 'pages/api/hello.ts', 'README.md', 'app/pricing/page.test.tsx', 'content/blog/cover.png']) expect(isPageFile(p)).toBe(false);
  });
});

describe('ranktape pace on a real git folder', () => {
  test('first-commit dates are read, new drafts are found, and a fourth page in a full week must wait', async () => {
    const dir = site([
      { daysAgo: 120, files: Array.from({ length: 10 }, (_, i) => `content/blog/old-${i}.md`) },
      { daysAgo: 5, files: ['content/blog/new-1.md'] },
      { daysAgo: 3, files: ['content/blog/new-2.md'] },
      { daysAgo: 1, files: ['content/blog/new-3.md', 'src/components/Card.tsx'] },
    ]);
    const fromGit = liveFromGit(dir)!;
    expect(fromGit.files).toBe(13);
    writeFileSync(join(dir, 'content/blog/draft-a.md'), '# a\n');
    writeFileSync(join(dir, 'content/blog/draft-b.md'), '# b\n');
    expect(plannedFromGit(dir).sort()).toEqual(['content/blog/draft-a.md', 'content/blog/draft-b.md']);

    const write = process.stdout.write.bind(process.stdout);
    let out = '';
    process.stdout.write = ((s: string) => ((out += s), true)) as typeof process.stdout.write;
    try {
      await paceCommand(parseArgs(['--json']), undefined, dir);
    } finally {
      process.stdout.write = write;
    }
    const r = JSON.parse(out);
    expect([r.weekCap, r.addedWeek, r.allowed, r.verdict]).toEqual([3, 3, 0, 'slow']);
    expect(r.planned.length).toBe(2);
    expect(process.exitCode).toBe(1);
    process.exitCode = 0;
  });

  test('outside a git folder, it says how to run it instead of guessing', async () => {
    await expect(paceCommand(parseArgs([]), undefined, mkdtempSync(join(tmpdir(), 'omh-nogit-')))).rejects.toThrow(/isn't a git repository/);
  });
});
