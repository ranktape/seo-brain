// RankTape's brain, in every project of this computer. Claude Code and Codex run it at two moments:
//   start: your request is read here, on this computer, and the job card that fits it goes to your AI
//   stop:  what changed in the folder is looked at the way Google will, before your AI may say it is done
// It is quiet in a folder without web pages, and in one where `ranktape brain` put a copy of its own. Nothing is sent anywhere.
// The program itself is `ranktape` from npm, fetched once and kept in ~/.ranktape/cli. Take it out: /plugin uninstall brain
import { spawnSync } from 'node:child_process';
import { existsSync } from 'node:fs';
import { homedir } from 'node:os';
import { join } from 'node:path';
import { fileURLToPath } from 'node:url';

const VERSION = '0.2.0';
const given = process.argv.slice(2);
const hook = given[0] === 'start' || given[0] === 'stop';
// Codex names its plugins' folder PLUGIN_ROOT as well.
const app = process.env.PLUGIN_ROOT ? 'codex' : 'claude';
const cwd = process.env.CLAUDE_PROJECT_DIR || process.cwd();

if (hook && existsSync(join(cwd, '.ranktape', 'hook.mjs'))) console.log('{}');
else {
  const args = hook ? [given[0] === 'start' ? 'job' : 'gate', '--hook', app] : given;
  const kept = join(process.env.RANKTAPE_HOME || join(homedir(), '.ranktape'), 'cli', `${VERSION}.js`);
  const env = { ...process.env, RANKTAPE_HOOK: fileURLToPath(import.meta.url), RANKTAPE_KEEP: VERSION };
  const shell = process.platform === 'win32';
  const run = existsSync(kept)
    ? spawnSync(process.execPath, [kept, ...args], { cwd, stdio: 'inherit', env })
    : spawnSync('npx', ['--yes', `ranktape@${VERSION}`, ...args.map((a) => (shell && /\s/.test(a) ? `"${a.replaceAll('"', "'")}"` : a))], { cwd, stdio: 'inherit', shell, env });
  if (!hook) process.exitCode = run.status ?? 1;
  // Whatever breaks here, the AI app gets an answer it understands, and goes on.
  else if (run.status !== 0) console.log('{}');
}
