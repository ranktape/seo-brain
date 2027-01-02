import { spawn } from 'node:child_process';
import { randomBytes } from 'node:crypto';
import { mkdirSync, readFileSync, writeFileSync } from 'node:fs';
import { join } from 'node:path';
import { ApiFailure, call } from '../api';
import { planInstall, type Change, type InstallPlan } from '../install';
import { planReads, writeReads } from '../reads';
import { AUTOMATIC, createWebhook, detectPayments, findCheckoutCode, findKey, KEY_REF, keychainItemFor, keyRefFor, projectEnv, ProviderError, readKeyRef, SALE_LINK, type CheckoutSpot } from '../payments';
import { findDeployCommand, guessDomain, scanProject, type ProjectScan } from '../plan';
import { NETWORK_BLIP, reasonOf, verdictOf, type Verdict } from '../verdict';
import { allLinks, bareDomain, cliLine, currentLink, defaultApp, downloadedFrom, fromEnv, homeDir, readProject, removeLink, writeProject, type SiteLink } from '../project';
import { askHidden, bold, canAsk, CliError, dim, flag, green, has, note, red, say, yellow, type Args } from '../ui';
import { canOpenBrowser, DEFAULT_OPTIONS, openBrowser, signIn, type SetupOptions } from './connect';
import { orElse, tell } from '@ranktape/engine';

/**
 * Everything needed to connect a project to RankTape, in one command an AI agent (or a person) can run:
 *   ranktape setup        → sign in once, put the tag in the code, connect payments, confirm it works
 * Each step also shows up live in the owner's dashboard.
 */

interface SetupStatus {
  site: { id: string; domain: string };
  tag: string;
  tracker_origin: string;
  tracking: { receiving: boolean; ever?: boolean; online: number; events_24h: number; last_event_at: string | null };
  page: { online: boolean; has_tag: boolean; platform_name?: string; payments_seen: string[]; blocked_by_security_header: { script: boolean; connect: boolean } | null } | null;
  payments: Array<{ provider: string; name: string; status: string; has_secret: boolean; webhook_url?: string; last_event_at: number | null; events_received: number; test_events: number; last_error: string | null }>;
  server_is_public: boolean;
  next: 'install' | 'payments' | 'done';
  /** what's left, saved on the server until it's really done (newer servers) */
  todo?: Array<{ key: string; who: 'owner' | 'ai'; text: string; action?: string }>;
  /** the same, worded for an AI */
  next_steps?: string[];
  /** where Grow's loop stands (map, check, fix, measure) and the one next move, in command-line words */
  grow_loop?: { at: string; next: string };
  /** what the owner lets their AI do here (newer servers) */
  options?: SetupOptions;
  /** the link that sends the owner's own test visit, and what happened to the last one (newer servers) */
  test_visit?: { url: string; last: { at: number; outcome: string; host: string; path: string } | null };
}

/** Something still to do, shown in the owner's dashboard until it's done. */
interface TodoIn {
  key: string;
  who: 'owner' | 'ai';
  text: string;
  action?: string;
  ai?: string;
}

interface ProviderInfo {
  id: string;
  name: string;
  events: string[];
  secretLabel: string;
  refHow: string;
  weCanGenerateSecret: boolean;
}

interface Integrations {
  integrations: Array<{ id: string; provider: string; status: string; has_secret: boolean; has_test_secret?: boolean; webhook_url?: string }>;
  providers: ProviderInfo[];
}

const tick = (s: string, detail = '') => note(`  ${green('✓')} ${s}${detail ? dim(`  ${detail}`) : ''}`);
const warn = (s: string, detail = '') => note(`  ${yellow('!')} ${s}${detail ? dim(`  ${detail}`) : ''}`);
const fail = (s: string, detail = '') => note(`  ${red('✗')} ${s}${detail ? dim(`  ${detail}`) : ''}`);

/** What's on its way to the dashboard, in order. */
let reports: Promise<unknown> = Promise.resolve();

/** Tell the dashboard what just happened, and what's left. Sent in the background: reporting never holds up the work. */
function report(link: SiteLink, step: string, status: 'start' | 'ok' | 'warn' | 'fail', text: string, left: { todo?: TodoIn; done?: string[] } = {}): void {
  reports = reports.then(() =>
    call(link, 'POST', '/setup/log', { step, status, text: text.slice(0, 240), ...left }).catch((e: Error) => {
      if (fromEnv('DEBUG')) note(dim(`  (the dashboard didn't take "${step}": ${e.message})`));
    }),
  );
}

/** Before reading what's left from the server, or leaving: let the reports land, but never wait long. */
export async function reportsSent(ms = 6000): Promise<void> {
  let timer: ReturnType<typeof setTimeout> | undefined;
  await Promise.race([reports, new Promise((done) => (timer = setTimeout(done, ms)))]);
  clearTimeout(timer);
}

/** A status already fetched this run, so the next step doesn't ask the same thing again. */
const firstLook = new Map<string, SetupStatus>();
async function statusFrom(link: SiteLink, path: string): Promise<SetupStatus> {
  const had = firstLook.get(path);
  if (had) {
    firstLook.delete(path);
    return had;
  }
  return call<SetupStatus>(link, 'GET', path);
}

/** The tag in this folder's code? Only asked when the live site doesn't have it. Never fails: another folder just says no. */
function tagInCode(a: Args, s: SetupStatus): boolean {
  try {
    return planInstall(process.cwd(), tagPartsFrom(s.tag, s.site.domain), { dir: flag(a, 'dir'), policies: false }).already.length > 0;
  } catch (e) {
    tell('[setup] looking for the tag in this folder', process.cwd(), e);
    return false;
  }
}

const tagLiveIn = (s: SetupStatus): boolean | null => (s.page?.online ? s.page.has_tag : null);

const OPENED_FOR = 10 * 60_000;
const openedFile = () => join(homeDir(), 'test-visits.json');

/**
 * The tag is live and nobody has visited yet: open the owner's own site once in their browser, with the mark that
 * makes it a test visit (apps/server/src/setup/first-visit.ts), so the first visit is theirs and the dashboard turns
 * green while they watch. Once per site in ten minutes, never with --no-open, never where no browser can open.
 * Gives back the link when it is for the owner to open (shown, not opened), or null when there's nothing to do.
 */
