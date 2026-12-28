import { execFileSync } from 'node:child_process';
import { readFileSync, writeFileSync } from 'node:fs';
import { join } from 'node:path';
import { tell } from '@ranktape/engine';
import { call, needLink, trackUrl } from '../api';
import { connectLine, currentLink, ensureState, fromEnv, stateDir } from '../project';
import { bold, CliError, dim, flag, has, note, onOneLine, pagePath, pageWord, plainPath, say, type Args } from '../ui';

/**
 * Your agent reports what it's doing, and your dashboard shows it live.
 * Not being connected must never stop an agent's work, so these say so and carry on unless --strict is set.
 */
const runFile = () => join(stateDir(), 'run.json');

function readRun(): string | null {
  try {
    return (JSON.parse(readFileSync(runFile(), 'utf8')) as { id: string }).id;
  } catch {
    return null;
  }
}

function softLink(a: Args) {
  const link = currentLink(flag(a, 'site'));
  if (!link) {
    if (has(a, 'strict')) throw new CliError(`Not connected. Run: ${connectLine()}`);
    note(dim(`Not connected to RankTape, so this was not sent. Your work is not affected. To see it live: ${connectLine()}`));
  }
  return link;
}

export async function agentCommand(a: Args): Promise<void> {
  const sub = a._[0];
  const text = a._.slice(1).join(' ');
  switch (sub) {
    case 'start': {
      const link = softLink(a);
      if (!link) return;
      const r = await call<{ id: string }>(link, 'POST', '/grow/agent/start', { agent: flag(a, 'agent') ?? fromEnv('AGENT') ?? 'AI agent', goal: flag(a, 'goal') ?? text });
      ensureState();
      writeFileSync(runFile(), JSON.stringify({ id: r.id }));
      // Your agent should show this link in the chat, so you can follow along.
      say(`Follow along live: ${trackUrl(link, `&run=${r.id}`)}`);
      return;
    }
    case 'log':
    case 'note':
    case 'ask':
    case 'file': {
      const link = softLink(a);
      if (!link) return;
      const run = flag(a, 'run') ?? readRun();
      if (!run) throw new CliError('No run yet. Start with: ranktape agent start --agent "Claude Code" --goal "…"');
      if (!text) throw new CliError(`Usage: ranktape agent ${sub} "what happened"`);
      const res = await call<{ notes?: Array<{ text: string }> }>(link, 'POST', `/grow/agent/${run}/event`, { kind: sub === 'log' ? (flag(a, 'kind') ?? 'step') : sub, text, detail: flag(a, 'detail') });
      for (const n of res.notes ?? []) say(`${bold('Owner:')} ${n.text}`);
      return;
    }
    case 'inbox': {
      const link = softLink(a);
      if (!link) return;
      const run = flag(a, 'run') ?? readRun();
      const res = await call<{ notes: Array<{ text: string; at: number }> }>(link, 'POST', '/grow/agent/inbox', { run });
      if (has(a, 'json')) return void say(JSON.stringify(res.notes));
      if (!res.notes.length) return void say('No new messages from the owner.');
      for (const n of res.notes) say(`${bold('Owner:')} ${n.text}`);
      return;
    }
    case 'end': {
      const link = softLink(a);
      if (!link) return;
      const run = flag(a, 'run') ?? readRun();
      if (!run) throw new CliError('No run to end.');
      await call(link, 'POST', `/grow/agent/${run}/end`, { summary: flag(a, 'summary') ?? text, stopped: has(a, 'stopped') });
      say(`Done. See the before and after: ${trackUrl(link)}`);
      return;
    }
    default:
      throw new CliError('Usage: ranktape agent start|log|file|note|ask|inbox|end');
  }
}

function git(args: string[]): string {
  try {
    return execFileSync('git', args, { encoding: 'utf8', stdio: ['ignore', 'pipe', 'ignore'] }).trim();
  } catch (e) {
    // Not a git folder is a normal answer: nothing to add to the release note.
    tell(`[agent] git ${args[0] ?? ''}`, process.cwd(), e);
    return '';
  }
}

