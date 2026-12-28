import { allLinks, connectLine, currentLink, fromEnv, rememberCli, removeLink, saveLink, type SiteLink } from './project';
import { CliError, dim, note } from './ui';
import { agentName } from './agent';

/** Sent with every request, so the server can tell an old cached copy to update. */
export const CLI_VERSION = '2';

export class ApiFailure extends CliError {
  constructor(message: string, readonly status: number) {
    super(message);
  }
}

export function needLink(site?: string): SiteLink {
  const link = currentLink(site);
  if (!link) throw new CliError(`This folder is not connected to RankTape yet. Run: ${connectLine()}`);
  return link;
}

/** The network in front of the server asking this computer to slow down. It never reached the server. */
const slowedDown = (res: Response): boolean => res.status === 403 && res.headers.has('x-vercel-mitigated');

/** How the CLI waits. Tests swap it for one that doesn't. */
export const pause = { wait: (ms: number): Promise<unknown> => new Promise((r) => setTimeout(r, ms)) };

/**
 * A server can be briefly busy: restarting, or asking a computer that made many requests in a row to slow down. An AI
 * shouldn't see that as a failure, so wait as asked and try again. These answers mean the request was never handled, so
 * sending it again is safe. At most about a minute in all: an AI's command has a time limit.
 */
export async function patientFetch(url: string, init: RequestInit, wait: (ms: number) => Promise<unknown> = pause.wait): Promise<Response> {
  // After a dropped connection, asking again is only safe when asking changes nothing.
  const reading = !init.method || /^(GET|HEAD)$/i.test(init.method);
  for (let attempt = 0; ; attempt++) {
    let res: Response;
    try {
      res = await fetch(url, init);
    } catch (e) {
      if (!reading || attempt >= 2) throw e;
      await wait(2000 * (attempt + 1));
      continue;
    }
    const asked = Number(res.headers.get('retry-after')) || 0;
    const busy = slowedDown(res) || res.status === 503 || (res.status === 429 && asked > 0);
    if (!busy || asked > 60 || attempt >= 2) return res;
    const seconds = Math.max(asked, 5 * 2 ** attempt);
    note(dim(`  The server is busy. Trying again in ${seconds} seconds.`));
    await wait(seconds * 1000);
  }
}

/**
 * RankTape no longer accepts this computer's link: the website or the account was deleted there, or the link was
 * removed in Settings. Keeping a dead link would only fail again on every command, so it goes, and the AI is told
 * exactly that, with the one line that connects again (which asks the owner to approve, as the first time did).
 */
export function refused(link: SiteLink): ApiFailure {
  const cleared = !fromEnv('TOKEN') && removeLink(link.domain);
  return new ApiFailure(
    `RankTape no longer accepts this computer's link to ${link.domain}: the website or the account was deleted, or the link was removed in Settings.${cleared ? ' The old link is cleared from this computer.' : ''} To connect again, run: ${connectLine(link.app)}`,
    401,
  );
}

/**
 * The server moved to a new address and says so on every answer from the old one. The link kept on this computer follows
 * it, so the next command goes straight there and nobody has to connect again.
 */
export function followMove(link: SiteLink, res: Response): void {
  const now = res.headers.get('x-ranktape-app') ?? '';
  if (!/^https:\/\/[a-z0-9.-]+$/.test(now) || now === link.app) return;
  link.app = now;
  if (allLinks().some((l) => l.domain === link.domain && l.token === link.token)) saveLink(link);
}

const AGENT = agentName();

export async function call<T>(link: SiteLink, method: string, path: string, body?: unknown): Promise<T> {
  const res = await patientFetch(`${link.app}/api/sites/${link.id}${path}`, {
    method,
    headers: { Authorization: `Bearer ${link.token}`, 'X-RankTape-CLI-Version': CLI_VERSION, ...(AGENT ? { 'X-RankTape-Agent': AGENT } : {}), ...(body !== undefined ? { 'Content-Type': 'application/json' } : {}), Accept: 'application/json' },
    body: body !== undefined ? JSON.stringify(body) : undefined,
  }).catch((e: Error) => {
    throw new CliError(`Could not reach ${link.app}: ${e.message}`);
  });
  rememberCli(link.app, res);
  followMove(link, res);
  const text = await res.text();
  let data: unknown = null;
  try {
    data = text ? JSON.parse(text) : null;
  } catch {
    data = null;
  }
  if (slowedDown(res)) throw new ApiFailure('This computer made many requests in a row, so the network in front of RankTape is slowing it down for a few minutes. Nothing was lost. Wait a few minutes, then run the same command again.', res.status);
  if (!res.ok) {
    const message = (data as { error?: string } | null)?.error ?? `The server answered ${res.status}.`;
    if (res.status === 401) throw refused(link);
    throw new ApiFailure(message, res.status);
  }
  return data as T;
}

export const trackUrl = (link: SiteLink, params = ''): string => `${link.app}/?site=${encodeURIComponent(link.id)}&view=grow${params}`;