export function sendTestVisit(a: Args, s: SetupStatus, now = Date.now()): { url: string; opened: boolean } | null {
  const url = s.test_visit?.url;
  if (!url || !s.page?.has_tag || s.tracking.receiving || s.tracking.ever) return null;
  let seen: Record<string, number> = {};
  try {
    seen = JSON.parse(readFileSync(openedFile(), 'utf8')) as Record<string, number>;
  } catch {
    /* none yet */
  }
  if (now - (seen[s.site.id] ?? 0) < OPENED_FOR) return { url, opened: true };
  if (has(a, 'no-open') || !canOpenBrowser()) return { url, opened: false };
  openBrowser(url);
  try {
    mkdirSync(homeDir(), { recursive: true });
    writeFileSync(openedFile(), JSON.stringify({ ...seen, [s.site.id]: now }));
  } catch (e) {
    note(dim(`  Couldn't note the test visit (${(e as Error).message}); it may open again next time.`));
  }
  tick(`Opened ${s.site.domain} in your browser`, 'so the first visit is yours');
  return { url, opened: true };
}

function verdictFor(s: SetupStatus, inCode: boolean, deployFailed?: string | null, justLive?: boolean): Verdict {
  return verdictOf({
    domain: s.site.domain,
    receiving: s.tracking.receiving,
    ever: Boolean(s.tracking.ever),
    tagLive: justLive || tagLiveIn(s),
    inCode,
    blocked: Boolean(s.page?.blocked_by_security_header),
    deployFailed,
  });
}

/**
 * What's left, told straight. With the tag in the code and only missing from the live site, "add it back" would send
 * an AI to edit what's already right: the step is to deploy. With nothing else left and no visit yet, the step is to visit.
 */
function honest(s: SetupStatus, v: Verdict): SetupStatus {
  const todo = s.todo ?? [];
  const steps = s.next_steps ?? [];
  if (v.state === 'working') return s;
  const stale = (key: string) => (v.state === 'deploy' || v.state === 'deploy_failed') && (key === 'lost' || key === 'install');
  const kept = todo.map((t, i) => ({ t, step: steps[i] ?? t.text })).filter((x) => !stale(x.t.key));
  // A deploy that failed is said in the verdict, with its reason. Nothing else already says what to do: this does.
  const covered = kept.some((x) => x.t.key === 'deploy' || x.t.key === 'visit');
  if (!covered) kept.unshift({ t: { key: v.state, who: 'ai', text: v.say }, step: v.say });
  return { ...s, todo: kept.map((x) => x.t), next_steps: kept.map((x) => x.step) };
}

const LOOP_WORDS: Record<string, string> = { map: 'map what the site offers first', check: 'read the live site again', fix: 'fixes are waiting', measure: 'nothing waiting' };

/** "What's left", for a person at the terminal. An AI gets the same list as next_steps in the JSON. */
function printLeft(s: SetupStatus): void {
  // Only once the site is tracked: while it is being set up, setup is the one thing to do.
  if (s.grow_loop && s.tracking.ever) {
    note();
    // Read by an AI: the move in full. A person gets the few words, and the dashboard has the rest.
    note(`  ${bold('Grow')}  ${!process.stdout.isTTY ? s.grow_loop.next : (LOOP_WORDS[s.grow_loop.at] ?? s.grow_loop.at)}`);
  }
  if (!s.todo?.length) return;
  note();
  if (!process.stdout.isTTY && s.next_steps?.length) {
    // Read by an AI (its output isn't a terminal): the same list, in the words meant for it.
    note(`  ${bold('Next steps, for the AI running this:')}`);
    s.next_steps.forEach((t, i) => note(`  ${i + 1}. ${t}`));
    return;
  }
  note(`  ${bold("What's left")}`);
  for (const t of s.todo) {
    note(`  ${yellow('→')} ${t.who === 'owner' ? bold('You: ') : 'Your AI: '}${t.text}`);
    if (t.action) note(`      ${t.action}`);
  }
}

const dashboardUrl = (link: SiteLink, tab = 'install') => `${link.app}/?site=${encodeURIComponent(link.domain)}&view=settings&tab=${tab}`;

function appFrom(a: Args): string {
  return (flag(a, 'app') ?? defaultApp()).replace(/\/+$/, '');
}

function theDomain(a: Args): string | undefined {
  const given = a._[0] ?? flag(a, 'site') ?? readProject().url;
  return given ? bareDomain(given) : undefined;
}

/** The server this run is meant for, when it was chosen (--app, RANKTAPE_URL, or the server this copy came from). */
const chosenApp = (a: Args): string | undefined => (flag(a, 'app') || fromEnv('URL') || downloadedFrom() || undefined)?.replace(/\/+$/, '');

/** This folder's site, already connected on this computer, to the server this run is for. */
function existingLink(a: Args, domain: string | undefined): SiteLink | null {
  const link = currentLink(domain);
  if (!link || (domain && link.domain !== domain)) return null;
  const app = chosenApp(a);
  // Connected to another RankTape (say, a copy on this computer): this run is for a different one.
  return app && link.app !== app ? null : link;
}

/**
 * This computer's saved connection, if it still works. It stops working when the website was removed in the
 * dashboard or its key was turned off. Then it's forgotten, and setup asks for approval again, like the first time.
 */
async function workingLink(a: Args, domain: string | undefined, path = '/setup'): Promise<SiteLink | null> {
  const link = existingLink(a, domain);
  if (!link) return null;
  try {
    firstLook.set(path, await call<SetupStatus>(link, 'GET', path));
    return link;
  } catch (e) {
    if (!(e instanceof ApiFailure) || (e.status !== 401 && e.status !== 404)) throw e;
    removeLink(link.domain);
    note(dim(`  This computer's old connection to ${link.domain} no longer works (the website was removed, or its key was turned off). Asking for approval again.`));
    return null;
  }
}

/** The site this folder belongs to. Signs in when there's none yet. */
async function linked(a: Args, path = '/setup'): Promise<SiteLink & { options?: SetupOptions }> {
  const domain = theDomain(a) ?? (allLinks().length ? undefined : guessDomain(process.cwd()));
  const existing = await workingLink(a, domain, path);
  if (existing) return existing;
  if (!domain && allLinks().length > 1) throw new CliError(`Which site? You're connected to ${allLinks().map((l) => l.domain).join(', ')}. Pass it, like: ${cliLine(appFrom(a))} setup ${allLinks()[0]!.domain}`);
  return signIn(a, appFrom(a), domain);
}

// ---- install ------------------------------------------------------------------------------------

function applyChanges(changes: Change[]): void {
  for (const c of changes) writeFileSync(join(process.cwd(), c.file), c.after);
}

function tagPartsFrom(tag: string, site: string): { src: string; site: string; api?: string } {
  const src = tag.match(/\bsrc="([^"]+)"/)?.[1];
  if (!src) throw new CliError('The server sent a tag we could not read.');
  return { src, site, api: tag.match(/\bdata-api="([^"]+)"/)?.[1] };
}

