/**
 * Runs the gate over the real history of public websites: each commit as if an AI had just made it. How often would it
 * have stopped, and for what? Read the stops by hand afterwards; that is the only way to know whether it was right.
 *
 *   bun studies/gate/replay.ts <folder with clones> [commits a website, 300] [only,these] > stops.jsonl
 *
 * Nothing is opened but the folders: clone them first (git clone --depth 400 https://github.com/owner/site).
 */
import { spawnSync } from 'node:child_process';
import { readdirSync } from 'node:fs';
import { join } from 'node:path';
import { gate, isHtmlPage, isPageFile, isShared, saysMoves, type GateChange } from '../../packages/engine/src/index';

const [folder = '.', many = '300'] = process.argv.slice(2);
const only = process.argv[4]?.split(',');
const git = (cwd: string, ...args: string[]) => spawnSync('git', args, { cwd, encoding: 'utf8', maxBuffer: 1 << 28 }).stdout ?? '';
const SKIP = /(^|\/)(node_modules|\.next|dist|build|out|coverage|vendor)\//;
const about = (p: string) => !SKIP.test(p) && (isPageFile(p) || isHtmlPage(p) || isShared(p) || saysMoves(p) || /(^|\/)(robots|sitemap)\.\w+$/i.test(p));

for (const site of readdirSync(folder, { withFileTypes: true }).filter((d) => d.isDirectory() && (!only || only.includes(d.name))).map((d) => d.name)) {
  const cwd = join(folder, site);
  const from = Date.now();
  const s = { commits: 0, stopped: 0, pages: 0 };
  const out: string[] = [];
  // The oldest commit of a shallow clone has no parent to compare with.
  const commits = git(cwd, 'log', '--no-merges', '--format=%H %P', '-n', many).trim().split('\n').filter((l) => l.split(' ').length === 2);
  for (const line of commits) {
    const [now, was] = line.split(' ') as [string, string];
    const parts = git(cwd, 'diff', '--name-status', '-M', '-z', was, now).split('\0');
    const changes: GateChange[] = [];
    const show = (at: string, p: string) => { const r = spawnSync('git', ['show', `${at}:${p}`], { cwd, encoding: 'utf8', maxBuffer: 1 << 27 }); return r.status === 0 ? r.stdout : null; };
    for (let i = 0; i < parts.length - 1; ) {
      const how = parts[i++]!;
      const path = parts[i++]!;
      const to = /^[RC]/.test(how) ? parts[i++]! : path;
      if (!about(path) && !about(to)) continue;
      changes.push(how[0] === 'R' ? { path: to, from: path, was: show(was, path), now: show(now, to) } : { path: to, was: how[0] === 'A' || how[0] === 'C' ? null : show(was, to), now: how[0] === 'D' ? null : show(now, to) });
    }
    if (!changes.length) continue;
    s.commits++;
    const files = git(cwd, 'ls-tree', '-r', '--name-only', now).split('\n').filter((f) => f && !SKIP.test(f));
    const texts = new Map<string, string>();
    const found = new Map<string, string[]>();
    const r = gate({
      changes,
      files,
      read: (p) => texts.get(p) ?? (texts.set(p, show(now, p) ?? ''), texts.get(p)!),
      grep: (w) => found.get(w) ?? (found.set(w, git(cwd, 'grep', '-lFI', '-e', w, now).split('\n').filter(Boolean).map((x) => x.slice(x.indexOf(':') + 1)).filter((f) => !SKIP.test(f))), found.get(w)!),
    });
    s.pages += r.pages;
    if (r.stops.length) s.stopped++;
    for (const f of [...r.stops, ...r.notes]) out.push(JSON.stringify({ site, commit: now.slice(0, 10), id: f.id, stop: f.stop, file: f.file, line: f.line, what: f.what, fix: f.fix }));
  }
  // Written site by site: a big one takes minutes, and a stopped run keeps what it has.
  console.log([JSON.stringify({ site, ...s }), ...out].join('\n'));
  console.error(`${site}: ${s.commits} changes to its pages, stopped ${s.stopped}, ${Math.round((Date.now() - from) / 1000)}s`);
}
