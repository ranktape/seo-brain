import { mentionsName } from './text';
import { pathOf, plural } from './checks/ctx';
import { neverSeen } from './checks/unseen';
import type { Crawl } from './crawl';
import { ownAddress } from './hosts';
import { aThing, writtenAs } from './human';
import { hidesFromGoogle } from './listing';
import { copyKeeper, countTo } from './plaincopy';
import type { BotProbe } from './probes';
import type { KeywordReport, Kind, Note, PageFacts, RivalsReport, SpellingResult } from './types';

/**
 * What the test says while it is still running: one plain sentence per finding, the moment it is known.
 *
 * Someone who has just typed their website shouldn't watch a spinner for half a minute. Each note is built only from
 * what was really seen, says the same thing the finished report says, and is left out when there is nothing to say.
 */

const seconds = (ms: number) => plural(Math.max(0.1, Math.round(ms / 100) / 10), 'second');
const quote = (s: string, max = 90) => (s.length > max ? `${s.slice(0, max - 1).trimEnd()}…` : s);

/** Did the page open, and what does a stranger read first? */
export function homeNote(c: Pick<Crawl, 'home' | 'homeStatus' | 'homeError' | 'challenged'>): Note {
  if (c.challenged) return { id: 'home', tone: 'gap', says: 'A security check answered instead of your site, so we could not read it.', seen: [`Status ${c.homeStatus}`] };
  if (!c.home || c.homeStatus < 200 || c.homeStatus >= 300)
    return { id: 'home', tone: 'gap', says: c.homeStatus ? `Your home page answers with an error (${c.homeStatus}).` : 'Your home page did not open for us.', ...(c.homeError ? { seen: [c.homeError] } : {}) };
  const { h1, title, robots, xRobots, ms } = c.home;
  const own = ownAddress(c.home.finalUrl, c.home.canonical);
  if (own) return { id: 'home', tone: 'gap', says: 'This is your free address. Google is told that the real one is:', seen: [own] };
  if (hidesFromGoogle(robots) || hidesFromGoogle(xRobots)) return { id: 'home', tone: 'gap', says: 'Your home page tells Google not to list it.', seen: ['noindex'] };
  const first = c.home.unseen ? '' : (h1.find((h) => h.trim()) ?? '');
  if (first) return { id: 'home', tone: 'good', says: `Your home page opened in ${seconds(ms)}. Your headline:`, seen: [quote(first)] };
  if (neverSeen(c)) return { id: 'home', tone: 'gap', says: `Your home page opened in ${seconds(ms)}, but it arrived empty.${title ? ' All we know is its title:' : ''}`, ...(title ? { seen: [quote(title)] } : {}) };
  return title ? { id: 'home', tone: 'gap', says: 'Your home page has no main heading. All we know is its title:', seen: [quote(title)] } : { id: 'home', tone: 'gap', says: 'Your home page has no heading and no title.' };
}

/** What is left of the page for a reader that doesn't run JavaScript, which is most AI readers. Same bar as the "no-js" check. */
export function wordsNote(c: Pick<Crawl, 'home' | 'challenged' | 'homeCopy' | 'homeHtml' | 'host'>): Note | null {
  if (!c.home || c.challenged) return null;
  if (c.homeCopy && c.homeCopy.words >= 60) return { id: 'words', tone: 'good', says: `Your home page arrives empty, but your host keeps a copy of ${c.homeCopy.words.toLocaleString('en-US')} words for AI readers.` };
  const n = Math.max(c.home.words, countTo(c.home.text, 10_000));
  if (c.home.unseen && copyKeeper(c.homeHtml, c.host) === 'Base44') return { id: 'words', tone: 'gap', says: 'Base44 says it hands AI crawlers a finished copy of your page. Only they get to see it.' };
  return n < 60
    ? { id: 'words', tone: 'gap', says: `Without JavaScript your home page has ${plural(n, 'word')}. That is all most AI readers get.` }
    : { id: 'words', tone: 'good', says: `AI readers get ${n.toLocaleString('en-US')} words from your home page.` };
}

/** Dead links first: they hurt a person today. Then the list of pages Google reads. */
export function pagesNote(c: Pick<Crawl, 'home' | 'challenged' | 'pages' | 'broken' | 'sitemap'>): Note | null {
  if (!c.home || c.challenged) return null;
  if (c.broken.length) {
    const paths = [...new Set(c.broken.map((b) => pathOf(b.url)))];
    return { id: 'pages', tone: 'gap', says: `${plural(paths.length, 'link')} on your site ${paths.length === 1 ? 'leads' : 'lead'} nowhere.`, seen: paths.slice(0, 3) };
  }
  const read = c.pages.length;
  const listed = c.sitemap.found ? c.sitemap.urls.length : 0;
  if (!listed) return { id: 'pages', tone: 'gap', says: `We read ${plural(read, 'page')}. ${c.sitemap.found ? 'Your sitemap is empty' : 'There is no sitemap'}, so Google has no list of them.` };
  return { id: 'pages', tone: 'good', says: `Your sitemap lists ${plural(listed, 'page')}. We read ${read} and found no dead links.` };
}