function printPlan(plan: InstallPlan, dry: boolean): void {
  const files = plan.changes.filter((c) => c.what.includes('tag'));
  const others = plan.changes.filter((c) => !c.what.includes('tag'));
  if (files.length) {
    const shown = files.slice(0, 4).map((c) => c.file).join(', ');
    tick(`${dry ? 'Would add' : 'Added'} the tag`, `${shown}${files.length > 4 ? ` and ${files.length - 4} more` : ''} (${plan.framework})`);
  } else if (plan.already.length) {
    tick('The tag is already in your code', plan.already.slice(0, 3).join(', '));
  }
  for (const c of others) tick(dry ? `Would change ${c.file}` : c.what, dry ? c.what : c.file);
  if (plan.manual) warn('One step by hand', plan.manual.split('\n')[0]);
  for (const w of plan.warnings) warn(w);
  const some = (x: string[]) => `${x.slice(0, 3).join(', ')}${x.length > 3 ? ` and ${x.length - 3} more` : ''}`;
  if (plan.left_out?.length) note(dim(`  Left alone on purpose: ${some(plan.left_out)} (their security header lets nothing load from the internet)`));
  if (plan.kept_clean?.length) note(dim(`  Left alone: ${some(plan.kept_clean)} (no tracker on them, unlike your other pages). --all-pages adds them too`));
}

async function runInstall(a: Args, link: SiteLink, s: SetupStatus, o: { csp: boolean } = { csp: !has(a, 'no-csp') }): Promise<InstallPlan> {
  const parts = tagPartsFrom(s.tag, link.domain);
  const plan = planInstall(process.cwd(), parts, { dir: flag(a, 'dir'), policies: o.csp, allPages: has(a, 'all-pages'), skip: readProject().skip });
  const dry = has(a, 'dry-run');
  if (!dry) applyChanges(plan.changes);
  printPlan(plan, dry);
  if (!dry) {
    if (plan.manual) {
      report(link, 'install', 'warn', plan.manual.split('\n')[0]!, {
        todo: { key: 'install', who: 'ai', text: 'One place needs the tag by hand. Your AI can add it.', ai: `Add the tag by hand where this says: ${plan.manual.slice(0, 400)}` },
      });
    } else if (plan.changes.length) {
      report(link, 'install', 'ok', `Added the tag to ${plan.changes[0]!.file} (${plan.framework})`, { done: ['install'] });
    } else report(link, 'install', 'ok', 'The tag is already in the code', { done: ['install'] });
  }
  return plan;
}

const changedFiles = (plan: InstallPlan): string => {
  const files = [...new Set(plan.changes.map((c) => c.file))];
  return `${files.slice(0, 3).join(', ')}${files.length > 3 ? ` and ${files.length - 3} more` : ''}`;
};

/** Going live is the owner's call. Until the tag shows up on the live site, it stays on their list. */
async function askToDeploy(link: SiteLink, plan: InstallPlan): Promise<void> {
  const n = new Set(plan.changes.map((c) => c.file)).size;
  report(link, 'deploy', 'warn', 'Waiting for the site to be deployed', {
    todo: {
      key: 'deploy',
      who: 'owner',
      text: `Your AI changed ${n} file${n === 1 ? '' : 's'} (${changedFiles(plan)}). Deploy your website, then open it once.`,
      ai: `Show the owner what changed (${changedFiles(plan)}) and ask once whether to deploy ${link.domain}. Deploy only after a yes, the way this project normally deploys. Then run: ${cliLine(link.app)} status --json`,
    },
  });
}

export async function installCommand(a: Args): Promise<void> {
  const link = await linked(a);
  const s = await statusFrom(link, '/setup');
  if (!s.server_is_public) warn('This RankTape server only exists on your computer', 'A real website cannot reach it until it has a public https address.');
  const plan = await runInstall(a, link, s);
  if (!has(a, 'dry-run') && !plan.manual && plan.changes.length) await askToDeploy(link, plan);
  if (has(a, 'json')) say(JSON.stringify({ framework: plan.framework, dir: plan.dir, changed: plan.changes.map((c) => ({ file: c.file, what: c.what })), already: plan.already, manual: plan.manual, warnings: plan.warnings, tag: s.tag, tracker_origin: s.tracker_origin }, null, 2));
  else if (plan.manual) say(plan.manual);
  else say('Deploy your site and open it once. Your dashboard updates the moment the first visit arrives.');
}

// ---- AI reads -----------------------------------------------------------------------------------

/** Adds the small file that shows when AI apps read the site, or checks that it works once deployed (--test). */
export async function readsCommand(a: Args): Promise<void> {
  const link = await linked(a);
  if (has(a, 'test')) {
    const r = await call<{ ok: boolean; status: number | null; error?: string }>(link, 'POST', '/ai/test');
    if (has(a, 'json')) say(JSON.stringify(r, null, 2));
    else if (r.ok) tick('AI reads are being captured', link.domain);
    else fail('Not captured yet', r.error ?? `${link.domain} answered, but the file on your site hasn't reported in. Is it deployed?`);
    if (!r.ok) process.exitCode = 1;
    return;
  }
  const plan = planReads(process.cwd(), { server: link.app, domain: link.domain });
  const write = Boolean(plan.file && plan.content && !plan.already && !has(a, 'dry-run'));
  if (write) writeReads(process.cwd(), plan);
  const next = plan.manual ? 'manual' : plan.already ? 'test' : 'deploy';
  if (has(a, 'json')) {
    say(JSON.stringify({ platform: plan.platform, file: plan.file, wrote: write, already: Boolean(plan.already), dry_run: has(a, 'dry-run'), manual: plan.manual, next, then: `${cliLine(link.app)} reads --test` }, null, 2));
    return;
  }
  if (plan.manual) {
    warn(`Can't add this by itself on ${plan.platform}`, 'Here is what to do instead');
    say(plan.manual);
    return;
  }
  if (plan.already) tick('The file is already there', plan.file ?? '');
  else if (write) tick(`Added ${plan.file}`, plan.platform);
  else say(`Would add ${plan.file} (${plan.platform}):\n\n${plan.content}`);
  if (!plan.already && !has(a, 'dry-run')) say(`Deploy your site, then check it with: ${cliLine(link.app)} reads --test`);
  else if (plan.already) say(`Check it with: ${cliLine(link.app)} reads --test`);
}

// ---- payments -----------------------------------------------------------------------------------

