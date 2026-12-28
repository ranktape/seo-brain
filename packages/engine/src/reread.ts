import { isBotCheck } from './checkout';
import { CLAIMS, pageWords, quoteOnPage, type Claim } from './rulebook';
import type { Reading } from './week';

/**
 * Opens the page behind every rule again and looks for its exact words. Pages of one site are opened one after another
 * with a pause between them; different sites are read side by side. Only the answer is kept, never the page.
 */
export interface Reread extends Reading {
  /** why it couldn't be read, or where the page has moved to */
  note: string;
}

export interface OpenedPage {
  status: number;
  text: string;
  /** where we ended up, when the site sent us on */
  url?: string;
  headers?: Headers;
}
export type OpenPage = (url: string) => Promise<OpenedPage>;

/** The address a rule is read at: the site's own door for programs when it has one, else the page itself. */
export const readAt = (c: Claim): string => c.source.door?.url ?? c.source.url;

const plain = (u: string) => u.replace(/[#?].*$/, '').replace(/\/$/, '');
const site = (u: string) => new URL(u).host.replace(/^www\./, '');

/** A page with next to nothing on it but a question for robots. A long page with a form that has a captcha isn't one. */
const asksForAPerson = (html: string): boolean => {
  const words = pageWords(html);
  return words.length < 1_500 && /captcha|are you (a )?(robot|human)|you are (a )?human|unusual traffic|flagged as (potentially )?automated/i.test(words);
};

/** A door answers in JSON, which may write its tags as codes: \u003cstrong\u003e. */
const spelled = (json: string) => json.replace(/\\u([0-9a-f]{4})/gi, (_, n: string) => String.fromCharCode(parseInt(n, 16)));

/**
 * What an opened page says about one rule. Words that are there count wherever the page has moved to. Words that are
 * missing only count as gone when we really read the page: a robot check can answer "200 OK", and a site can send us
 * somewhere else altogether. (On 25 December 2026 eCFR did both, and a law that still stands was switched off.)
 */
export function judge(page: OpenedPage, c: Claim): Omit<Reread, 'id'> {
  // Only a whole page counts as read: a 202 is a site's bot check, and an error page never holds the words.
  if (page.status !== 200 && page.status !== 203) return { state: 'unreachable', note: `the page answered ${page.status}` };
  const asked = readAt(c);
  const at = page.url && plain(page.url) !== plain(asked) ? page.url : '';
  const also = c.source.door?.also;
  if (quoteOnPage(c.source.door ? spelled(page.text) : page.text, c.quote)) return !also || page.text.includes(also) ? { state: 'found', note: at ? `moved to ${at}` : '' } : { state: 'changed', note: 'the words are there, but no longer in force' };
  if (at && site(at) !== site(asked)) return { state: 'unreachable', note: `it sent us to ${site(at)} instead` };
  if (isBotCheck({ status: page.status, text: page.text, headers: page.headers ?? new Headers() }) || asksForAPerson(page.text)) return { state: 'unreachable', note: 'a robot check answered instead of the page' };
  return { state: 'changed', note: at ? `moved to ${at}` : 'the words are gone' };
}

export async function reread(open: OpenPage, opts: { claims?: Claim[]; pauseMs?: number; onPage?: (url: string) => void } = {}): Promise<Reread[]> {
  const { claims = CLAIMS, pauseMs = 1_000 } = opts;
  const byUrl = new Map<string, Claim[]>();
  for (const c of claims) byUrl.set(readAt(c), [...(byUrl.get(readAt(c)) ?? []), c]);
  const bySite = new Map<string, string[]>();
  for (const url of byUrl.keys()) bySite.set(new URL(url).host, [...(bySite.get(new URL(url).host) ?? []), url]);
  const out = new Map<string, Reread>();
  await Promise.all(
    [...bySite.values()].map(async (urls) => {
      for (const [i, url] of urls.entries()) {
        if (i) await new Promise((r) => setTimeout(r, pauseMs));
        opts.onPage?.(url);
        let page: OpenedPage | null = null;
        let why = '';
        try {
          page = await open(url);
        } catch (e) {
          why = (e as Error).message.slice(0, 160);
        }
        for (const c of byUrl.get(url)!) out.set(c.id, { id: c.id, ...(page ? judge(page, c) : { state: 'unreachable' as const, note: why }) });
      }
    }),
  );
  // In the rulebook's own order, whichever page answered first.
  return claims.map((c) => out.get(c.id)!);
}
