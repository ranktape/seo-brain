import type { Fetcher } from './http';
import { tell } from './fellback';

/**
 * Real search results. There is no honest free way to get these from a script: Google and the others
 * block it, and scraping them breaks their rules. So there are three honest sources:
 *   1. a search API you have a key for (SERPER_API_KEY gives Google results, BRAVE_API_KEY gives Brave's)
 *   2. your AI agent, which has its own web search (the report lists exactly what to search)
 *   3. Google Search Console, through RankTape, for searches you already appear in
 * Without any of them, rankings stay "not checked" and never count against you.
 */
export interface SearchResult {
  url: string;
  title: string;
}

export type Searcher = (query: string) => Promise<SearchResult[] | null>;

export interface SearchKeys {
  serper?: string;
  brave?: string;
  /** results your agent found, keyed by query (ranktape feed) */
  fed?: Record<string, SearchResult[]>;
}

export function makeSearcher(fetcher: Fetcher, keys: SearchKeys): { search: Searcher | null; source: string } {
  const fed = keys.fed ?? {};
  const hasFed = Object.keys(fed).length > 0;
  const wrap = (live: Searcher | null): Searcher | null => {
    if (!live && !hasFed) return null;
    return async (q) => fed[q.toLowerCase()] ?? (live ? live(q) : null);
  };
  if (keys.serper) {
    const key = keys.serper;
    return {
      source: 'Google, through your Serper key',
      search: wrap(async (q) => {
        const res = await serperFetch(fetcher, key, q);
        return res;
      }),
    };
  }
  if (keys.brave) {
    const key = keys.brave;
    return {
      source: 'Brave Search, through your key',
      search: wrap(async (q) => {
        const res = await fetcher(`https://api.search.brave.com/res/v1/web/search?count=10&q=${encodeURIComponent(q)}`, { headers: { Accept: 'application/json', 'X-Subscription-Token': key }, timeoutMs: 12_000 });
        if (res.status !== 200) return null;
        try {
          const json = JSON.parse(res.text) as { web?: { results?: Array<{ url: string; title: string }> } };
          return (json.web?.results ?? []).map((r) => ({ url: r.url, title: r.title }));
        } catch {
          return null;
        }
      }),
    };
  }
  return { source: hasFed ? 'your AI agent\'s own web search' : '', search: wrap(null) };
}

/** Serper needs a POST, which the plain fetcher doesn't do. */
async function serperFetch(_f: Fetcher, key: string, q: string): Promise<SearchResult[] | null> {
  try {
    const res = await fetch('https://google.serper.dev/search', { method: 'POST', headers: { 'X-API-KEY': key, 'Content-Type': 'application/json' }, body: JSON.stringify({ q, num: 10 }) });
    if (!res.ok) throw new Error(`Serper answered ${res.status}`);
    const json = (await res.json()) as { organic?: Array<{ link: string; title: string }> };
    return (json.organic ?? []).map((r) => ({ url: r.link, title: r.title }));
  } catch (e) {
    tell('[search] asking Serper', q, e);
    return null;
  }
}

/** Where a site appears in a result list. 1 = first. */
export function rankOf(results: SearchResult[], host: string): number | null {
  const want = host.replace(/^www\./, '');
  const i = results.findIndex((r) => {
    try {
      const h = new URL(r.url).hostname.replace(/^www\./, '');
      return h === want || h.endsWith('.' + want);
    } catch {
      return false;
    }
  });
  return i >= 0 ? i + 1 : null;
}
