/**
 * Google is moving: the dates Google rolled out ranking updates (core, spam, Discover and the like), so a verdict whose
 * days overlap one can say so. From Google's own Search Status Dashboard.
 *
 * The feed: https://status.search.google.com/incidents.json, the "JSON History" every incident page links to, with its
 * schema at /incidents.schema.json (Proven, read 22 Dec 2026: 13 incidents back to December 2025, each with begin, end,
 * external_desc, uri, affected_products and its updates' text).
 *
 * Two things in the feed are not what they look like. An update can be "preannounced" weeks before it starts (the
 * January 2027 core update, preannounced on 16 Dec 2026): until Google posts "Released", it hasn't begun, so it isn't
 * listed. And `begin` is the first post, so for a preannounced one the start is the date in "Released the … on
 * December 2, 2026", not `begin`.
 */

export const UPDATES_FEED = 'https://status.search.google.com/incidents.json';

export interface GoogleUpdate {
  name: string;
  /** YYYY-MM-DD (UTC) */
  start: string;
  /** YYYY-MM-DD (UTC), or null while it is still rolling out */
  end: string | null;
  url: string;
}

const SITE = 'https://status.search.google.com/';
/** The dashboard's "Ranking" product (incidents.json, affected_products[].id). */
const RANKING = 'rGHU1u87FJnkP6W2GwMi';

const at = (id: string) => `${SITE}incidents/${id}`;

/** Read by hand from the dashboard's Ranking history on 22 Dec 2026: every ranking update of 2025 and 2026. */
export const BUNDLED: GoogleUpdate[] = [
  { name: 'December 2026 spam update', start: '2026-12-08', end: '2026-12-09', url: at('heo3hA3QQ3rnMjqxFW5z') },
  // Preannounced 24 Nov; "Released the December 2026 core update on December 2, 2026".
  { name: 'December 2026 core update', start: '2026-12-02', end: '2026-12-18', url: at('AXrqxXXdtSjj3672ux7X') },
  { name: 'November 2026 core update', start: '2026-11-10', end: '2026-11-24', url: at('WLxcJyC6jMWMfryxsKMc') },
  { name: 'September 2026 spam update', start: '2026-09-24', end: '2026-10-08', url: at('XhUDXP7A67iHCD2kmbVu') },
  { name: 'August 2026 spam update', start: '2026-08-18', end: '2026-08-21', url: at('LEubPCm2octf2uMqCFKE') },
  { name: 'June 2026 spam update', start: '2026-06-24', end: '2026-06-26', url: at('YUX1peHev5a4fkxLDiUQ') },
  { name: 'May 2026 core update', start: '2026-05-21', end: '2026-06-02', url: at('wdAXJk6LRRihEjpzEeWE') },
  { name: 'March 2026 core update', start: '2026-03-27', end: '2026-04-08', url: at('7eTbAa2jWdToLkraZj5y') },
  { name: 'March 2026 spam update', start: '2026-03-24', end: '2026-03-25', url: at('VbnSXAH4SmEcxPtx4YSD') },
  { name: 'February 2026 Discover update', start: '2026-02-05', end: '2026-02-27', url: at('mYbNTqV1ytDc2fA8hUz4') },
  { name: 'December 2025 core update', start: '2025-12-11', end: '2025-12-29', url: at('DsirqJ1gpPRgVQeccPRv') },
  { name: 'August 2025 spam update', start: '2025-08-26', end: '2025-09-22', url: at('a7Aainy6E9rZsmfq82xt') },
  { name: 'June 2025 core update', start: '2025-06-30', end: '2025-07-17', url: at('riq1AuqETW46NfBCe5NT') },
  { name: 'March 2025 core update', start: '2025-03-13', end: '2025-03-27', url: at('zpmwuSwifjDjfrVdaZUx') },
];

const MONTHS = ['january', 'february', 'march', 'april', 'may', 'june', 'july', 'august', 'september', 'october', 'november', 'december'];

const dayOf = (s: unknown): string | null => {
  const t = typeof s === 'string' ? Date.parse(s) : NaN;
  return Number.isFinite(t) ? new Date(t).toISOString().slice(0, 10) : null;
};

/** "Released the December 2026 core update on December 2, 2026" → 2026-12-02. */
function releasedOn(text: string): string | null {
  const m = /\bon (january|february|march|april|may|june|july|august|september|october|november|december) (\d{1,2}), (\d{4})/i.exec(text);
  if (!m) return null;
  const month = MONTHS.indexOf(m[1]!.toLowerCase()) + 1;
  return `${m[3]}-${String(month).padStart(2, '0')}-${m[2]!.padStart(2, '0')}`;
}

