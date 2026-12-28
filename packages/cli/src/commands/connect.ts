import { patientFetch } from '../api';
import { agentName } from '../agent';
import { spawn } from 'node:child_process';
import { existsSync, mkdirSync, readFileSync, rmSync, writeFileSync } from 'node:fs';
import { hostname } from 'node:os';
import { join } from 'node:path';
import type { ProjectScan } from '../plan';
import { bareDomain, cliLine, defaultApp, homeDir, readProject, rememberCli, saveLink, type SiteLink } from '../project';
import { bold, CliError, dim, flag, has, note, say, type Args, tell } from '../ui';
import { orElse, tell as tellFailure } from '@ranktape/engine';

/** What the owner lets their AI do here, chosen on the approval screen (or in Settings → Install). */
export interface SetupOptions {
  tag: boolean;
  csp: boolean;
  payments: boolean;
  skipPay: string[];
  sale: boolean;
  deploy: boolean;
  /** one small file on the site's own server, so reads by ChatGPT, Claude and other AI apps show */
  reads?: boolean;
  /** the one deploy command the owner saw and allowed */
  deployCommand?: string;
  by?: string;
}

/** For servers that don't send any: everything except deploying, which the owner decides. */
export const DEFAULT_OPTIONS: SetupOptions = { tag: true, csp: true, payments: true, skipPay: [], sale: false, deploy: false, reads: false };

interface DeviceStart {
  deviceCode: string;
  userCode: string;
  url: string;
  interval: number;
  expiresIn: number;
}

interface TokenAnswer {
  status: 'pending' | 'approved';
  token?: string;
  site?: { id: string; domain: string };
  options?: SetupOptions;
}

interface Pending extends DeviceStart {
  app: string;
  domain?: string;
  until: number;
}

/** Exit code for "the owner hasn't approved yet: run the same command again". */
export const STILL_WAITING = 3;

/** A person at a screen can click the link. A server or CI can't. */
export function canOpenBrowser(): boolean {
  if (process.env.CI || process.env.SSH_CONNECTION || process.env.SSH_TTY) return false;
  if (process.platform === 'linux' && !process.env.DISPLAY && !process.env.WAYLAND_DISPLAY) return false;
  return true;
}

/** What opens a link on this computer. Windows' own shell ends a command at "&", so there each one is marked as a plain letter. */
export const opener = (url: string, platform: string = process.platform): [string, string[]] =>
  platform === 'darwin' ? ['open', [url]] : platform === 'win32' ? ['cmd', ['/c', 'start', '', url.replaceAll('&', '^&')]] : ['xdg-open', [url]];

export function openBrowser(url: string): void {
  const [cmd, args] = opener(url);
  try {
    const child = spawn(cmd, args, { stdio: 'ignore', detached: true });
    child.on('error', () => {});
    child.unref();
  } catch (e) {
    // The link is on screen anyway.
    tellFailure('[connect] opening the browser', cmd, e);
  }
}

/** Shows up on the approval screen, so people can see exactly what they're letting in. */
export { agentName };

/**
 * How long to wait for the owner to approve. Someone at a terminal waits as long as the code lasts. An AI's command
 * has a time limit, and the AI reads what we print only once we stop: when the approval page opened by itself in the
 * owner's browser (or the AI already gave them the link), 100 s lets them approve while we wait. When nothing could be
 * opened, the owner can't approve a link they haven't seen, so stop soon and let the AI hand it over.
 */
export function approvalWait(o: { asked?: number; interactive: boolean; opened: boolean; expiresIn: number }): number {
  if (o.asked) return o.asked;
  if (o.interactive) return o.expiresIn;
  return o.opened ? 100 : 15;
}

const pendingFile = () => join(homeDir(), 'pending.json');

function readPending(app: string, domain?: string): Pending | null {
  try {
    const p = JSON.parse(readFileSync(pendingFile(), 'utf8')) as Pending;
    return p.app === app && (p.domain ?? '') === (domain ?? '') && p.until > Date.now() ? p : null;
  } catch {
    return null;
  }
}

function writePending(p: Pending): void {
  const file = pendingFile();
  mkdirSync(join(file, '..'), { recursive: true });
  writeFileSync(file, JSON.stringify(p), { mode: 0o600 });
}

function clearPending(): void {
  if (existsSync(pendingFile())) rmSync(pendingFile(), { force: true });
}

/**
 * Sign in without pasting a secret into a terminal: the owner approves this computer in their browser, once.
 * AI agents run commands with a time limit, so instead of hanging we stop after a while with exit code 3 and pick
 * up the same request when run again.
 */