/** Tell RankTape you've just gone live. Your dashboard also notices by itself, from the visitors' browsers. */
export async function deployCommand(a: Args): Promise<void> {
  const link = softLink(a);
  if (!link) return;
  const sha = flag(a, 'sha') ?? git(['rev-parse', '--short', 'HEAD']);
  const message = flag(a, 'message') ?? a._.join(' ') ?? git(['log', '-1', '--pretty=%s']);
  const r = await call<{ writing?: Array<{ search: string; page: string; strong_sources: number; top_pages_naming_a_source: string | null }> }>(link, 'POST', '/grow/deploys', { sha, message: message || git(['log', '-1', '--pretty=%s']), url: flag(a, 'url'), run: readRun() ?? undefined });
  say(`Marked as live${sha ? ` (${sha})` : ''}. ${trackUrl(link)}`);
  // The pages a writing brief was made for were just read again: say what each rests on now.
  for (const w of r?.writing ?? []) {
    const bar = w.top_pages_naming_a_source ? ` (${w.top_pages_naming_a_source} top pages for "${w.search}" name one)` : '';
    say(`${w.page} names ${w.strong_sources === 0 ? 'no source of standing' : `${w.strong_sources} ${w.strong_sources === 1 ? 'source' : 'sources'} of standing`}${bar}.${w.strong_sources === 0 ? ` Check it: ranktape grow cite --page ${w.page}` : ''}`);
  }
}

export async function leaveCommand(a: Args): Promise<void> {
  const link = needLink(flag(a, 'site'));
  type Why = { path: string; why: Record<string, unknown> & { reasons?: Array<{ title: string; stat: string; statLabel: string; mind: string; fix: string; people: number; confidence: string }>; exitRate?: number; views?: number } };
  // "pricing" and the whole link mean the page "/pricing" here too.
  const at = pagePath(pageWord(flag(a, 'path') ?? a._[0] ?? '/'));
  const ask = (path: string) => {
    const params = new URLSearchParams({ path, period: flag(a, 'period') ?? '30d' });
    for (const k of ['country', 'device']) if (flag(a, k)) params.set(k, flag(a, k)!);
    return call<Why>(link, 'GET', `/watch/page?${params}`);
  };
  // Our script keeps a page the way people read its address ("/café", "/a b"). The page plan prints it the way a link
  // holds it ("/caf%C3%A9", "/a%20b"), so that is read back first, and tried as written when nothing was seen that way.
  const plain = plainPath(at);
  let res = await ask(plain);
  if (!res.why.views && plain !== at) {
    const written = await ask(at);
    if (written.why.views) res = written;
  }
  if (has(a, 'json')) return void say(JSON.stringify(res.why));
  const w = res.why;
  // The address is said the way it was asked for. Read back, one made up by a stranger could hold whole sentences.
  say(`${bold(onOneLine(at))}  ${w.views ?? 0} views, ${w.exitRate ?? 0}% leave here`);
  say();
  for (const r of w.reasons ?? []) {
    say(`${bold(r.title)}  ${dim(`${r.stat} ${r.statLabel} · ${r.confidence}`)}`);
    say(`  ${r.mind}`);
    say(`  ${dim(`Try: ${r.fix}`)}`);
    say();
  }
  if (!(w.reasons ?? []).length) say('Nothing stands out yet. It may need more visits.');
}

interface PrivateCheck {
  path: string;
  door: 'hidden' | 'locked' | 'sign-in' | 'open' | 'unknown';
  findings: Array<{ id: string; state: 'good' | 'bad' | 'unknown'; line: string; fix?: string }>;
}
const DOOR: Record<PrivateCheck['door'], string> = { hidden: 'hidden from strangers', locked: 'locked to strangers', 'sign-in': 'strangers must sign in', open: 'OPEN TO ANYONE', unknown: 'could not tell' };
const MARK = { good: 'ok ', bad: 'FIX', unknown: ' ? ' } as const;