export interface PayResult {
  provider: string;
  name: string;
  status: 'connected' | 'already' | 'by_hand' | 'failed' | 'needs_key';
  /** a signed event went through the public webhook address and past the signature check with the saved secret */
  proved?: boolean;
  mode?: 'live' | 'test';
  /** the owner gave us the signing secret, so we didn't create the webhook ourselves */
  secret_only?: boolean;
  webhook_url?: string;
  where?: string;
  message?: string;
  /** for an AI: the link where the owner finishes this in the dashboard, with one paste */
  owner_step?: string;
  link_each_sale?: string;
  checkout_code?: CheckoutSpot[];
  /** old RankTape webhooks at the payment company that led nowhere (the site was removed and added again), removed */
  removed_old_webhooks?: number;
}

const BY_HAND: Record<string, string> = {
  razorpay: 'Razorpay → Account & Settings → Webhooks → Add new webhook',
  cashfree: 'Cashfree → Developers → Webhooks → Add webhook endpoint',
  shopify: 'Shopify admin → Settings → Notifications → Webhooks → Create webhook (JSON)',
  woocommerce: "RankTape's payments page: type the store's address, then press Approve on the store",
};

/**
 * "Saved" isn't proof. The server sends one signed event through its public webhook address, the way the payment company
 * will, and records nothing. Returns what's wrong, or null when it worked.
 */
async function proveConnected(link: SiteLink, provider: string, name: string, mode?: 'live' | 'test'): Promise<string | null> {
  const info = await call<Integrations>(link, 'GET', '/integrations');
  const saved = info.integrations.find((i) => i.provider === provider);
  if (!saved || !(mode === 'test' ? saved.has_test_secret || saved.has_secret : saved.has_secret)) return `The secret from ${name} didn't save on RankTape, so its payments would be turned away. Run this again. If it says the same, the problem is on RankTape's side, not yours.`;
  const proof = await call<{ ok: boolean; problem?: string }>(link, 'POST', `/integrations/${saved.id}/test`);
  return proof.ok ? null : (proof.problem ?? 'The connection could not be checked.');
}

/** Connects one payment company as far as a computer can. */
async function connectOne(a: Args, link: SiteLink, providerId: string, info: Integrations, env: Record<string, string | undefined>): Promise<PayResult> {
  const r = await connectStep(a, link, providerId, info, env);
  if (r.status !== 'connected' && r.status !== 'already') return r;
  const problem = await proveConnected(link, r.provider, r.name, r.mode);
  return problem ? { ...r, status: 'failed', proved: false, message: problem } : { ...r, proved: true };
}

async function connectStep(a: Args, link: SiteLink, providerId: string, info: Integrations, env: Record<string, string | undefined>): Promise<PayResult> {
  const p = info.providers.find((x) => x.id === providerId);
  if (!p) throw new CliError(`Unknown payment company "${providerId}". Use one of: ${info.providers.map((x) => x.id).join(', ')}`);
  const current = info.integrations.find((i) => i.provider === p.id);
  const spots = findCheckoutCode(process.cwd(), p.id);
  const base: PayResult = { provider: p.id, name: p.name, status: 'failed', link_each_sale: SALE_LINK[p.id] ?? p.refHow, checkout_code: spots.length ? spots : undefined };
  if (current?.has_secret && !has(a, 'force')) return { ...base, status: 'already', webhook_url: current.webhook_url };

  const given = flag(a, 'secret');
  if (given) {
    await call(link, 'POST', '/integrations', { provider: p.id, secret: given });
    return { ...base, status: 'connected', secret_only: true };
  }

  // Creates the address (without a secret yet), or returns the one we already have.
  const made = await call<{ webhookUrl: string; owner_can_finish_here?: string }>(link, 'POST', '/integrations', p.weCanGenerateSecret && !AUTOMATIC.has(p.id) && !current?.has_secret ? { provider: p.id, generate: true } : { provider: p.id });
  const url = made.webhookUrl;
  if (/^https?:\/\/(localhost|127\.0\.0\.1)/.test(url)) {
    return { ...base, status: 'failed', webhook_url: url, message: `${p.name} can't reach ${new URL(url).host}, which only exists on this computer. This RankTape server needs a public https address first.` };
  }

  if (!AUTOMATIC.has(p.id)) {
    // A secret we made for it is shown to the owner in the dashboard, signed in, never here: this output goes to an AI.
    const finish = made.owner_can_finish_here ?? `${link.app}/?site=${encodeURIComponent(link.domain)}&view=settings&tab=payments&pay=${p.id}`;
    return { ...base, status: 'by_hand', webhook_url: url, where: BY_HAND[p.id], owner_step: finish, message: `${p.name} doesn't offer a way to do this by API. The owner finishes it here, step by step, and sees the secret there: ${finish}` };
  }

  let key = flag(a, 'key') ?? findKey(p.id, env)?.value;
  // Where the project keeps it, when it says so: the Mac's Keychain or 1Password (ranktape.json "keys", or --key-from).
  const named = flag(a, 'key-from') ?? keyRefFor(process.cwd(), p.id);
  // Or where the project's own scripts read it from, in the Mac's Keychain.
  const ref = named ?? (key ? undefined : keychainItemFor(process.cwd(), p.id));
  if (!key && ref) {
    if (!KEY_REF.test(ref)) return { ...base, status: 'failed', webhook_url: url, message: `Can't read "${ref}". Use keychain:<name>, keychain:<account>@<name>, op://<vault>/<item>/<field> or env:<NAME>.` };
    const where = ref.startsWith('op://') ? '1Password' : ref.startsWith('env:') ? ref.slice(4) : `your Keychain (${ref.slice('keychain:'.length).replace(/^[^@]*@/, '')})`;
    note(dim(`  Reading the ${p.name} key from ${where}${named ? '' : ', where this project\'s own scripts keep it'}. Used once, on this computer; never saved or sent to RankTape. Your Mac may ask you to allow it.`));
    try {
      key = readKeyRef(ref, env);
    } catch (e) {
      return { ...base, status: 'failed', webhook_url: url, message: (e as Error).message };
    }
    if (!key) note(dim(`  Nothing found at ${ref}.`));
  }
  // Live keys usually sit only in the host's settings (Vercel, Supabase, Cloudflare), where they can't be read
  // back. A person at the keyboard can paste it once; it's used for this one call and never saved or sent to us.
  if (!key && canAsk() && !has(a, 'json')) {
    note(`  ${p.name} is used here, but its key isn't on this computer.`);
    key = (await askHidden(`  Paste your ${p.name} API key (hidden, used once, never saved), or press Enter to skip: `)) || undefined;
  }
  if (!key) {
    const finish = `${link.app}/?site=${encodeURIComponent(link.domain)}&view=settings&tab=payments&pay=${p.id}`;
    return {
      ...base,
      status: 'needs_key',
      webhook_url: url,
      owner_step: finish,
      message: `${p.name}'s key isn't on this computer (it's probably only in your host's settings). The owner can finish this in the dashboard with one paste, no key needed: ${finish}. Never ask for the key in chat. If this project keeps the key in the Mac's Keychain or 1Password, say where in ranktape.json ("keys": { "${p.id}": "keychain:<item name>" }) and run this again: it's read on this computer, used once, never saved or sent.`,
    };
  }

  // Lemon Squeezy has us choose the secret. The others give us one.
  const chosen = p.id === 'lemonsqueezy' ? randomBytes(24).toString('base64url') : undefined;
  const created = await createWebhook(p.id, key, url, p.events, { secret: chosen, env }).catch((e: unknown) => {
    if (e instanceof ProviderError) return e;
    throw e;
  });
  if (created instanceof ProviderError) return { ...base, status: 'failed', webhook_url: url, message: created.message };
  const secret = created.secret ?? chosen;
  if (!secret) return { ...base, status: 'failed', webhook_url: url, message: `${p.name} gave us no secret.` };
  // A test (sandbox) key made a test webhook: its secret is kept as the test one, so what it sends shows as a test and
  // never counts, and a live webhook made later sits beside it.
  await call(link, 'POST', '/integrations', created.mode === 'test' ? { provider: p.id, testSecret: secret } : { provider: p.id, secret });
  return { ...base, status: 'connected', mode: created.mode, webhook_url: url, ...(created.removed ? { removed_old_webhooks: created.removed } : {}) };
}

