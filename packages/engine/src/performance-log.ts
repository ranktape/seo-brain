import { DP_DAYS, dpOf, grown, inAll, nextMark, type People, type Performance, type Way, weekOf } from './performance';

/**
 * Domain Performance from a server's own log file, for somebody who counts nothing yet. Nothing leaves the computer.
 *
 * A log has no people in it, only requests. So a person is one address with one browser, robots are left out by the name they
 * give, and those that call themselves Chrome and never load a style, a script or a picture are left out too: a browser can't
 * help loading them. It is a little less exact than counting in the page: a phone that changes networks is two people here.
 */

export interface Line {
  ip: string;
  ua: string;
  at: number;
  method: string;
  path: string;
  status: number;
  from: string;
}

const MONTHS = 'JanFebMarAprMayJunJulAugSepOctNovDec';
/** nginx and Apache: 1.2.3.4 - - [27/Dec/2026:10:00:00 +0000] "GET / HTTP/1.1" 200 123 "https://…" "Mozilla/…" */
const COMBINED = /^(\S+) \S+ \S+ \[(\d{2})\/(\w{3})\/(\d{4}):(\d{2}):(\d{2}):(\d{2}) ([+-])(\d{2})(\d{2})\] "([A-Z]+) (\S+)[^"]*" (\d{3}) \S+ "([^"]*)" "([^"]*)"/;

type Json = Record<string, unknown>;
const pick = (o: Json, keys: string[]): unknown => keys.map((k) => o[k]).find((v) => v !== undefined && v !== null && v !== '');
const text = (v: unknown): string => (Array.isArray(v) ? String(v[0] ?? '') : v === undefined || v === null ? '' : String(v));

/** One line of a log, or null when it isn't one we can read. */
export function readLine(raw: string): Line | null {
  const line = raw.trim();
  if (line.startsWith('{')) {
    let o: Json;
    try {
      o = JSON.parse(line) as Json;
    } catch {
      return null;
    }
    // Caddy keeps the request inside; Vercel, Cloudflare and most others lay everything flat.
    const r = { ...o, ...((o.request ?? o.proxy ?? {}) as Json) };
    const heads = Object.fromEntries(Object.entries((r.headers ?? {}) as Json).map(([k, v]) => [k.toLowerCase(), text(v)]));
    const when = pick(r, ['ts', 'timestamp', 'time', 'EdgeStartTimestamp', '@timestamp', 'date']);
    // Seconds, milliseconds or nanoseconds since 1970, or a date in words.
    const num = Number(when);
    const at = Number.isFinite(num) ? (num > 1e17 ? num / 1e6 : num > 1e11 ? num : num * 1000) : Date.parse(text(when));
    const path = text(pick(r, ['uri', 'path', 'ClientRequestURI', 'url', 'request_uri', 'requestPath']));
    const ip = text(pick(r, ['client_ip', 'remote_ip', 'clientIp', 'ClientIP', 'ip', 'remote_addr']));
    if (!at || !path || !ip) return null;
    return {
      ip,
      ua: heads['user-agent'] ?? text(pick(r, ['userAgent', 'user_agent', 'ClientRequestUserAgent', 'http_user_agent', 'ua'])),
      at,
      method: text(pick(r, ['method', 'ClientRequestMethod', 'request_method'])) || 'GET',
      path: path.replace(/^https?:\/\/[^/]+/, '') || '/',
      status: Number(pick(r, ['status', 'statusCode', 'EdgeResponseStatus'])) || 200,
      from: heads.referer ?? text(pick(r, ['referer', 'referrer', 'ClientRequestReferer', 'http_referer'])),
    };
  }
  const m = COMBINED.exec(line);
  if (!m) return null;
  const month = MONTHS.indexOf(m[3]!) / 3;
  const zone = (m[8] === '-' ? -1 : 1) * (Number(m[9]) * 60 + Number(m[10])) * 60_000;
  return { ip: m[1]!, at: Date.UTC(Number(m[4]), month, Number(m[2]), Number(m[5]), Number(m[6]), Number(m[7])) - zone, method: m[11]!, path: m[12]!, status: Number(m[13]), from: m[14] === '-' ? '' : m[14]!, ua: m[15] === '-' ? '' : m[15]! };
}

/** Cubot makes phones, so its name is no robot. */
const ROBOT = /(?<!cu)bot|crawl|spider|slurp|scrap|fetch|monitor|uptime|preview|lighthouse|headless|phantom|curl|wget|python|java\/|go-http|okhttp|axios|node|libwww|facebookexternalhit|whatsapp|telegram|discord|slack|chatgpt-user|claude-user|perplexity-user|gptbot|feed|rss|validator|checker/i;
const ASSET = /\.(css|m?js|woff2?|ttf|png|jpe?g|gif|svg|webp|avif|ico|mp4|webm)$/i;
const NOT_A_PAGE = /\.[a-z0-9]{1,5}$/i;
const PAGE_FILE = /\.(html?|php|aspx?)$/i;
const SEARCH = /(^|\.)(google\.[a-z.]+|bing\.com|duckduckgo\.com|yahoo\.[a-z.]+|yandex\.[a-z.]+|baidu\.com|ecosia\.org|search\.brave\.com|qwant\.com|startpage\.com|naver\.com|kagi\.com|seznam\.cz)$/;
const AI = /(^|\.)(chatgpt\.com|chat\.openai\.com|perplexity\.ai|claude\.ai|gemini\.google\.com|copilot\.microsoft\.com|grok\.com|deepseek\.com|you\.com|meta\.ai|mistral\.ai)$/;
/** Search companies' other houses: a link in a mail or a document isn't a search. */
const NOT_SEARCH = /(^|\.)(mail|docs|drive|groups|classroom|sites|calendar|meet)\.(google|yahoo|yandex)\./;

