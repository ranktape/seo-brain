import { BROWSER_UA, sleep, type Fetcher } from './http';
import type { Engine } from './types';

/**
 * What search boxes suggest as someone types. These are the same public endpoints browsers call, used
 * gently from your own machine. They tell us what people type. They don't tell us who ranks where.
 */
const URLS: Record<Engine, (q: string, lang: string, country: string) => string> = {
  google: (q, lang, country) => `https://suggestqueries.google.com/complete/search?client=firefox&hl=${lang}${country ? `&gl=${country.toLowerCase()}` : ''}&q=${encodeURIComponent(q)}`,
  bing: (q, lang, country) => `https://api.bing.com/osjson.aspx?market=${country ? `${lang}-${country.toUpperCase()}` : lang}&query=${encodeURIComponent(q)}`,
  duckduckgo: (q) => `https://duckduckgo.com/ac/?type=list&q=${encodeURIComponent(q)}`,
};

export type Suggester = (query: string, engine: Engine) => Promise<string[] | null>;

/**
 * `country` asks as someone in that country would (two letters, like "IN"): the same word is completed differently in
 * India and in the US, so a site is checked in the country most of its visitors come from.
 */
export function makeSuggester(fetcher: Fetcher, opts: { lang?: string; delayMs?: number; country?: string } = {}): Suggester {
  const lang = opts.lang ?? 'en';
  const country = /^[a-z]{2}$/i.test(opts.country ?? '') ? opts.country! : '';
  const delay = opts.delayMs ?? 130;
  const cache = new Map<string, string[] | null>();
  // A search box that says nothing twice running is left alone for a minute: asked one after another, each silence would
  // cost its whole time limit, and one box that is down would hold a reading up for most of a minute.
  const silent: Record<Engine, { times: number; until: number }> = { google: { times: 0, until: 0 }, bing: { times: 0, until: 0 }, duckduckgo: { times: 0, until: 0 } };
  const lines: Record<Engine, { queue: Promise<unknown> }> = { google: { queue: Promise.resolve() }, bing: { queue: Promise.resolve() }, duckduckgo: { queue: Promise.resolve() } };
  return (query, engine) => {
    const key = `${engine}:${query.toLowerCase()}`;
    if (cache.has(key)) return Promise.resolve(cache.get(key)!);
    // One at a time for each search engine, with a pause: this is a courtesy to services we don't pay for.
    const run = lines[engine].queue.then(async () => {
      if (cache.has(key)) return cache.get(key)!;
      if (Date.now() < silent[engine].until) return null;
      await sleep(delay);
      const res = await fetcher(URLS[engine](query, lang, country), { headers: { 'User-Agent': BROWSER_UA, Accept: 'application/json,text/plain,*/*' }, timeoutMs: 5000, maxBytes: 200_000 });
      const quiet = silent[engine];
      quiet.times = res.status === 0 ? quiet.times + 1 : 0;
      if (quiet.times >= 2) Object.assign(quiet, { times: 0, until: Date.now() + 60_000 });
      let out: string[] | null = null;
      if (res.status === 200) {
        try {
          const parsed = JSON.parse(res.text) as unknown[];
          const list = parsed[1];
          out = Array.isArray(list) ? list.filter((x): x is string => typeof x === 'string').map((s) => s.toLowerCase()) : [];
        } catch {
          out = null;
        }
      }
      cache.set(key, out);
      return out;
    });
    lines[engine].queue = run.catch(() => undefined);
    return run;
  };
}