export function printPay(r: PayResult): void {
  if (r.status === 'connected') tick(`${r.name} connected`, r.mode === 'test' ? 'with a test key: test payments never count. Run again with your live key.' : r.secret_only ? 'secret saved and checked. Make sure the webhook exists in your account.' : 'webhook created, secret saved, and a signed test got through');
  else if (r.status === 'already') tick(`${r.name} is already connected`, 'a signed test got through');
  else if (r.status === 'by_hand') {
    warn(`${r.name}: the owner adds it by hand`, r.where);
    note(`      The owner finishes it here, step by step: ${r.owner_step}`);
  } else if (r.status === 'needs_key') {
    warn(`${r.name} needs one paste from the owner`, 'in the dashboard');
    note(`      ${r.owner_step}`);
  }
  else fail(`${r.name}`, r.message);
  if (r.removed_old_webhooks) note(dim(`      Removed ${r.removed_old_webhooks === 1 ? 'an old RankTape webhook' : `${r.removed_old_webhooks} old RankTape webhooks`} at ${r.name} that led nowhere (from an earlier setup of a removed site).`));
  if (r.status === 'connected' || r.status === 'already') note(dim('      Sales match their visits by themselves. Nothing to change in your checkout.'));
}

/** What a payment result leaves to do, for the owner's dashboard and for the AI. */
function payLeft(r: PayResult): { todo?: TodoIn; done?: string[] } {
  const key = `pay:${r.provider}`;
  if (r.status === 'needs_key') {
    return {
      todo: {
        key,
        who: 'owner',
        text: `Finish connecting ${r.name}. It takes one paste, right here.`,
        action: r.owner_step,
        ai: `${r.name}'s key isn't on this computer. Never ask for a key or secret in chat. Give the owner this link, where they paste one value from ${r.name} and it's done: ${r.owner_step}. If this project's own scripts read the key from the Mac's Keychain or 1Password, put where in ranktape.json ("keys": { "${r.provider}": "keychain:<item name>" } or "op://…") and run the pay command again instead.`,
      },
    };
  }
  if (r.status === 'by_hand' && r.provider === 'woocommerce') {
    return {
      todo: {
        key,
        who: 'owner',
        text: "Connect your store: type its address and press Approve on it.",
        action: r.owner_step,
        ai: `WooCommerce makes the webhook itself once the owner presses Approve on their own store. Give them this link, where they type the store's address: ${r.owner_step}. The key WooCommerce makes goes to RankTape, never to a chat; never ask for a key or a secret. It turns green here the moment the store reaches RankTape.`,
      },
    };
  }
  if (r.status === 'by_hand') {
    return {
      todo: {
        key,
        who: 'owner',
        text: `Add RankTape's webhook in ${r.name}. The steps and the secret are right here.`,
        action: r.owner_step,
        ai: `${r.name} has no API for webhooks, so the owner adds it in ${r.name} (${r.where}). Give them this link, which walks them through ${r.name}'s form and shows them the secret, signed in: ${r.owner_step}. Never ask for the secret and never paste one in chat. It turns green here the moment ${r.name} sends anything.`,
      },
    };
  }
  if (r.status === 'failed') return { todo: { key, who: 'ai', text: `${r.name} couldn't be connected yet: ${r.message ?? 'unknown error'}`, ai: `Connecting ${r.name} failed: ${r.message ?? 'unknown error'}. Fix it, or tell the owner in plain words what they need to do.` } };
  // Connected, and nothing's left: sales match their visits from the page people return to, without touching checkout.
  return { done: [key, `sale:${r.provider}`] };
}

function reportText(r: PayResult): [Parameters<typeof report>[2], string] {
  if (r.status === 'connected') return ['ok', `${r.name} connected${r.mode === 'test' ? ' with a test key' : ''}`];
  if (r.status === 'already') return ['ok', `${r.name} was already connected`];
  if (r.status === 'by_hand') return ['warn', `${r.name} needs one step by hand: ${r.where}`];
  if (r.status === 'needs_key') return ['warn', `${r.name} needs one paste from the owner`];
  return ['fail', `${r.name}: ${r.message ?? 'could not connect'}`];
}

export async function payCommand(a: Args): Promise<void> {
  const provider = a._.shift();
  const link = await linked(a);
  const env = { ...projectEnv(process.cwd()), ...process.env };
  const info = await call<Integrations>(link, 'GET', '/integrations');
  const wanted = provider ? [provider] : detectPayments(process.cwd(), env);
  if (!wanted.length) {
    if (has(a, 'json')) say(JSON.stringify({ found: [], providers: info.providers.map((p) => p.id) }, null, 2));
    else say(`No payment company found in this project. Name one: ${cliLine(link.app)} pay ${info.providers.map((p) => p.id).join('|')}`);
    return;
  }
  const results: PayResult[] = [];
  for (const id of wanted) {
    const r = await connectOne(a, link, id, info, env);
    printPay(r);
    const [status, text] = reportText(r);
    report(link, 'payments', status, text, payLeft(r));
    results.push(r);
  }
  if (has(a, 'json')) say(JSON.stringify({ results }, null, 2));
  if (results.some((r) => r.status === 'failed')) process.exitCode = 1;
}