interface Incident {
  begin?: string;
  end?: string;
  external_desc?: string;
  uri?: string;
  service_key?: string;
  affected_products?: Array<{ id?: string }>;
  updates?: Array<{ when?: string; text?: string }>;
}

/** The ranking updates in the dashboard's incidents.json, newest first. Anything else in it (serving, crawling) is left out. */
export function parseIncidents(json: unknown): GoogleUpdate[] {
  if (!Array.isArray(json)) throw new Error('incidents.json is not a list');
  const out: GoogleUpdate[] = [];
  for (const raw of json as Incident[]) {
    if (!raw || typeof raw !== 'object') continue;
    const products = Array.isArray(raw.affected_products) ? raw.affected_products.map((p) => p?.id) : [];
    if (!products.includes(RANKING) && raw.service_key !== RANKING) continue;
    const name = String(raw.external_desc ?? '').trim().slice(0, 120);
    if (!name) continue;
    const updates = (Array.isArray(raw.updates) ? raw.updates : []).filter((u) => typeof u?.text === 'string').sort((a, b) => String(a.when).localeCompare(String(b.when)));
    const released = updates.find((u) => /^\s*released\b/i.test(u.text!));
    let start: string | null;
    if (released) start = releasedOn(released.text!) ?? dayOf(released.when);
    else if (updates.some((u) => /preannounc|scheduled to be released/i.test(u.text!))) continue;
    else start = dayOf(raw.begin);
    if (!start) continue;
    const id = /^incidents\/[A-Za-z0-9]+$/.test(String(raw.uri ?? '')) ? String(raw.uri) : '';
    out.push({ name, start, end: dayOf(raw.end), url: id ? `${SITE}${id}` : `${SITE}products/${RANKING}/history` });
  }
  return out.sort((a, b) => b.start.localeCompare(a.start));
}

/** An update Google has announced and not started yet. */
export interface ComingUpdate {
  name: string;
  /** YYYY-MM-DD (UTC), the day Google said so */
  said: string;
  /** what it is about, in Google's own words, when they said */
  about: string | null;
  url: string;
}

/** What Google has announced and not released: "January 2027 core update", said on 16 December. Soonest said first. */
export function parseComing(json: unknown): ComingUpdate[] {
  if (!Array.isArray(json)) return [];
  const out: ComingUpdate[] = [];
  for (const raw of json as Incident[]) {
    if (!raw || typeof raw !== 'object' || raw.end) continue;
    const products = Array.isArray(raw.affected_products) ? raw.affected_products.map((p) => p?.id) : [];
    if (!products.includes(RANKING) && raw.service_key !== RANKING) continue;
    const name = String(raw.external_desc ?? '').trim().slice(0, 120);
    const updates = (Array.isArray(raw.updates) ? raw.updates : []).filter((u) => typeof u?.text === 'string');
    const said = updates.find((u) => /preannounc|scheduled to be released/i.test(u.text!));
    if (!name || !said || updates.some((u) => /^\s*released\b/i.test(u.text!))) continue;
    const day = dayOf(said.when) ?? dayOf(raw.begin);
    const id = /^incidents\/[A-Za-z0-9]+$/.test(String(raw.uri ?? '')) ? String(raw.uri) : '';
    // "Preannounced the January 2027 core update, which focuses on improving how … complex questions. This core update …"
    const about = /which focuses on ([^.<]{10,260})[.<]/i.exec(said.text!)?.[1]?.replace(/\s+/g, ' ').trim() ?? null;
    if (day) out.push({ name, said: day, about, url: id ? `${SITE}${id}` : `${SITE}products/${RANKING}/history` });
  }
  return out.sort((a, b) => a.said.localeCompare(b.said));
}

/** The feed's list over the bundled one: the feed only goes back about a year, so older bundled dates stay. */
export function mergeUpdates(fresh: GoogleUpdate[], bundled: GoogleUpdate[] = BUNDLED): GoogleUpdate[] {
  const byUrl = new Map<string, GoogleUpdate>();
  for (const u of bundled) byUrl.set(u.url, u);
  for (const u of fresh) byUrl.set(u.url, u);
  return [...byUrl.values()].sort((a, b) => b.start.localeCompare(a.start));
}

/** The updates rolling out on any day from `from` to `to` (YYYY-MM-DD, both counted). One still rolling runs to today. */
export function updatesBetween(list: GoogleUpdate[], from: string, to: string): GoogleUpdate[] {
  return list.filter((u) => u.start <= to && (u.end ?? '9999-12-31') >= from);
}