export async function signIn(a: Args, app: string, domain?: string, plan?: ProjectScan): Promise<SiteLink & { options?: SetupOptions }> {
  const name = agentName();
  let d: Pending | null = readPending(app, domain);
  // Opened in the owner's browser, or shown already by an earlier run: either way they have the link.
  let opened = Boolean(d);
  if (!d) {
    const start = await patientFetch(`${app}/api/cli/device`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ name: `${hostname().replace(/\.local$/, '')}${name ? ` · ${name}` : ' · ranktape CLI'}`, domain: domain ? bareDomain(domain) : undefined, plan }),
    }).catch((e: Error) => {
      throw new CliError(`Could not reach ${app}: ${e.message}`);
    });
    rememberCli(app, start);
    if (start.status === 429) throw new CliError('Too many sign-in attempts from here. Try again in a few minutes.');
    if (!start.ok) throw new CliError(`${app} answered ${start.status}. Try again in a moment.`);
    const fresh = (await start.json()) as DeviceStart;
    d = { ...fresh, app, domain, until: Date.now() + fresh.expiresIn * 1000 };
    writePending(d);
    note();
    tell(`  ${plan ? 'Approve this computer, and choose what it may do,' : 'Approve this computer'} in your browser. The page shows the code ${bold(d.userCode)}:`);
    tell(`  ${bold(d.url)}`);
    if (!process.stdout.isTTY) tell('  (An AI running this: give the owner this link now, word for word.)');
    note();
    if (!has(a, 'no-open') && canOpenBrowser()) {
      openBrowser(d.url);
      opened = true;
    }
  } else {
    tell(`  Still waiting for approval of ${bold(d.userCode)}: ${d.url}`);
  }
  note(dim('  Waiting for you to approve…'));

  // Someone at a terminal can wait as long as the code lasts. An agent's command has a time limit.
  const interactive = Boolean(process.stdin.isTTY && process.stdout.isTTY);
  const waitSeconds = approvalWait({ asked: Number(flag(a, 'wait')) || 0, interactive, opened, expiresIn: d.expiresIn });
  const stop = Math.min(d.until, Date.now() + waitSeconds * 1000);
  while (Date.now() < stop) {
    await new Promise((r) => setTimeout(r, Math.max(1, d.interval) * 1000));
    const res = await fetch(`${app}/api/cli/token`, { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify({ deviceCode: d.deviceCode }) }).catch(orElse(null, '[connect] asking whether the sign-in is done', app));
    if (!res) continue;
    rememberCli(app, res);
    if (res.status === 410) {
      clearPending();
      throw new CliError('That request was declined or has expired. Run the command again.');
    }
    if (!res.ok) continue;
    const t = (await res.json()) as TokenAnswer;
    if (t.status === 'approved' && t.token && t.site) {
      clearPending();
      const link: SiteLink = { id: t.site.id, domain: t.site.domain, token: t.token, app };
      saveLink(link);
      return { ...link, options: t.options };
    }
  }
  if (Date.now() >= d.until) {
    clearPending();
    throw new CliError('Timed out waiting for approval. Run the command again.');
  }
  const message = `Not approved yet. Ask the owner to open ${d.url} and approve the code ${d.userCode}, then run this same command again.`;
  const again = `${cliLine(app)} ${process.argv.slice(2).map((x) => (/^[\w@%+=:,./-]+$/.test(x) ? x : `'${x.replace(/'/g, `'\\''`)}'`)).join(' ')}`;
  if (has(a, 'json')) say(JSON.stringify({ status: 'waiting_for_approval', url: d.url, code: d.userCode, run_again: again }));
  else note(`  ${message}`);
  process.exit(STILL_WAITING);
}

/** Links this computer to a site in your dashboard. */
export async function connectCommand(a: Args): Promise<void> {
  const app = (flag(a, 'app') ?? defaultApp()).replace(/\/+$/, '');
  const project = readProject();
  const domain = a._[0] ?? project.url;

  const token = flag(a, 'token');
  const siteId = flag(a, 'site');
  if (token) {
    if (!siteId) throw new CliError('With --token, also pass --site <site id or domain>.');
    saveLink({ id: siteId, domain: bareDomain(domain ?? siteId), token, app });
    say(`Connected ${bareDomain(domain ?? siteId)}.`);
    return;
  }

  const link = await signIn(a, app, domain);
  say(`  Connected ${bold(link.domain)}. Your tests and your agent's work will show up in your dashboard.`);
  say(`  ${app}/?site=${encodeURIComponent(link.id)}&view=grow`);
  say();
}
