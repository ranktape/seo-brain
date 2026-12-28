import { NEWS_FEEDS, parseNews, type News } from './news';
import { reread, type OpenPage, type Reread } from './reread';
import { BUNDLED, mergeUpdates, parseComing, parseIncidents, UPDATES_FEED, type ComingUpdate, type GoogleUpdate } from './updates';
import { brainWeek, type BrainWeek, type Reading } from './week';

/**
 * Reads what the week is made of: Google's status page, its list of documentation changes, its blog and Bing's, and, when
 * asked, the page behind every rule. Four pages, or four and every source. Nothing about you or your site is sent.
 */
export interface Gathered {
  week: BrainWeek;
  /** what couldn't be read this time, in words: never passed over in silence */
  missed: string[];
  /** every rule's answer, when the rules were read too */
  readings: Reread[];
}

export async function gatherWeek(open: OpenPage, opts: { now?: number; rules?: boolean; readings?: Reading[]; pauseMs?: number; onPage?: (url: string) => void } = {}): Promise<Gathered> {
  const now = opts.now ?? Date.now();
  const missed: string[] = [];
  const read = async (url: string, name: string): Promise<string | null> => {
    try {
      const page = await open(url);
      if (page.status === 200) return page.text;
      missed.push(`${name} answered ${page.status}`);
    } catch (e) {
      missed.push(`${name} didn't open (${(e as Error).message.slice(0, 80)})`);
    }
    return null;
  };
  const [status, feeds, readings] = await Promise.all([
    read(UPDATES_FEED, "Google's status page"),
    Promise.all(NEWS_FEEDS.map(async (f): Promise<News[]> => {
      const xml = await read(f.url, `${new URL(f.url).host}${new URL(f.url).pathname}`);
      return xml ? parseNews(xml, f) : [];
    })),
    opts.rules ? reread(open, { pauseMs: opts.pauseMs, onPage: opts.onPage }) : Promise.resolve([] as Reread[]),
  ]);
  let updates: GoogleUpdate[] = BUNDLED;
  let coming: ComingUpdate[] = [];
  if (status) {
    try {
      const json: unknown = JSON.parse(status);
      updates = mergeUpdates(parseIncidents(json));
      coming = parseComing(json);
    } catch (e) {
      missed.push(`Google's status page couldn't be understood (${(e as Error).message.slice(0, 80)})`);
    }
  }
  return { week: brainWeek({ now, updates, coming, news: feeds.flat(), readings: opts.rules ? readings : (opts.readings ?? []) }), missed, readings };
}