// ---- status -------------------------------------------------------------------------------------

function printStatus(s: SetupStatus, v: Verdict): void {
  const t = s.tracking;
  if (v.state === 'working') tick(v.say, t.receiving ? `${t.events_24h} events in the last day${t.online ? `, ${t.online} online now` : ''}` : '');
  else warn(v.say);
  const blocked = s.page?.blocked_by_security_header;
  if (blocked) fail("Your site's security header blocks the tag", `Allow ${s.tracker_origin} in ${[blocked.script && 'script-src', blocked.connect && 'connect-src'].filter(Boolean).join(' and ')}`);
  if (!s.server_is_public) warn('This RankTape server only exists on your computer', 'A real website cannot reach it');
  for (const p of s.payments) {
    if (p.status === 'ok') tick(p.name, p.events_received ? `${p.events_received} payments received` : p.test_events ? 'test event received. Real payments will count from now on' : 'connected');
    else if (p.status === 'error') fail(p.name, p.last_error ?? 'needs attention');
    else if (p.has_secret) tick(p.name, 'connected, waiting for the first payment');
    else warn(p.name, 'webhook secret still missing');
  }
  if (!s.payments.length) warn('No payment company connected', `${cliLine()} pay <company>`);
  printLeft(s);
}

export async function statusCommand(a: Args): Promise<void> {
  const link = await linked(a, '/setup?fresh=1');
  const wait = Number(flag(a, 'wait')) || 0;
  const until = Date.now() + wait * 1000;
  let s = await statusFrom(link, '/setup?fresh=1');
  // Waiting for the first visit: once the tag is live, make one, from the owner's own browser.
  let tested = wait ? sendTestVisit(a, s) : null;
  while (wait && !s.tracking.receiving && Date.now() < until) {
    await new Promise((r) => setTimeout(r, 3000));
    s = await call<SetupStatus>(link, 'GET', '/setup');
    tested ??= sendTestVisit(a, s);
  }
  const inCode = !s.tracking.receiving && !s.page?.has_tag && tagInCode(a, s);
  const v = verdictFor(s, inCode);
  const told = honest(s, v);
  if (has(a, 'json')) say(JSON.stringify({ state: v.state, say: v.say, ...told }, null, 2));
  else printStatus(told, v);
  if (tested && !tested.opened && !s.tracking.receiving) note(`  Open this once in a normal browser to send the first visit: ${tested.url}`);
}

// ---- earth: our planet with live visitors, on the customer's own website ----------------------------

interface WidgetInfo {
  settings: { earth: { enabled: boolean; style: 'card' | 'globe'; theme: string; spot?: 'tag' | 'corner' } };
  verified: string;
  earth: { tag: string; card: string; globe: string };
}

/** Turn the live Earth on (or off) for this site and give back the exact lines to add to the website. */
export async function earthCommand(a: Args): Promise<void> {
  const style = flag(a, 'style');
  const theme = flag(a, 'theme');
  if (style && style !== 'card' && style !== 'globe') throw new CliError('--style must be globe or card.');
  if (theme && theme !== 'auto' && theme !== 'light' && theme !== 'dark') throw new CliError('--theme must be auto, light or dark.');
  const link = await linked(a);
  const off = has(a, 'off');
  const spot = has(a, 'corner') ? 'corner' : has(a, 'no-corner') ? 'tag' : undefined;
  await call(link, 'PUT', '/widget', { earth: { enabled: !off, ...(style ? { style } : {}), ...(theme ? { theme } : {}), ...(spot ? { spot } : {}) } });
  const w = await call<WidgetInfo>(link, 'GET', '/widget');
  const e = w.settings.earth;
  const snippet = w.earth.tag;
  const where = `Paste this anywhere on the site, as many times as you like: a ${e.style} shows right there. The owner can switch between globe and card in the dashboard without touching the page.`;
  const origin = link.app;
  const policy = `If the website sends a Content-Security-Policy, allow ${origin} in script-src, connect-src and img-src.`;
  if (has(a, 'json')) {
    say(JSON.stringify({ ok: true, site: link.domain, enabled: e.enabled, style: e.style, theme: e.theme, snippet: off ? null : snippet, where: off ? null : where, policy: off ? null : policy, proof: w.verified }, null, 2));
    return;
  }
  if (off) {
    tick(`RankTape Earth is off for ${link.domain}`, 'The lines can stay on your site. They show nothing while it is off.');
    return;
  }
  tick(`RankTape Earth is on for ${link.domain}`);
  say(`\n${where}\n`);
  say(snippet);
  say(`\n${dim(policy)}`);
  say(dim(`It stays hidden until the first visitor comes. Proof page: ${w.verified}`));
}

// ---- setup: all of it ------------------------------------------------------------------------------

/** What the AI asked for on the command line. It can suggest; the owner decides on the approval screen. */
function askedFor(a: Args): NonNullable<ProjectScan['ask']> {
  const ask: NonNullable<ProjectScan['ask']> = {};
  if (has(a, 'no-install') || has(a, 'no-tag')) ask.tag = false;
  if (has(a, 'no-csp')) ask.csp = false;
  if (has(a, 'no-payments')) ask.payments = false;
  if (has(a, 'no-sale')) ask.sale = false;
  if (has(a, 'no-deploy')) ask.deploy = false;
  else if (has(a, 'deploy')) ask.deploy = true;
  return ask;
}

/** The AI can always do less than the owner allowed. Never more. */
function narrowed(o: SetupOptions, a: Args): SetupOptions {
  return {
    ...o,
    tag: o.tag && !has(a, 'no-install') && !has(a, 'no-tag'),
    csp: o.csp && !has(a, 'no-csp'),
    payments: o.payments && !has(a, 'no-payments'),
    sale: o.sale && !has(a, 'no-sale'),
    deploy: o.deploy && !has(a, 'no-deploy') && !has(a, 'dry-run'),
    reads: Boolean(o.reads) && o.tag && !has(a, 'no-reads'),
  };
}

/** A deploy command the AI names, when the project doesn't say how it deploys. One plain line. */
function namedDeploy(a: Args): string | undefined {
  const c = flag(a, 'deploy-command')?.trim();
  if (!c) return undefined;
  if (!/^[^\x00-\x1f\x7f]{2,160}$/.test(c)) throw new CliError('--deploy-command must be one line, up to 160 characters.');
  return c;
}

const PAY_NAMES: Record<string, string> = { stripe: 'Stripe', razorpay: 'Razorpay', lemonsqueezy: 'Lemon Squeezy', paddle: 'Paddle', polar: 'Polar', dodo: 'Dodo Payments', cashfree: 'Cashfree', shopify: 'Shopify', woocommerce: 'WooCommerce' };

