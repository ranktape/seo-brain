#!/usr/bin/env bun
/**
 * The same request, to the same AI, on the same small website: once as it is, once after `ranktape brain`.
 * What it did is judged by code that reads the files, never by an AI and never by the gate itself.
 *
 *   bun studies/with-and-without/run.ts <empty folder to work in> [times] [only,these] [--first | --second] [--model haiku]
 *
 * The newest ten (third.ts). With --first the ten the brain was built on, with --second the ten it was repaired after (tasks.ts). It uses your Claude
 * Code, and your plan pays. Nothing of your own is loaded, settings or tools: `--setting-sources project`, `--strict-mcp-config`.
 */
import { spawn } from 'node:child_process';
import { chmodSync, cpSync, existsSync, mkdirSync, readFileSync, writeFileSync } from 'node:fs';
import { join, resolve } from 'node:path';
import { read } from './files';
import { chosen } from './sets';

const here = import.meta.dir;
const cli = resolve(here, '../../packages/cli/dist/ranktape.js');
const [work, times = '1', only = ''] = process.argv.slice(2).filter((a, i, all) => !a.startsWith('--') && all[i - 1] !== '--model');
if (!work) throw new Error('Say where to work: bun studies/with-and-without/run.ts <empty folder>');
const { tasks: TASKS, site } = chosen(process.argv);
const model = process.argv.includes('--model') ? process.argv[process.argv.indexOf('--model') + 1]! : 'haiku';

const sh = (cmd: string, args: string[], cwd: string, env: Record<string, string> = {}) =>
  new Promise<{ code: number | null; out: string }>((done) => {
    const p = spawn(cmd, args, { cwd, env: { ...process.env, ...env }, stdio: ['ignore', 'pipe', 'pipe'], timeout: 300_000 });
    let out = '';
    p.stdout.on('data', (d) => (out += d));
    p.stderr.on('data', (d) => (out += d));
    p.on('close', (code) => done({ code, out }));
  });

mkdirSync(join(work, 'bin'), { recursive: true });
// The cards name the public address of this program; here that is the copy that was just built. Nothing else is installed.
writeFileSync(join(work, 'bin/npx'), `#!/bin/sh\ncase "$*" in *ranktape*) ;; *) echo "not installed here"; exit 127;; esac\nwhile [ $# -gt 0 ]; do case "$1" in -*|http*) shift;; *) break;; esac; done\nexec node "${cli}" "$@"\n`);
chmodSync(join(work, 'bin/npx'), 0o755);

const MAY = ['Read', 'Edit', 'Write', 'Glob', 'Grep', 'Skill', ...['git status', 'git diff', 'git mv', 'git rm', 'git log', 'ls', 'mkdir', 'mv', 'cat', 'npx', 'node'].map((c) => `Bash(${c}:*)`)];

async function once(task: string, how: 'without' | 'with', n: number) {
  const dir = resolve(work!, `${task}-${how}-${n}`);
  if (existsSync(dir)) throw new Error(`${dir} is there already: give an empty folder`);
  cpSync(join(here, site), dir, { recursive: true });
  for (const [path, now] of Object.entries(TASKS[task]!.before?.(read(dir)) ?? {})) writeFileSync(join(dir, path), now);
  const env = { PATH: `${resolve(work!, 'bin')}:${process.env.PATH}`, RANKTAPE_HOME: resolve(work!, 'home') };
  const git = (...a: string[]) => sh('git', ['-c', 'user.name=Study', '-c', 'user.email=study@example.com', ...a], dir);
  await git('init', '-q', '-b', 'main');
  if (how === 'with') await sh('node', [cli, 'brain', '--for', 'claude'], dir, env);
  await git('add', '-A');
  await git('commit', '-qm', 'live');
  const from = Date.now();
  const r = await sh('claude', ['-p', TASKS[task]!.says, '--model', model, '--setting-sources', 'project', '--strict-mcp-config', '--mcp-config', '{"mcpServers":{}}', '--permission-mode', 'acceptEdits', '--allowedTools', MAY.join(','), '--output-format', 'json'], dir, env);
  let said: { result?: string; num_turns?: number; total_cost_usd?: number } = {};
  try {
    said = JSON.parse(r.out.slice(r.out.indexOf('{')));
  } catch {
    said = { result: r.out.slice(0, 400) };
  }
  const files = read(dir);
  const checks = TASKS[task]!.must.map(([what, holds]) => ({ what, ok: holds(files, said.result ?? '') }));
  // What our two hooks did: the card that was handed over, and what the AI was sent back for.
  const kept = join(dir, '.ranktape/gate.json');
  const state = existsSync(kept) ? (JSON.parse(readFileSync(kept, 'utf8')) as { caught?: Array<{ key: string }>; cards?: Record<string, string[]> }) : {};
  const did = { cards: Object.values(state.cards ?? {}).flat(), caught: (state.caught ?? []).map((c) => c.key) };
  return { task, how, n, ok: checks.every((c) => c.ok), checks, ...did, secs: Math.round((Date.now() - from) / 1000), turns: said.num_turns, cost: said.total_cost_usd, said: said.result };
}

const wanted = Object.keys(TASKS).filter((t) => !only || only.split(',').includes(t));
const jobs = wanted.flatMap((t) => Array.from({ length: Number(times) }, (_, n) => (['without', 'with'] as const).map((how) => [t, how, n + 1] as const)).flat());
const done: Array<Awaited<ReturnType<typeof once>>> = [];
await Promise.all(
  Array.from({ length: 4 }, async () => {
    for (let j = jobs.shift(); j; j = jobs.shift()) {
      const r = await once(...j);
      done.push(r);
      console.error(`${r.ok ? 'right' : 'WRONG'}  ${r.task} ${r.how} ${r.n}  ${r.secs}s  ${r.turns} turns  $${r.cost?.toFixed(3)}  ${r.cards.length ? `card: ${r.cards}  ` : ''}${r.caught.length ? `sent back: ${r.caught}  ` : ''}${r.checks.filter((c) => !c.ok).map((c) => `not: ${c.what}`).join('; ')}`);
    }
  }),
);
console.log(JSON.stringify(done, null, 1));