/** How somebody came, or 'paid', or null when they only went from one of our own pages to another. */
export function wayOf(from: string, path: string, own: string): Way | 'paid' | null {
  const q = new URLSearchParams(path.split('?')[1] ?? '');
  if (['gclid', 'gbraid', 'wbraid', 'msclkid', 'ttclid'].some((k) => q.has(k)) || /^(cpc|ppc|paid|paidsocial|paid_social|paid-social|display|cpm|affiliate)/i.test(q.get('utm_medium') ?? '')) return 'paid';
  let host = '';
  if (from) host = URL.canParse(from) ? new URL(from).hostname.replace(/^www\./, '').toLowerCase() : '';
  if (host && own && (host === own || host.endsWith(`.${own}`))) return null;
  const source = (q.get('utm_source') ?? '').toLowerCase();
  if (AI.test(host) || AI.test(source)) return 'ai';
  if (host && SEARCH.test(host) && !NOT_SEARCH.test(host)) return 'search';
  return host || source ? 'links' : 'name';
}

/** Reads a log line by line, and then says what Domain Performance it makes. */
export class LogCount {
  /** person → day → when they first came that day, and how */
  private people = new Map<string, Map<number, { at: number; way: Way }>>();
  private browsers = new Set<string>();
  private assets = false;
  private first = Infinity;
  private last = 0;
  lines = 0;
  read = 0;
  constructor(private own = '') {}

  add(raw: string): void {
    if (!raw.trim()) return;
    this.lines++;
    const l = readLine(raw);
    if (!l) return;
    this.read++;
    this.first = Math.min(this.first, l.at);
    this.last = Math.max(this.last, l.at);
    if (l.method !== 'GET' || l.status >= 400 || (l.status >= 300 && l.status !== 304) || !l.ua.startsWith('Mozilla/') || ROBOT.test(l.ua)) return;
    const who = `${l.ip} ${l.ua}`;
    const path = l.path.split(/[?#]/)[0]!;
    if (ASSET.test(path)) {
      this.assets = true;
      this.browsers.add(who);
      return;
    }
    if ((NOT_A_PAGE.test(path) && !PAGE_FILE.test(path)) || /^\/(api|_next|_vercel|\.well-known|cdn-cgi|wp-json|wp-admin)(\/|$)/.test(path)) return;
    const way = wayOf(l.from, l.path, this.own);
    if (way === 'paid') return;
    const day = Math.floor(l.at / 86_400_000);
    const days = this.people.get(who) ?? new Map<number, { at: number; way: Way }>();
    const had = days.get(day);
    // From one of our own pages to the next says nothing about how they came: only when nothing else is known.
    if (!had || (way && l.at < had.at)) days.set(day, { at: l.at, way: way ?? 'name' });
    this.people.set(who, days);
  }

  private window(end: number, days: number): People {
    const out: People = { search: 0, ai: 0, links: 0, name: 0 };
    for (const [who, on] of this.people) {
      if (this.assets && !this.browsers.has(who)) continue;
      let first: { at: number; way: Way } | null = null;
      for (const v of on.values()) if (v.at <= end && v.at > end - days * 86_400_000 && (!first || v.at < first.at)) first = v;
      if (first) out[first.way]++;
    }
    return out;
  }

  result(): Performance {
    const DAY = 86_400_000;
    const old = this.read ? this.last - this.first : 0;
    const ways = this.window(this.last, DP_DAYS);
    const people = inAll(ways);
    // A log that starts at 10:00 and ends at 09:59 four weeks later is four weeks.
    const half = Math.min(DP_DAYS, Math.floor((old / DAY + 0.05) / 14) * 7);
    const [now, before] = half ? [this.window(this.last, half), this.window(this.last - half * DAY, half)] : [];
    const grew = now && before && inAll(before) > 0 ? { ...grown(before, now), days: half, from: dpOf(inAll(before)), before: inAll(before) } : null;
    const weekAgo = old / DAY + 0.05 >= 7 + DP_DAYS ? inAll(this.window(this.last - 7 * DAY, DP_DAYS)) : 0;
    return {
      dp: dpOf(people),
      people,
      ways,
      days: this.read ? Math.min(DP_DAYS, Math.max(1, Math.ceil(old / DAY - 0.05))) : 0,
      next: nextMark(people),
      grown: grew,
      week: weekAgo ? { days: 7, ...weekOf(weekAgo, people) } : grew && { days: grew.days, from: grew.from, points: grew.points, sure: grew.sure },
      line: [],
    };
  }
}