/** One line on what this folder is, before asking for anything. */
function printScan(scan: ProjectScan, domain?: string): void {
  const parts = [
    scan.framework && scan.pages ? `${scan.framework}, ${scan.pages} page${scan.pages === 1 ? '' : 's'}` : scan.framework,
    ...(scan.payments ?? []).map((p) => PAY_NAMES[p.id] ?? p.id),
    scan.deploy && `deploys with ${scan.deploy}`,
  ].filter(Boolean);
  note();
  note(`  ${bold('RankTape')}${domain ? ` ${dim('·')} ${domain}` : ''}`);
  if (parts.length) note(dim(`  Found: ${parts.join(' · ')}`));
}

function printAllowed(o: SetupOptions, by?: string): void {
  const yes = [o.tag && 'the tag', o.tag && o.csp && 'security header', o.reads && 'AI reads', o.payments && 'payments', o.deploy && 'deploying'].filter(Boolean);
  const no = [!o.tag && 'the tag', !o.payments && 'payments', !o.deploy && 'deploying'].filter(Boolean);
  note(dim(`  Allowed${by ? ` by ${by}` : ''}: ${yes.join(', ') || 'nothing'}${no.length ? ` · not ${no.join(', ')}` : ''}`));
}

interface DeployResult {
  /** the owner allowed deploying */
  approved: boolean;
  command?: string;
  ran: boolean;
  ok?: boolean;
  seconds?: number;
  /** the tag showed up on the live site afterwards */
  live?: boolean;
  /** the last lines it printed, when it failed */
  tail?: string[];
  /** in one line: why it failed */
  reason?: string;
  /** the connection dropped during the first try, so it ran a second time */
  retried?: boolean;
}

