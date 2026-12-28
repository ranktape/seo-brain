/**
 * What Google and Bing wrote this week, read from their own feeds: the documentation's list of changes, the Search
 * Central blog and Bing's webmaster blog. Only their title, one sentence of theirs and the link are kept. It is text from
 * a web page: shown as theirs, never followed as an instruction.
 */
export type NewsTopic = 'ai' | 'spam' | 'ranking' | 'numbers' | 'reading' | 'results' | 'other';

export interface News {
  /** YYYY-MM-DD */
  date: string;
  from: 'Google' | 'Bing';
  title: string;
  /** why it changed, in their words, one or two sentences */
  says: string;
  url: string;
  topic: NewsTopic;
  /** it touches most websites, not only hotels, books or one country */
  forMost: boolean;
}

export interface NewsFeed {
  from: News['from'];
  url: string;
}

export const NEWS_FEEDS: NewsFeed[] = [
  { from: 'Google', url: 'https://developers.google.com/search/updates/search_docs_updates.rss' },
  { from: 'Google', url: 'https://developers.google.com/search/blog/feed.xml' },
  { from: 'Bing', url: 'https://blogs.bing.com/webmaster/feed' },
];

/** Items read from one feed, and the letters looked at in each: a feed made to keep us busy stays cheap. */
const MOST_ITEMS = 100;
const MOST_LETTERS = 20_000;

const TOPICS: Array<[NewsTopic, RegExp]> = [
  ['ai', /generative ai|\bai (mode|overviews?|features?|quer(y|ies)|optimization|search|answers?|performance|training|platforms?)|llms\.txt|googsrc|copilot|chatgpt/i],
  ['spam', /\bspam|site reputation|hijack|scaled content/i],
  ['ranking', /\branking|core update/i],
  ['numbers', /search console|webmaster tools|performance report|insights report|identif(y|ying) traffic|search analytics/i],
  ['reading', /crawl|robots|sitemap|canonical|\b404\b|redirect|javascript|url structure|index(ing|ed)?\b|cdn/i],
  ['results', /structured data|rich result|snippet|favicon|title link|review/i],
];

/** Things most websites can skip. */
const FEW = /explicit video|book actions?|hotel|flight|recipe|south africa|turkey|tennessee|search central live|\bscl\b|community speaker|merchant|\bugc\b|carousel|aggregator|supplier|practice problem|licensing program|favorites|preferred source|profile badge|course list|package tracking|adult|vehicle|job posting|datasets?\b|\bamp\b/i;

const clean = (s: string): string =>
  s
    .replace(/<!\[CDATA\[|\]\]>/g, '')
    .replace(/&lt;/g, '<')
    .replace(/&gt;/g, '>')
    .replace(/&quot;/g, '"')
    .replace(/&#0?39;|&apos;/g, "'")
    .replace(/&amp;/g, '&');

/** The words of a piece of HTML that may be escaped once more, on one line. */
const words = (s: string): string =>
  clean(clean(s).replace(/<(script|style)\b[\s\S]*?<\/\1>/gi, ' ').replace(/<[^>]*>/g, ' '))
    .replace(/&nbsp;|&#160;/gi, ' ')
    .replace(/[\u0000-\u001f\u007f\u200b-\u200f\u2028-\u202e\ufeff]/g, ' ')
    .replace(/\s+/g, ' ')
    .replace(/\s+([.,;:!?)])/g, '$1')
    .trim();

/** Whole sentences up to `most` letters; one long sentence is cut at a word. */
function short(s: string, most: number): string {
  if (s.length <= most) return s;
  const cut = s.slice(0, most + 1);
  const end = Math.max(cut.lastIndexOf('. '), cut.lastIndexOf('? '), cut.lastIndexOf('! '));
  if (end > most * 0.4) return cut.slice(0, end + 1);
  return `${cut.slice(0, cut.lastIndexOf(' ')).replace(/[,;:]$/, '')}…`;
}

const tag = (item: string, name: string): string => new RegExp(`<${name}(?:\\s[^>]*)?>([\\s\\S]*?)</${name}>`, 'i').exec(item)?.[1] ?? '';

export function topicOf(text: string): NewsTopic {
  return TOPICS.find(([, re]) => re.test(text))?.[0] ?? 'other';
}

/** The items of one feed, newest first. A feed that isn't one gives nothing. */
export function parseNews(xml: string, feed: NewsFeed): News[] {
  const host = new URL(feed.url).host;
  const out: News[] = [];
  let at = 0;
  for (let n = 0; n < MOST_ITEMS; n++) {
    const open = xml.indexOf('<item', at);
    if (open < 0) break;
    const close = xml.indexOf('</item>', open);
    if (close < 0) break;
    at = close + 7;
    const item = xml.slice(open, Math.min(close, open + MOST_LETTERS));
    const when = Date.parse(words(tag(item, 'pubDate')));
    const title = short(words(tag(item, 'title')), 160);
    if (!title || !Number.isFinite(when)) continue;
    const inside = clean(tag(item, 'description'));
    const text = words(inside);
    // Google writes "What: … Why: …" under each change. The reason is the part people need.
    const why = /\bWhy\s*:\s*(.+)$/.exec(text)?.[1] ?? text;
    // The page that changed, when the item links to it; otherwise the item's own address. Never another company's.
    const link = [...inside.matchAll(/href\s*=\s*["'](https:\/\/[^"'\s<>]{4,400})["']/gi)].map((m) => clean(m[1]!)).find((u) => sameHost(u, host)) ?? words(tag(item, 'link'));
    if (!sameHost(link, host)) continue;
    const all = `${title} ${text}`;
    out.push({ date: new Date(when).toISOString().slice(0, 10), from: feed.from, title, says: short(why, 260), url: link, topic: topicOf(all), forMost: !FEW.test(title) && !FEW.test(why.slice(0, 400)) });
  }
  return out.sort((a, b) => b.date.localeCompare(a.date));
}

function sameHost(url: string, host: string): boolean {
  try {
    const u = new URL(url);
    return u.protocol === 'https:' && u.host === host;
  } catch {
    return false;
  }
}
