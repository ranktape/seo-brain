import { describe, expect, test } from 'bun:test';
import { spawnSync } from 'node:child_process';
import { mkdtempSync, readdirSync, rmSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';

const MAIN = join(import.meta.dir, 'main.ts');

/** Commands that change something when they run: asking about them must not run them. */
const ACTING = ['earth', 'setup', 'install', 'pay', 'reads', 'init', 'theme', 'skill', 'connect', 'disconnect', 'publish', 'deploy', 'agent', 'leave', 'private', 'data', 'test', 'run'];

describe('asking for help never runs the command', () => {
  for (const command of ACTING) {
    for (const flag of ['--help', '-h']) {
      test(`${command} ${flag}`, () => {
        const home = mkdtempSync(join(tmpdir(), 'omh-help-'));
        const work = mkdtempSync(join(tmpdir(), 'omh-help-work-'));
        try {
          const r = spawnSync('bun', ['run', MAIN, command, flag], {
            cwd: work,
            encoding: 'utf8',
            timeout: 15_000,
            env: { ...process.env, RANKTAPE_HOME: home, BROWSER: 'none', CI: '1' },
          });
          expect(r.status).toBe(0);
          expect(r.stdout).toContain('ranktape setup [site]');
          expect(readdirSync(work)).toEqual([]);
        } finally {
          rmSync(home, { recursive: true, force: true });
          rmSync(work, { recursive: true, force: true });
        }
      });
    }
  }
});