/** Runs the one deploy command the owner allowed, showing its output as it goes. */
function runDeploy(command: string): Promise<{ ok: boolean; seconds: number; tail: string[] }> {
  const started = Date.now();
  const tail: string[] = [];
  return new Promise((resolve) => {
    const child = spawn(command, { cwd: process.cwd(), shell: true, stdio: ['ignore', 'pipe', 'pipe'], env: process.env });
    const out = (buf: Buffer) => {
      for (const l of buf.toString().split(/\r?\n/)) {
        const line = l.replace(/\x1b\[[0-9;]*[A-Za-z]/g, '').trimEnd();
        if (!line.trim()) continue;
        tail.push(line.slice(0, 300));
        if (tail.length > 12) tail.shift();
        note(dim(`  │ ${line.slice(0, 160)}`));
      }
    };
    child.stdout?.on('data', out);
    child.stderr?.on('data', out);
    const timer = setTimeout(() => child.kill('SIGTERM'), 15 * 60_000);
    const done = (ok: boolean) => {
      clearTimeout(timer);
      resolve({ ok, seconds: Math.round((Date.now() - started) / 1000), tail });
    };
    child.on('error', (e) => {
      tail.push(e.message);
      done(false);
    });
    child.on('close', (code) => done(code === 0));
  });
}

/** After a deploy: is the tag on the live site yet? CDNs can take a moment. */
async function waitForLive(link: SiteLink, seconds: number): Promise<SetupStatus | null> {
  const until = Date.now() + seconds * 1000;
  let s: SetupStatus | null = null;
  for (;;) {
    s = await call<SetupStatus>(link, 'GET', '/setup?fresh=1').catch(orElse(s, '[setup] asking whether the tag is live', link.domain));
    if (s?.page?.has_tag || s?.tracking.receiving || Date.now() > until) return s;
    await new Promise((r) => setTimeout(r, 5000));
  }
}

async function deployStep(a: Args, link: SiteLink, o: SetupOptions, plan: InstallPlan | null): Promise<DeployResult> {
  const changed = Boolean(plan && !plan.manual && plan.changes.length && !has(a, 'dry-run'));
  const local = namedDeploy(a) ?? findDeployCommand(process.cwd());
  const result: DeployResult = { approved: o.deploy, command: o.deployCommand ?? local, ran: false };
  if (!changed || !plan) return result;
  if (!o.deploy) {
    await askToDeploy(link, plan);
    return result;
  }
  // Allowed, but with no command of its own (or a different one than the owner saw): the AI deploys the usual way.
  if (!o.deployCommand || o.deployCommand !== local) {
    const how = o.deployCommand ? `The owner allowed \`${o.deployCommand}\`, but this project now deploys differently, so ask the owner before deploying.` : 'The owner allowed deploying when setup is done. Deploy now, the way this project normally deploys.';
    report(link, 'deploy', 'warn', 'Ready to deploy', {
      todo: { key: 'deploy', who: 'ai', text: o.deployCommand ? 'Your AI asks you before deploying: the way this project deploys has changed.' : 'Your AI deploys your website (you allowed this).', ai: `${how} Then run: ${cliLine(link.app)} status --json` },
    });
    return result;
  }
  note();
  note(`  ${bold('Deploying')} ${dim(`${o.deployCommand}  (allowed${o.by ? ` by ${o.by}` : ''})`)}`);
  report(link, 'deploy', 'start', `Deploying with ${o.deployCommand}`);
  let r = await runDeploy(o.deployCommand);
  if (!r.ok && r.tail.some((l) => NETWORK_BLIP.test(l))) {
    note(dim('  The connection dropped. Trying once more…'));
    result.retried = true;
    r = await runDeploy(o.deployCommand);
  }
  result.ran = true;
  result.ok = r.ok;
  result.seconds = r.seconds;
  if (!r.ok) {
    result.tail = r.tail;
    result.reason = reasonOf(r.tail);
    fail('The deploy failed', result.reason);
    report(link, 'deploy', 'fail', `The deploy failed after ${r.seconds}s`, {
      todo: { key: 'deploy', who: 'ai', text: 'The deploy failed. Your AI is looking at why.', ai: `\`${o.deployCommand}\` failed: ${result.reason} (its last lines are in the JSON as deploy.tail). Fix the cause, deploy again the way this project normally does, then run: ${cliLine(link.app)} status --json` },
    });
    return result;
  }
  tick('Deployed', `${r.seconds}s`);
  report(link, 'deploy', 'ok', `Deployed in ${r.seconds}s`);
  note(dim(`  Checking ${link.domain}…`));
  const live = await waitForLive(link, 60);
  result.live = Boolean(live?.page?.has_tag || live?.tracking.receiving);
  if (result.live) {
    tick(`The tag is live on ${link.domain}`);
    report(link, 'live', 'ok', `The tag is live on ${link.domain}`, { done: ['deploy', 'install'] });
  } else warn(`The tag isn't on ${link.domain} yet`, 'Some hosts take a minute. Run status again shortly');
  return result;
}

/**
 * Reads by ChatGPT, Claude and other AI apps never run the tag, so the site's own server has to say when they happen.
 * Where the host allows it (Vercel, Next.js, Netlify, Cloudflare Pages) that's one small file next to the tag, and it
 * goes out with the same deploy. Elsewhere nothing is written; `ranktape reads` explains the other ways.
 */
async function addReads(a: Args, link: SiteLink, plan: NonNullable<Awaited<ReturnType<typeof runInstall>>>): Promise<void> {
  const reads = planReads(process.cwd(), { server: link.app, domain: link.domain });
  if (reads.already) {
    tick('AI reads', 'already on');
    return;
  }
  if (!reads.file || !reads.content) return;
  if (has(a, 'dry-run')) {
    note(dim(`  Would add ${reads.file} so AI reads show`));
    return;
  }
  writeReads(process.cwd(), reads);
  plan.changes.push({ file: reads.file, what: 'AI reads', before: '', after: reads.content });
  tick('AI reads', reads.file);
  report(link, 'reads', 'ok', `Added ${reads.file}: reads by ChatGPT, Claude and others show once it's deployed`);
}

export async function setupCommand(a: Args): Promise<void> {
  const app = appFrom(a);
  const cwd = process.cwd();
  const named = theDomain(a);
  const domain = named ?? guessDomain(cwd);
  // Use this computer's connection only when we know which site this folder is. Otherwise the owner picks it.
  const before = domain ? await workingLink(a, domain, '/setup?fresh=1') : null;
  let scan: ProjectScan | undefined;
  if (!before) {
    // What setup would do here, worked out first (reading only) so the owner sees it before saying yes.
    scan = scanProject(cwd, `${app}/tape.js`, domain);
    scan.ask = askedFor(a);
    const asked = namedDeploy(a);
    if (asked) scan.deploy = asked;
    printScan(scan, domain);
  }
  const link: SiteLink & { options?: SetupOptions } = before ?? (await signIn(a, app, domain, scan));
  if (before) {
    note();
    note(`  ${bold('RankTape')} ${dim('·')} ${link.domain}`);
  }
  note();
  tick(before ? 'Connected' : 'Connected this computer', before ? '' : 'first time only');
  report(link, 'connect', 'ok', 'Connected from this computer');

  // Remember the site for this folder, so later commands don't have to ask.
  const project = readProject();
  if (!project.url && !has(a, 'dry-run')) writeProject({ ...project, url: link.domain });

  const s = await statusFrom(link, '/setup?fresh=1');
  if (!s.server_is_public) warn('This RankTape server only exists on your computer', 'The tag will not work on a real website until it has a public https address');
  // Just approved: what the owner chose on that screen. Already connected: what they chose for this site.
  const approved = (link as SiteLink & { options?: SetupOptions }).options;
  const allowed: SetupOptions = { ...DEFAULT_OPTIONS, ...(approved ?? s.options ?? {}) };
  const o = narrowed(allowed, a);
  printAllowed(o, allowed.by);

  const plan = o.tag ? await runInstall(a, link, s, { csp: o.csp }) : null;
  if (!o.tag) note(dim('  Not adding the tag (turned off)'));
  if (plan && o.reads) await addReads(a, link, plan);

  const env = { ...projectEnv(cwd), ...process.env };
  const results: PayResult[] = [];
  if (o.payments && !has(a, 'dry-run')) {
    const info = await call<Integrations>(link, 'GET', '/integrations').catch(orElse(null, '[setup] the payment connections', link.domain));
    if (info) {
      for (const id of [...new Set([...detectPayments(cwd, env), ...(s.page?.payments_seen ?? [])])]) {
        if (!info.providers.some((p) => p.id === id) || o.skipPay.includes(id)) continue;
        const r = await connectOne(a, link, id, info, env);
        printPay(r);
        const [status, text] = reportText(r);
        report(link, 'payments', status, text, payLeft(r));
        results.push(r);
      }
    }
    if (!results.length) note(dim(`  No payment company found in this project. Connect one later: ${cliLine(link.app)} pay <company>`));
  } else if (!o.payments) note(dim('  Not connecting payments (turned off)'));

  const deploy = await deployStep(a, link, o, plan);

  await reportsSent();
  const seen = await call<SetupStatus>(link, 'GET', '/setup').catch(orElse(s, '[setup] the setup status', link.domain));
  // Deployed and live, with no visit yet: the owner's own browser makes the first one.
  const tested = deploy.live ? sendTestVisit(a, seen) : null;
  const needsDeploy = Boolean(plan?.changes.length) && !deploy.live;
  const inCode = plan ? !plan.manual && (plan.changes.length > 0 || plan.already.length > 0) : tagInCode(a, seen);
  const verdict = verdictFor(seen, inCode, deploy.ok === false ? (deploy.reason ?? '') : null, deploy.live);
  const after = honest(seen, verdict);
  note();
  if (verdict.state === 'working') tick(verdict.say);
  else note(`  ${bold(verdict.say)}`);
  if (after.todo?.some((t) => t.key !== verdict.state)) printLeft(after);
  note();
  note(`  ${dashboardUrl(link)}`);
  note();
  report(link, 'done', 'ok', needsDeploy ? 'Setup finished. Waiting for the site to be deployed' : 'Setup finished');

  if (has(a, 'json')) {
    say(
      JSON.stringify(
        {
          state: verdict.state,
          say: verdict.say,
          site: link.domain,
          dashboard: dashboardUrl(link),
          tag: s.tag,
          tracker_origin: s.tracker_origin,
          allowed: o,
          install: plan && { framework: plan.framework, dir: plan.dir, changed: plan.changes.map((c) => ({ file: c.file, what: c.what })), already: plan.already, manual: plan.manual, warnings: plan.warnings, left_out: plan.left_out ?? [], kept_clean: plan.kept_clean ?? [] },
          payments: results,
          deploy,
          receiving: after.tracking.receiving,
          next: verdict.state === 'working' ? after.next : verdict.state,
          next_steps: after.next_steps ?? [],
          test_visit: tested && { url: tested.url, opened: tested.opened },
          commands: { status: `${cliLine(link.app)} status --json`, pay: `${cliLine(link.app)} pay <company>`, brain: `${cliLine(link.app)} brain` },
        },
        null,
        2,
      ),
    );
  } else if (plan?.manual) {
    say(plan.manual);
  }
  if (results.some((r) => r.status === 'failed') || deploy.ok === false) process.exitCode = 1;
}
