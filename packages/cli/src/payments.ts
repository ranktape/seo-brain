import { execFileSync } from 'node:child_process';
import { existsSync, readFileSync } from 'node:fs';
import { join, relative } from 'node:path';
import { readDeps, walk } from './install';
import { projectFile } from './project';
import { orElse, tell } from '@ranktape/engine';

/**
 * Connecting a payment company without its dashboard. Your payment key stays on this computer: we use it to
 * create the webhook directly at the payment company, and only the webhook's signing secret goes to RankTape.
 */

export type Fetch = (url: string, init?: RequestInit) => Promise<Response>;

export interface Created {
  /** the signing secret; undefined when we chose it ourselves */
  secret?: string;
  /** live or test */
  mode: 'live' | 'test';
  /** an endpoint for this address already existed */
  reused: boolean;
  /** old RankTape webhooks that led nowhere any more, removed */
  removed?: number;
}

export class ProviderError extends Error {}

export const AUTOMATIC = new Set(['stripe', 'paddle', 'polar', 'dodo', 'lemonsqueezy']);

export const KEY_NAMES: Record<string, string[]> = {
  stripe: ['STRIPE_SECRET_KEY', 'STRIPE_API_KEY', 'STRIPE_SK', 'STRIPE_KEY'],
  paddle: ['PADDLE_API_KEY', 'PADDLE_SECRET_KEY', 'PADDLE_KEY'],
  polar: ['POLAR_ACCESS_TOKEN', 'POLAR_API_KEY', 'POLAR_TOKEN', 'POLAR_OAT'],
  dodo: ['DODO_PAYMENTS_API_KEY', 'DODO_API_KEY', 'DODO_SECRET_KEY'],
  lemonsqueezy: ['LEMONSQUEEZY_API_KEY', 'LEMON_SQUEEZY_API_KEY', 'LS_API_KEY'],
  razorpay: ['RAZORPAY_KEY_SECRET', 'RAZORPAY_SECRET', 'RAZORPAY_KEY_ID'],
  cashfree: ['CASHFREE_SECRET_KEY', 'CASHFREE_CLIENT_SECRET', 'CASHFREE_APP_ID'],
  shopify: ['SHOPIFY_ADMIN_TOKEN', 'SHOPIFY_ACCESS_TOKEN'],
  woocommerce: ['WOOCOMMERCE_CONSUMER_KEY', 'WC_CONSUMER_KEY'],
};