/** Which search engines and AI assistants can open the site: the ones that answer people, not the ones that only train. */
export function doorsNote(bots: BotProbe[] | null): Note | null {
  const asked = (bots ?? []).filter((b) => b.bot.purpose !== 'training');
  if (!asked.length) return null;
  const shut = asked.filter((b) => !b.allowed || b.refused);
  if (shut.length) return { id: 'doors', tone: 'gap', says: `${shut.length} of ${asked.length} search and AI readers are kept out.`, seen: shut.slice(0, 3).map((b) => b.bot.label) };
  const thin = asked.filter((b) => b.thin);
  if (thin.length) return { id: 'doors', tone: 'gap', says: `${thin.length} of ${asked.length} search and AI readers get a nearly empty page.`, seen: thin.slice(0, 3).map((b) => b.bot.label) };
  // "Can open your site" is only said of readers that really got a page.
  const inside = asked.filter((b) => b.status !== null && b.status >= 200 && b.status < 300);
  if (inside.length < asked.length) return inside.length ? { id: 'doors', tone: 'fact', says: `${inside.length} of ${asked.length} search and AI readers got in. The rest got no clear answer.` } : null;
  const names = ['Google', 'Microsoft', 'OpenAI', 'Anthropic', 'Perplexity'].filter((co) => asked.some((b) => b.bot.company === co));
  const said: Record<string, string> = { Microsoft: 'Bing', OpenAI: 'ChatGPT', Anthropic: 'Claude' };
  const list = names.map((n) => said[n] ?? n);
  return { id: 'doors', tone: 'good', says: list.length > 1 ? `${list.slice(0, -1).join(', ')} and ${list.at(-1)} can all open your site.` : `All ${asked.length} search and AI readers we tried can open your site.` };
}

/** What a search box does with the name. */
export function nameNote(name: string, exact: SpellingResult | null): Note | null {
  if (!exact || !Object.keys(exact.suggested).length) return null;
  const all = [...new Set(Object.values(exact.suggested).flat() as string[])];
  if (exact.reachesYou) return { id: 'name', tone: 'good', says: `Search boxes know the name “${name}”. They offer:`, seen: all.filter((s) => mentionsName(s, name)).slice(0, 3) };
  if (exact.leadsTo) return { id: 'name', tone: 'gap', says: `Type “${exact.typed}” and search boxes offer “${exact.leadsTo}” instead.` };
  return { id: 'name', tone: 'fact', says: `Search boxes don't know “${exact.typed}” yet. That is normal for a young name.` };
}

/** What the site comes across as. When we can't tell, that is about us, not proof of a bad headline: it is asked, never marked as wrong. */
export function kindNote(kind: Kind, home: PageFacts | null): Note | null {
  if (!home) return null;
  if (!kind.text) return { id: 'kind', tone: 'fact', says: 'We couldn\'t tell from your title and headline what you offer. What is it, in two or three words?' };
  // In the site's own capital letters ("AI notetaker"), unless they are only a title's: "Form Builder" is a form builder.
  const own = writtenAs(kind.text, [home.subhead, home.description, home.title, ...home.h1]);
  const said = own.split(' ').map((w) => (/^[A-Z][a-z]+$/.test(w) ? w.toLowerCase() : w)).join(' ');
  return { id: 'kind', tone: kind.from === 'you' ? 'fact' : 'good', says: `${kind.from === 'you' ? 'You told us you are' : 'You come across as'} ${aThing(/^[A-Z\W\d]+$/.test(said) ? kind.text : said)}.` };
}

/** Real searches that fit the site, and how many of them it has a page for. Counted as the "coverage" check counts them. */
export function searchesNote(k: Pick<KeywordReport, 'keywords'>): Note | null {
  const fits = k.keywords.filter((x) => x.intent !== 'brand' && x.fit >= 0.6);
  if (!fits.length) return null;
  const missing = fits.filter((x) => !x.page).sort((a, b) => b.demand - a.demand);
  const have = fits.length - missing.length;
  if (!missing.length) return { id: 'searches', tone: 'good', says: `You have a page for all ${fits.length} real searches we found that fit you.` };
  const all = `${plural(fits.length, 'real search', 'real searches')} ${fits.length === 1 ? 'fits' : 'fit'} you`;
  return {
    id: 'searches',
    tone: have / fits.length >= 0.6 ? 'good' : 'gap',
    says: have ? `${all}. You have a page for ${have}. Still missing:` : `${all}, and no page of yours answers ${fits.length === 1 ? 'it' : 'one'} yet:`,
    seen: missing.slice(0, 3).map((x) => x.text),
  };
}

/** Only rivals with a page to point at: the ones the site itself names, or the ones search results show. A guess from a search box stays out. */
export function rivalsNote(r: Pick<RivalsReport, 'rivals'>): Note | null {
  const list = (names: string[]) => (names.length > 3 ? `${names.slice(0, 2).join(', ')} and ${names.length - 2} more` : names.length > 1 ? `${names.slice(0, -1).join(', ')} and ${names.at(-1)}` : names[0]);
  const own = r.rivals.filter((x) => x.from === 'site').map((x) => x.name);
  if (own.length) return { id: 'rivals', tone: 'fact', says: `Your own pages compare you with ${list(own)}.` };
  const seen = r.rivals.filter((x) => x.from === 'search' && x.reached).map((x) => x.name);
  return seen.length ? { id: 'rivals', tone: 'fact', says: `Next to you in search results: ${list(seen)}.` } : null;
}