/** The lines for one address tried from outside. Shared by the list and by `check`. */
export function privateLines(c: PrivateCheck): string[] {
  const out = [`${bold(c.path)}  ${DOOR[c.door]}`];
  for (const f of c.findings) {
    out.push(`  ${MARK[f.state]}  ${f.line}`);
    if (f.fix) out.push(dim(`       ${f.fix}`));
  }
  return out;
}

/**
 * Private pages (an admin area, a back office): which addresses the owner watches and who opened them, or one
 * address tried from outside the way a stranger would. Only the owner adds or removes an address, in RankTape.
 */
export async function privateCommand(a: Args): Promise<void> {
  const link = needLink(flag(a, 'site'));
  const ownerLink = (path?: string) => `${link.app}/?site=${encodeURIComponent(link.id)}&view=settings&tab=private${path ? `&add=${encodeURIComponent(path)}` : ''}`;
  if (a._[0] === 'check') {
    const path = a._[1] ? pageWord(a._[1]) : a._[1];
    if (!path) throw new CliError('Say which address: ranktape private check /admin');
    const r = await call<{ check: PrivateCheck; watched: boolean }>(link, 'POST', '/private/check', { path });
    if (has(a, 'json')) return void say(JSON.stringify(r));
    for (const l of privateLines(r.check)) say(l);
    say();
    if (r.check.findings.some((f) => f.state === 'bad')) say('Make each change marked FIX, deploy, then run this again to prove it.');
    else if (r.check.door === 'unknown') say('Nothing could be measured, so nothing is claimed. Try again in a moment.');
    else say('Nothing gives this address away.');
    if (!r.watched) say(dim(`Not watched yet: visits there still count as traffic, and nobody is told who opens it. Only the owner can add it: ${ownerLink(r.check.path)}`));
    return;
  }
  if (a._[0] && a._[0] !== 'list') throw new CliError('Usage: ranktape private            what is watched, and who opened it\n       ranktape private check /admin   try an address from outside, as a stranger');
  const v = await call<{ areas: Array<{ path: string; people: number; lastAt: number | null; check: PrivateCheck | null }>; people: Array<{ area: string; who: string; visits: number; opened: number; isNew: boolean }>; ideas: Array<{ path: string; people: number }> }>(link, 'GET', '/private');
  if (has(a, 'json')) return void say(JSON.stringify(v));
  if (!v.areas.length) {
    say('No private area is watched yet. Only the owner can add one:');
    say(`  ${ownerLink(v.ideas[0]?.path)}`);
    for (const i of v.ideas) say(dim(`  ${i.path} looks private: ${i.people} ${i.people === 1 ? 'person' : 'people'} opened it this month, counted as traffic.`));
    return;
  }
  for (const area of v.areas) {
    for (const l of area.check ? privateLines(area.check) : [`${bold(area.path)}  not tried from outside yet: ranktape private check ${area.path}`]) say(l);
    const here = v.people.filter((p) => p.area === area.path);
    say(dim(`  ${area.people} ${area.people === 1 ? 'person' : 'people'} this month`));
    for (const p of here.slice(0, 8)) say(`    ${p.isNew ? 'new  ' : '     '}${p.who}  ${dim(p.opened ? `${p.visits} ${p.visits === 1 ? 'visit' : 'visits'}` : 'turned away')}`);
    say();
  }
}

export async function dataCommand(a: Args): Promise<void> {
  const link = needLink(flag(a, 'site'));
  const kind = a._[0];
  if (kind !== 'clicks' && kind !== 'pageviews') throw new CliError('Usage: ranktape data clicks|pageviews [--path /pricing] [--period 30d] [--limit 500]');
  const params = new URLSearchParams({ kind, period: flag(a, 'period') ?? '30d' });
  for (const k of ['path', 'limit', 'country', 'device']) if (flag(a, k)) params.set(k, flag(a, k)!);
  const res = await call<{ rows: unknown[] }>(link, 'GET', `/watch/raw?${params}`);
  say(JSON.stringify(res.rows));
}