const SDKS: Array<[RegExp, string]> = [
  [/^stripe$|^@stripe\//, 'stripe'],
  [/^razorpay$/, 'razorpay'],
  [/^@paddle\//, 'paddle'],
  [/^@polar-sh\//, 'polar'],
  [/^dodopayments/, 'dodo'],
  [/^@lemonsqueezy\/|^lemonsqueezy/, 'lemonsqueezy'],
  [/^cashfree-|^@cashfreepayments\//, 'cashfree'],
  [/^@shopify\//, 'shopify'],
  [/^@woocommerce\//, 'woocommerce'],
];

const ENV_FILES = ['.env', '.env.local', '.env.production', '.env.production.local', '.env.development', '.env.development.local', '.dev.vars'];

/** Values from the project's .env files. Read only on this computer. */
export function projectEnv(cwd: string): Record<string, string> {
  const out: Record<string, string> = {};
  for (const name of ENV_FILES) {
    const file = join(cwd, name);
    if (!existsSync(file)) continue;
    for (const line of readFileSync(file, 'utf8').split('\n')) {
      const m = line.match(/^\s*(?:export\s+)?([A-Z][A-Z0-9_]*)\s*=\s*(.*?)\s*$/);
      if (!m) continue;
      const v = m[2]!.replace(/^(['"])(.*)\1$/, '$2');
      if (v) out[m[1]!] ??= v;
    }
  }
  return out;
}

export function findKey(provider: string, env: Record<string, string | undefined>): { name: string; value: string } | null {
  for (const name of KEY_NAMES[provider] ?? []) {
    const value = env[name];
    if (value) return { name, value };
  }
  return null;
}

/**
 * Where a project keeps a key, when it isn't in an env file: the Mac's Keychain or 1Password. Written in ranktape.json,
 * e.g. "keys": { "dodo": "keychain:my-dodo-live" }, or passed as --key-from. The key is read on this computer when the
 * command runs, used once, and never saved or sent anywhere. The Mac or 1Password may ask the owner first.
 */
export const KEY_REF = /^(keychain:([\w.@ -]{1,100})|op:\/\/[^\s'"`$;|&<>]{3,200}|env:[A-Z][A-Z0-9_]{1,80})$/;

export function keyRefFor(cwd: string, provider: string): string | undefined {
  try {
    const keys = (JSON.parse(readFileSync(projectFile(cwd), 'utf8')) as { keys?: Record<string, string> }).keys;
    const ref = keys?.[provider];
    return typeof ref === 'string' && KEY_REF.test(ref) ? ref : undefined;
  } catch {
    return undefined;
  }
}

/**
 * The Keychain item a project's own scripts read a payment key from (`security find-generic-password … -s <name>`),
 * so a key kept there needs no extra step. Only names that mention the company, live ones first, and only items that
 * really exist (checked without reading the secret).
 */
export function keychainItemFor(cwd: string, provider: string, exists: (account: string | undefined, name: string) => boolean = keychainHas): string | undefined {
  const word = KEYCHAIN_WORD[provider];
  if (!word) return undefined;
  const found: Array<{ ref: string; rank: number }> = [];
  for (const file of walk(cwd, (n) => /\.(js|mjs|cjs|ts|sh|zsh|bash|py|rb)$/.test(n), 3000)) {
    const rel = relative(cwd, file);
    if (TEST_FILE.test(rel) || rel.split(/[\\/]/).some((part) => NOT_OURS.test(part))) continue;
    let text: string;
    try {
      text = readFileSync(file, 'utf8');
    } catch (e) {
      tell('[payments] reading a file', file, e);
      continue;
    }
    if (!/find-generic-password/.test(text)) continue;
    const account = text.match(/["']-a["']\s*,\s*["']([\w.@-]{1,60})["']/)?.[1] ?? text.match(/find-generic-password[^\n]*?\s-a\s+["']?([\w.@-]{1,60})/)?.[1];
    for (const m of text.matchAll(new RegExp(`["'\\s]([\\w.-]{0,40}${word}[\\w.-]{0,40})["'\\s]`, 'gi'))) {
      const name = m[1]!;
      if (!/^[\w.-]{3,100}$/.test(name) || /\.(js|ts|json|sh|md)$/.test(name) || found.some((f) => f.ref.endsWith(name))) continue;
      const rank = /live|prod/i.test(name) ? 0 : /test|sandbox|review|staging|dev/i.test(name) ? 2 : 1;
      if (exists(account, name)) found.push({ ref: `keychain:${account ? `${account}@` : ''}${name}`, rank });
    }
  }
  return found.sort((a, b) => a.rank - b.rank)[0]?.ref;
}

const KEYCHAIN_WORD: Record<string, string> = { stripe: 'stripe', paddle: 'paddle', polar: 'polar', dodo: 'dodo', lemonsqueezy: 'lemon', razorpay: 'razorpay', cashfree: 'cashfree' };

/** Is there such an item? Asks only for its details, never its secret, so the Mac shows no prompt. */
function keychainHas(account: string | undefined, name: string): boolean {
  if (process.platform !== 'darwin') return false;
  try {
    execFileSync('security', ['find-generic-password', ...(account ? ['-a', account] : []), '-s', name], { stdio: 'ignore', timeout: 5000 });
    return true;
  } catch (e) {
    // No such item is the usual answer here.
    tell('[payments] asking the keychain for an item', name, e);
    return false;
  }
}

export function readKeyRef(ref: string, env: Record<string, string | undefined> = process.env): string | undefined {
  if (!KEY_REF.test(ref)) throw new ProviderError(`Can't read "${ref}". Use keychain:<name>, keychain:<account>@<name>, op://<vault>/<item>/<field> or env:<NAME>.`);
  if (ref.startsWith('env:')) return env[ref.slice(4)] || undefined;
  const run = (cmd: string, args: string[]): string | undefined => {
    try {
      // No shell: the name can't run anything. Waits while the Mac or 1Password asks the owner.
      return execFileSync(cmd, args, { encoding: 'utf8', stdio: ['ignore', 'pipe', 'ignore'], timeout: 90_000 }).trim() || undefined;
    } catch (e) {
      // The error names the command and the reference, never the key: its output is never in it.
      tell(`[payments] reading a key with ${cmd}`, ref, e);
      return undefined;
    }
  };
  if (ref.startsWith('op://')) return run('op', ['read', ref]);
  if (process.platform !== 'darwin') throw new ProviderError('keychain: only works on a Mac.');
  const name = ref.slice('keychain:'.length);
  const at = name.indexOf('@');
  return at > 0 ? run('security', ['find-generic-password', '-a', name.slice(0, at), '-s', name.slice(at + 1), '-w']) : run('security', ['find-generic-password', '-s', name, '-w']);
}

/** Which payment companies this project uses: from its packages and its keys. */
export function detectPayments(cwd: string, env: Record<string, string | undefined>): string[] {
  const found = new Set<string>();
  const dirs = [cwd, join(cwd, 'web'), join(cwd, 'server'), join(cwd, 'backend'), join(cwd, 'api'), join(cwd, 'apps/web'), join(cwd, 'apps/api'), join(cwd, 'apps/server')];
  for (const dir of dirs) {
    const deps = readDeps(dir);
    if (!deps) continue;
    for (const dep of Object.keys(deps)) for (const [re, id] of SDKS) if (re.test(dep)) found.add(id);
  }
  for (const [id, names] of Object.entries(KEY_NAMES)) if (names.some((n) => env[n])) found.add(id);
  // Many projects call the payment company directly (no library) and keep the key only at their host
  // (Vercel, Supabase, Cloudflare). Their code still names the company's address or its key.
  for (const id of paymentsInCode(cwd)) found.add(id);
  return [...found];
}

/** Payment companies a project's code talks to: their API or checkout addresses, or their key names. */
const IN_CODE: Array<[RegExp, string]> = [
  [/api\.stripe\.com|js\.stripe\.com|buy\.stripe\.com|checkout\.stripe\.com|\bSTRIPE_(SECRET|API)_KEY\b/, 'stripe'],
  [/api\.paddle\.com|sandbox-api\.paddle\.com|cdn\.paddle\.com|\bPADDLE_(API|SECRET)_KEY\b/, 'paddle'],
  [/api\.polar\.sh|sandbox-api\.polar\.sh|\bPOLAR_ACCESS_TOKEN\b/, 'polar'],
  [/(live|test|checkout)\.dodopayments\.com|\bDODO_PAYMENTS_API_KEY\b|\bDODO_API_KEY\b/, 'dodo'],
  [/api\.lemonsqueezy\.com|\.lemonsqueezy\.com\/buy|\bLEMON_?SQUEEZY_API_KEY\b/, 'lemonsqueezy'],
  [/api\.razorpay\.com|checkout\.razorpay\.com|\bRAZORPAY_KEY_(ID|SECRET)\b/, 'razorpay'],
  [/api\.cashfree\.com|sdk\.cashfree\.com|\bCASHFREE_(APP_ID|SECRET_KEY)\b/, 'cashfree'],
];
const SCANNED = /\.(ts|tsx|js|jsx|mjs|cjs|vue|svelte|astro|py|rb|php|go|rs|html|sql|toml|ya?ml)$/;

// Copied-in code that isn't the project's own: design references, samples, docs, old copies.
const NOT_OURS = /^(design[-_]?refs?|refs?|references?|inspiration|third[-_]?party|samples?|demos?|docs?|archive[sd]?|old|backups?|legacy)$/i;

export function paymentsInCode(cwd: string, limit = 4000): string[] {
  const found = new Set<string>();
  for (const file of walk(cwd, (n) => SCANNED.test(n), limit)) {
    if (found.size === IN_CODE.length) break;
    if (relative(cwd, file).split(/[\\/]/).slice(0, -1).some((seg) => NOT_OURS.test(seg))) continue;
    let text: string;
    try {
      text = readFileSync(file, 'utf8');
    } catch (e) {
      tell('[payments] reading a file', file, e);
      continue;
    }
    if (text.length > 2_000_000) continue;
    for (const [re, id] of IN_CODE) if (!found.has(id) && re.test(text)) found.add(id);
  }
  return [...found];
}

async function answer<T>(res: Response, who: string): Promise<T> {
  const text = await res.text();
  let body: unknown = null;
  try {
    body = text ? JSON.parse(text) : null;
  } catch {
    /* not JSON */
  }
  if (!res.ok) {
    const b = body as { error?: { message?: string; detail?: string } | string; errors?: Array<{ detail?: string }>; message?: string; detail?: string } | null;
    const err = typeof b?.error === 'string' ? b.error : (b?.error?.message ?? b?.error?.detail ?? b?.errors?.[0]?.detail ?? b?.message ?? b?.detail);
    if (res.status === 401 || res.status === 403) throw new ProviderError(`${who} refused this key (${res.status}). ${err ?? ''} Check that it can manage webhooks.`.trim());
    throw new ProviderError(`${who} answered ${res.status}. ${err ?? ''}`.trim());
  }
  return body as T;
}

const json = (key: string, extra: Record<string, string> = {}) => ({ Authorization: `Bearer ${key}`, 'Content-Type': 'application/json', Accept: 'application/json', ...extra });

/**
 * RankTape webhooks an earlier setup left at the payment company that now lead nowhere: the website was deleted
 * and added again, say. They fail on every sale, and the payment company keeps retrying and emailing the owner.
 * Only ours, on this same RankTape, and only when RankTape itself answers that the connection is gone; anything
 * else (another site's live connection, a server that can't tell, no answer) stays.
 */
async function leftovers<T>(items: T[], urlOf: (x: T) => string | undefined, url: string, f: Fetch): Promise<T[]> {
  const ours = url.match(/^(https?:\/\/[^/]+\/api\/webhooks\/[a-z]+\/)[\w-]+$/)?.[1];
  if (!ours) return [];
  const gone: T[] = [];
  for (const x of items) {
    const u = urlOf(x);
    if (!u || u === url || !u.startsWith(ours) || !/^[\w-]{4,64}$/.test(u.slice(ours.length))) continue;
    const res = await f(u, { headers: { Accept: 'application/json' } }).catch(orElse(null, '[payments] asking an old webhook address', 'a leftover webhook'));
    if (res?.status !== 404) continue;
    const said = (await res.json().catch(() => null)) as { connected?: unknown } | null;
    if (said?.connected === false) gone.push(x);
  }
  return gone;
}

async function removeLeftovers<T extends { id: string | number }>(items: T[], urlOf: (x: T) => string | undefined, url: string, f: Fetch, remove: (id: string) => Promise<Response>): Promise<number> {
  let n = 0;
  for (const x of await leftovers(items, urlOf, url, f)) {
    const res = await remove(String(x.id)).catch(orElse(null, '[payments] removing a leftover webhook', String(x.id)));
    if (res?.ok) n++;
  }
  return n;
}

async function stripe(key: string, url: string, events: string[], f: Fetch): Promise<Created> {
  const headers = { Authorization: `Bearer ${key}`, 'Content-Type': 'application/x-www-form-urlencoded' };
  const mode = /_test_/.test(key) ? 'test' : 'live';
  // A secret can only be read at creation, so an endpoint left over from an earlier run is replaced.
  const list = await answer<{ data: Array<{ id: string; url: string }> }>(await f('https://api.stripe.com/v1/webhook_endpoints?limit=100', { headers }), 'Stripe');
  const old = list.data.find((e) => e.url === url);
  if (old) await answer(await f(`https://api.stripe.com/v1/webhook_endpoints/${old.id}`, { method: 'DELETE', headers }), 'Stripe');
  const removed = await removeLeftovers(list.data, (e) => e.url, url, f, (id) => f(`https://api.stripe.com/v1/webhook_endpoints/${id}`, { method: 'DELETE', headers }));
  const body = new URLSearchParams({ url, description: 'RankTape' });
  for (const e of events) body.append('enabled_events[]', e);
  const made = await answer<{ secret?: string }>(await f('https://api.stripe.com/v1/webhook_endpoints', { method: 'POST', headers, body }), 'Stripe');
  if (!made.secret) throw new ProviderError('Stripe did not return a signing secret.');
  return { secret: made.secret, mode, reused: Boolean(old), ...(removed ? { removed } : {}) };
}

async function paddle(key: string, url: string, events: string[], f: Fetch): Promise<Created> {
  const sandbox = /_sdbx_/.test(key);
  const base = sandbox ? 'https://sandbox-api.paddle.com' : 'https://api.paddle.com';
  const list = await answer<{ data: Array<{ id: string; destination: string; endpoint_secret_key?: string }> }>(await f(`${base}/notification-settings`, { headers: json(key) }), 'Paddle');
  const old = list.data.find((e) => e.destination === url);
  const removed = await removeLeftovers(list.data, (e) => e.destination, url, f, (id) => f(`${base}/notification-settings/${id}`, { method: 'DELETE', headers: json(key) }));
  const gone = removed ? { removed } : {};
  if (old?.endpoint_secret_key) return { secret: old.endpoint_secret_key, mode: sandbox ? 'test' : 'live', reused: true, ...gone };
  const made = await answer<{ data: { endpoint_secret_key?: string } }>(await f(`${base}/notification-settings`, { method: 'POST', headers: json(key), body: JSON.stringify({ description: 'RankTape', type: 'url', destination: url, subscribed_events: events }) }), 'Paddle');
  if (!made.data.endpoint_secret_key) throw new ProviderError('Paddle did not return a secret key.');
  return { secret: made.data.endpoint_secret_key, mode: sandbox ? 'test' : 'live', reused: false, ...gone };
}

async function polar(key: string, url: string, events: string[], f: Fetch, env: Record<string, string | undefined>): Promise<Created> {
  const sandbox = env.POLAR_SERVER === 'sandbox' || env.POLAR_ENV === 'sandbox';
  const base = sandbox ? 'https://sandbox-api.polar.sh/v1' : 'https://api.polar.sh/v1';
  const list = await answer<{ items: Array<{ id: string; url: string; secret?: string }> }>(await f(`${base}/webhooks/endpoints?limit=100`, { headers: json(key) }), 'Polar');
  const old = list.items.find((e) => e.url === url);
  const removed = await removeLeftovers(list.items, (e) => e.url, url, f, (id) => f(`${base}/webhooks/endpoints/${id}`, { method: 'DELETE', headers: json(key) }));
  const gone = removed ? { removed } : {};
  if (old?.secret) return { secret: old.secret, mode: sandbox ? 'test' : 'live', reused: true, ...gone };
  const made = await answer<{ secret?: string }>(await f(`${base}/webhooks/endpoints`, { method: 'POST', headers: json(key), body: JSON.stringify({ url, format: 'raw', events }) }), 'Polar');
  if (!made.secret) throw new ProviderError('Polar did not return a secret.');
  return { secret: made.secret, mode: sandbox ? 'test' : 'live', reused: false, ...gone };
}

async function dodo(key: string, url: string, events: string[], f: Fetch, env: Record<string, string | undefined>): Promise<Created> {
  const wantsTest = /test/i.test(env.DODO_PAYMENTS_ENVIRONMENT ?? env.DODO_PAYMENTS_ENV ?? env.DODO_ENV ?? '');
  const bases = wantsTest ? ['https://test.dodopayments.com'] : ['https://live.dodopayments.com', 'https://test.dodopayments.com'];
  let lastError: Error | null = null;
  for (const base of bases) {
    const mode = base.includes('test.') ? 'test' : 'live';
    try {
      const list = await answer<{ data?: Array<{ id: string; url: string }> }>(await f(`${base}/webhooks?page_size=100`, { headers: json(key) }), 'Dodo Payments');
      const old = list.data?.find((e) => e.url === url);
      const removed = await removeLeftovers(list.data ?? [], (e) => e.url, url, f, (wid) => f(`${base}/webhooks/${wid}`, { method: 'DELETE', headers: json(key) }));
      const id = old?.id ?? (await answer<{ id: string }>(await f(`${base}/webhooks`, { method: 'POST', headers: json(key), body: JSON.stringify({ url, description: 'RankTape', filter_types: events }) }), 'Dodo Payments')).id;
      const got = await answer<{ secret?: string }>(await f(`${base}/webhooks/${id}/secret`, { headers: json(key) }), 'Dodo Payments');
      if (!got.secret) throw new ProviderError('Dodo Payments did not return a secret.');
      return { secret: got.secret, mode, reused: Boolean(old), ...(removed ? { removed } : {}) };
    } catch (e) {
      lastError = e as Error;
      // A test key is refused by the live address, and the other way round. Try the other one.
      if (!/refused this key/.test(lastError.message)) throw lastError;
    }
  }
  throw lastError ?? new ProviderError('Dodo Payments did not answer.');
}

async function lemonsqueezy(key: string, url: string, events: string[], secret: string, f: Fetch, env: Record<string, string | undefined>): Promise<Created> {
  const headers = { Authorization: `Bearer ${key}`, Accept: 'application/vnd.api+json', 'Content-Type': 'application/vnd.api+json' };
  const stores = await answer<{ data: Array<{ id: string; attributes?: { name?: string } }> }>(await f('https://api.lemonsqueezy.com/v1/stores', { headers }), 'Lemon Squeezy');
  const wanted = env.LEMONSQUEEZY_STORE_ID ?? env.LEMON_SQUEEZY_STORE_ID;
  const store = wanted ?? stores.data[0]?.id;
  if (!store) throw new ProviderError('This Lemon Squeezy account has no store yet.');
  if (!wanted && stores.data.length > 1) throw new ProviderError(`This account has ${stores.data.length} stores. Set LEMONSQUEEZY_STORE_ID to one of: ${stores.data.map((s) => `${s.id} (${s.attributes?.name ?? 'store'})`).join(', ')}.`);
  const list = await answer<{ data: Array<{ id: string; attributes?: { url?: string } }> }>(await f('https://api.lemonsqueezy.com/v1/webhooks?page[size]=100', { headers }), 'Lemon Squeezy');
  const old = list.data.find((e) => e.attributes?.url === url);
  if (old) await answer(await f(`https://api.lemonsqueezy.com/v1/webhooks/${old.id}`, { method: 'DELETE', headers }), 'Lemon Squeezy');
  const removed = await removeLeftovers(list.data, (e) => e.attributes?.url, url, f, (id) => f(`https://api.lemonsqueezy.com/v1/webhooks/${id}`, { method: 'DELETE', headers }));
  await answer(await f('https://api.lemonsqueezy.com/v1/webhooks', { method: 'POST', headers, body: JSON.stringify({ data: { type: 'webhooks', attributes: { url, events, secret }, relationships: { store: { data: { type: 'stores', id: String(store) } } } } }) }), 'Lemon Squeezy');
  return { mode: 'live', reused: Boolean(old), ...(removed ? { removed } : {}) };
}

/** Creates (or finds) the webhook at the payment company and returns what RankTape needs to check its signature. */
export async function createWebhook(provider: string, key: string, url: string, events: string[], o: { secret?: string; fetch?: Fetch; env?: Record<string, string | undefined> } = {}): Promise<Created> {
  const f = o.fetch ?? ((u, i) => fetch(u, i));
  const env = o.env ?? process.env;
  switch (provider) {
    case 'stripe':
      return stripe(key, url, events, f);
    case 'paddle':
      return paddle(key, url, events, f);
    case 'polar':
      return polar(key, url, events, f, env);
    case 'dodo':
      return dodo(key, url, events, f, env);
    case 'lemonsqueezy':
      if (!o.secret) throw new ProviderError('Lemon Squeezy needs a secret we choose.');
      return lemonsqueezy(key, url, events, o.secret, f, env);
    default:
      throw new ProviderError(`${provider} can't be connected automatically.`);
  }
}

// ---- matching each sale to its visit ---------------------------------------------------------------

const CHECKOUT_CALLS: Record<string, RegExp> = {
  stripe: /checkout\.sessions\.create|paymentIntents\.create|subscriptions\.create|buy\.stripe\.com|\/v1\/checkout\/sessions["'`]/,
  razorpay: /orders\.create|subscriptions\.create|new Razorpay\(|\/v1\/(orders|subscriptions)["'`]/,
  paddle: /Paddle\.Checkout\.open|transactions\.create|["'`]\/transactions["'`]/,
  polar: /checkouts\.create|checkouts\.custom\.create|\/v1\/checkouts(\/custom)?\/?["'`]/,
  // Called directly too: call("POST", "/checkouts", body)
  dodo: /checkoutSessions\.create|payments\.create|subscriptions\.create|["'`]\/(checkouts|payments|subscriptions)["'`]/,
  lemonsqueezy: /createCheckout|\/checkout\/buy\/|lemonsqueezy\.com\/buy|\/v1\/checkouts["'`]/,
  cashfree: /PGCreateOrder|orders\.create|createOrder|\/pg\/orders["'`]/,
};

/** A plain API path like "/checkouts" only counts in a file that is about that company. */
const ABOUT: Record<string, RegExp> = { dodo: /dodo/i, paddle: /paddle/i, polar: /polar/i, stripe: /stripe/i, razorpay: /razorpay/i, lemonsqueezy: /lemon/i, cashfree: /cashfree/i };
const TEST_FILE = /\.(test|spec)\.[a-z]+$|(^|\/)(__mocks__|mocks?)\//;

/**
 * The exact change, for the place the checkout gets created. `ref` comes from `ranktape.ref()` in the browser. Where the
 * tag sees for itself which checkout somebody leaves for (Stripe, Dodo), there is nothing to change.
 */
export const SALE_LINK: Record<string, string> = {
  stripe: 'nothing to add for Stripe Checkout or a Payment Link: the tag sees which checkout somebody leaves for. With a card form of your own, a sale only counts when the payment carries metadata: { ranktape_ref: ref }',
  razorpay: 'notes: { ranktape_ref: ref }   (send ranktape.ref() from the browser when checkout starts)',
  paddle: 'customData: { ranktape_ref: ranktape.ref() }',
  polar: 'metadata: { ranktape_ref: ref }   (send ranktape.ref() from the browser when checkout starts)',
  dodo: 'nothing to add for a payment link or a checkout session: the tag sees which checkout somebody leaves for. Only with a checkout inside your page: metadata: { ranktape_ref: ref }',
  lemonsqueezy: "checkout[custom][ranktape_ref]=ranktape.ref()   (links to Lemon Squeezy on your pages are tagged automatically)",
  cashfree: 'order_tags: { ranktape_ref: ref }   (send ranktape.ref() from the browser when checkout starts)',
};

export interface CheckoutSpot {
  file: string;
  line: number;
  text: string;
}

const CODE = /\.(ts|tsx|js|jsx|mjs|cjs|vue|svelte|astro|py|rb|php|go)$/;

/** How likely a line is where a sale starts: a create or POST in the app's own server code, not a one-off script. */
function likely(spot: CheckoutSpot): number {
  let n = 0;
  if (/POST|create|new Razorpay|Checkout\.open/i.test(spot.text)) n += 3;
  if (/["'`]GET["'`]/.test(spot.text)) n -= 2;
  if (/(^|\/)(api|server|routes?|functions|lib|src|app|pages\/api|backend)\//.test(spot.file)) n += 2;
  if (/^(scripts?|tools?|bin|cli)\//.test(spot.file)) n -= 4;
  return n;
}

/** Where the project creates a checkout, so the one-line change can go in the right place. Best guess first. */
export function findCheckoutCode(cwd: string, provider: string, limit = 5): CheckoutSpot[] {
  const re = CHECKOUT_CALLS[provider];
  if (!re) return [];
  const spots: CheckoutSpot[] = [];
  for (const file of walk(cwd, (n) => CODE.test(n), 4000)) {
    const rel = relative(cwd, file);
    // Tests and copied-in folders call checkout too, but that's not where a sale starts.
    if (TEST_FILE.test(rel) || rel.split(/[\\/]/).some((part) => NOT_OURS.test(part))) continue;
    let text: string;
    try {
      text = readFileSync(file, 'utf8');
    } catch (e) {
      tell('[payments] reading a file', file, e);
      continue;
    }
    if (!re.test(text) || /(?:ranktape|omh)(?:_ref|\.ref\()/.test(text) || (ABOUT[provider] && !ABOUT[provider]!.test(text))) continue;
    const lines = text.split('\n');
    for (let i = 0; i < lines.length && spots.length < 40; i++) {
      if (re.test(lines[i]!)) spots.push({ file: rel, line: i + 1, text: lines[i]!.trim().slice(0, 120) });
    }
    if (spots.length >= 40) break;
  }
  const ranked = spots.map((spot, i) => ({ spot, i, score: likely(spot) })).sort((a, b) => b.score - a.score || a.i - b.i);
  // When the app's own checkout call is there, scripts and reads are only noise for whoever makes the change.
  const best = ranked[0]?.score ?? 0;
  return ranked
    .filter((x) => best <= 0 || x.score > 0)
    .slice(0, limit)
    .map((x) => x.spot);
}
