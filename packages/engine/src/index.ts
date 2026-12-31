import { agedInput, agedPages } from './aged';
import { brandReport, detectBrand, exactName } from './brand';
import { chosenChecks } from './checks/chosen';
import { plural, type Ctx } from './checks/ctx';
import { foundChecks } from './checks/found';
import { namedChecks } from './checks/named';
import { readChecks } from './checks/read';
import { onlyWhatWeSaw } from './checks/unseen';
import { trustedChecks } from './checks/trusted';
import { wantedChecks } from './checks/wanted';
import { crawl as crawlSite, type Crawl } from './crawl';
import { ownSite } from './hosts';
import { breath, defaultFetcher, type Fetcher } from './http';
import { humanReview } from './human';
import { alsoIs, categoryGuesses, confirmCategory } from './category';
import { keywordReport } from './keywords';
import { madeCheckGently, madeInput } from './made';
import { doorsNote, homeNote, kindNote, nameNote, pagesNote, rivalsNote, searchesNote, wordsNote } from './notes';
import { placesFor } from './places';
import { compareRendered, probeBots, probeSpeed, probeTwin, type PsiResult, type RenderedCheck } from './probes';
import { rivalsReport } from './rivals';
import { buildPlan, overallScore, rankFixes, scoreSections } from './score';
import { makeSearcher, type SearchKeys } from './search';
import { detectStack } from './stack';
import { makeSuggester } from './suggest';
import { compactName } from './text';
import { SCHEMA, type AgentTask, type Check, type Kind, type Note, type ProgressEvent, type Report, type SiteContext, type SpellingResult, type Stack } from './types';

export * from './types';
export * from './gate';
export * from './jobs';
export * from './sitefiles';
export * from './compare';
export * from './theme';
export * from './guard';
export { CLAIMS, CHECK_SOURCES, WAITING, claimOf, counts, pageWords, quoteOnPage, sourcesOf, type Claim, type Grade } from './rulebook';
export { EXPERTS, MIN_SOURCES, PASS_TRUE, checkAdvice, examOf, expertOf, expertsNow, mythsOf, sourcesFor, sourcesOfExpert, takeExam, type AdviceProblem, type ExamItem, type ExamResult, type Expert, type ExpertId, type ExpertStatus } from './experts';
export { NEVER, SHIELD_PLACES, placeRules, shieldCheck, type Never, type Refusal } from './shield';
export { PACE_WHY, paceOf, type PaceInput, type PaceReport } from './pace';
export { agedInput, agedPages, type AgedInput, type AgedPage, type AgedReport } from './aged';
export { madeCheck, madeCheckGently, madeInput, madeWords, type MadeGroup, type MadeInput, type MadePage, type MadeReport } from './made';
export { MIND, type MindChange } from './mind';
export { judge, readAt, reread, type OpenedPage, type OpenPage, type Reread } from './reread';
export { gatherWeek, type Gathered } from './gather';
export { NEWS_FEEDS, parseNews, topicOf, type News, type NewsFeed, type NewsTopic } from './news';
export { brainWeek, cite, dayName, googleLine, weekOf, weekPage, type BrainWeek, type GoogleState, type Look, type LookId, type Reading } from './week';
export { BUNDLED, UPDATES_FEED, mergeUpdates, parseComing, parseIncidents, updatesBetween, type ComingUpdate, type GoogleUpdate } from './updates';
export { blocksOf, checkDraft, sentencesOf, type DraftInput, type DraftReport, type Finding as DraftFinding, type TestId as DraftTestId, type TestResult as DraftTestResult } from './draft';
export { defaultFetcher, BOT_UA, BROWSER_UA, pool, type Fetcher, type FetchOpts, type FetchResult } from './http';
export { spellingVariants, spellRisk } from './typos';
export { makeSuggester, type Suggester } from './suggest';
export { brandReport, type BrandOptions } from './brand';
export { compactName, mentionsName } from './text';
export { couldBeRival } from './rivals';
export { rankOf } from './search';
export { makeSearcher, type SearchKeys, type SearchResult, type Searcher } from './search';
export { parsePage } from './html';
export { calm } from './calm';
export { asMeant, NOT_SAID } from './headline';
export { hasInside, onePass, wordsOn, type Piece } from './onepass';
export { asMarkdown } from './markdown';
export { passagesOf, unmarked, type Passage, type PassageKind } from './passages';
export * from './blind';
export { blindCard, gapCard, holeCard, mapCard, shortAddress } from './blindcard';
export * from './blindmap';
export * from './unanswered';
export { askTyped, checkTyped, customerIn, FEW, gapsOf, LATEST_MAP, openMap, readMap, saidCount, websitesWith, type Gap, type Gaps, type Often, type Typed, type WebMap } from './gapmap';
export { customerKey, pageKey, rootsOf } from './gapwords';
export * from './performance';
export * from './performance-log';
export * from './linkers';
export { LOVABLE_UPGRADE, copyKeeper, fillFromCopy, lovableKind, neverDrawn, withCopies, type CopySeen } from './plaincopy';
export { parseRobots, allowed, ruleMatches, byCloudflare, geminiDoor, trainingWish, TRAINING_LINE, type Robots } from './robots';
export { BOTS, probeBots, type BotInfo, type BotProbe } from './probes';
export { checkCheckout, type CheckoutRoad, type RoadReason, type RoadResult, type RoadSignals, type RoadState, type RoadStep } from './checkout';
export { placesFor, type Places } from './places';
export { openForms, type OpenForm, type TypedKind } from './forms';
export { categoryGuesses, confirmCategory } from './category';
export { iconOf, leftoverWords, leftoversIn, printOf, type Leftover, type LeftoverKind } from './leftovers';
export { crawl, readSitemaps, type Crawl, type SitemapInfo } from './crawl';
export * from './traffic';
export * from './pages';
export * from './rivalpages';
export * from './sources';
export { hidesFromGoogle, pageHides } from './listing';
export { FREE_HOSTS, freeHostOf, ownAddress, ownSite, type OwnSite } from './hosts';
export * from './keywordlab';
export * from './run';
export * from './rankings';
export * from './rankwords';
export * from './pageone';
export { STUDY as PAGE_ONE_STUDY, TOOL_PAGES } from './pageone-counts';
export * from './tools';
export { FILE_ADDRESS, meantToBeFound, secondWayIn, standsByItself } from './sure';
export { pathFor, toolJob } from './tooljob';
export { checkTool, namesTool, WORDS_BEFORE, type ToolFacts, type ToolReport, type ToolTest, type ToolTestId, type ToolVerdict } from './toolpage';

export const VERSION = '0.2.0';

export interface RunOptions {
  url: string;
  context?: SiteContext;
  fetcher?: Fetcher;
  maxPages?: number;
  /** a local build: skip checks that only make sense on the live site */
  local?: boolean;
  /** skip every call to outside services (search boxes, Wikidata, DNS) */
  noSearch?: boolean;
  search?: SearchKeys;
  pagespeedKey?: string;
  /** opens a page in a real browser and returns the final HTML, when one is available */
  render?: (url: string) => Promise<string | null>;
  /** does this domain resolve? Injected, so this package needs no system calls. */
  resolve?: (domain: string) => Promise<boolean | null>;
  /** we already know the stack (from package.json, say) */
  stack?: Stack | null;
  /** how long to rest between two questions to the same search engine; the usual rest when left out */
  pauseMs?: number;
  onProgress?: (e: ProgressEvent) => void;
}

/**
 * What the owner told us, taken from an earlier report: the start of the next test. What that test worked out by itself is
 * left behind, or one wrong guess about what a site is would be repeated in every test after it, whatever the site says by then.
 */
export function toldContext(r: Pick<Report, 'context' | 'told'>): SiteContext {
  if (r.told) return r.told;
  // Reports from before `told` mixed the two. Someone who told us anything told us more than a name and a category.
  const { brand, category, ...rest } = r.context;
  const told = Boolean(rest.oneLine || rest.audience || rest.unique?.length || rest.rivals?.length || rest.keywords?.length);
  return told ? { ...rest, ...(brand ? { brand } : {}), ...(category ? { category } : {}) } : rest;
}

function agentTasksFor(report: { brand: Report['brand']; category: string; rivals: Report['rivals']; hasSearch: boolean; host: string }): AgentTask[] {
  if (report.hasSearch) return [];
  const tasks: AgentTask[] = [];
  const feed = (q: string) => `Note where ${report.host} appears, and the top 5 results. Then run: npx ranktape feed "${q}" --results '[{"url":"…","title":"…"}]'`;
  tasks.push({ id: 'rank-exact', kind: 'search', query: report.brand.name.toLowerCase(), then: feed(report.brand.name.toLowerCase()) });
  for (const v of report.brand.variants.slice(0, 5)) tasks.push({ id: `rank-${compactName(v.typed)}`, kind: 'search', query: v.typed, then: feed(v.typed) });
  if (report.category) {
    tasks.push({ id: 'rivals-best', kind: 'rivals', query: `best ${report.category}`, then: `Find the real products in the results (not list articles). ${feed(`best ${report.category}`)}` });
    tasks.push({ id: 'rivals-alt', kind: 'rivals', query: `${report.category} alternatives`, then: feed(`${report.category} alternatives`) });
  }
  return tasks;
}

/** The whole test. Gathers first, judges after, so a check can never quietly change the facts. */
export async function runTest(opts: RunOptions): Promise<Report> {
  const started = new Date();
  const fetcher = opts.fetcher ?? defaultFetcher;
  const context = opts.context ?? {};
  const progress = opts.onProgress;
  const limits: string[] = [];
  const notes: Note[] = [];
  /** Say a finding now, and keep it for the report. */
  const say = (step: string, ...found: Array<Note | null>) => {
    for (const note of found) {
      if (!note) continue;
      notes.push(note);
      progress?.({ step, note });
    }
  };

  const external = !opts.noSearch;
  const suggest = external ? makeSuggester(fetcher, { lang: context.language?.slice(0, 2), ...(opts.pauseMs !== undefined ? { delayMs: opts.pauseMs } : {}) }) : null;
  const { search, source: searchSource } = external ? makeSearcher(fetcher, opts.search ?? {}) : { search: null, source: '' };

  // A big site takes a while to walk. What only needs the home page is asked for as soon as we have it, so the first
  // findings are out in a second or two whatever the size of the site.
  let homeSaid = false;
  // Asked now and used after the crawl, so a failure is kept with it and thrown there, not lost in between.
  let naming: Promise<{ exact: SpellingResult | null } | { failed: unknown }> | null = null;
  const askName = async (c: Crawl) => {
    try {
      const name = detectBrand(context, c.home, c.host);
      const exact = await exactName({ name, host: c.host, suggest, search });
      say('Checking your name in search boxes', nameNote(name, exact));
      return { exact };
    } catch (failed) {
      return { failed };
    }
  };
  const sayHome = (c: Crawl) => {
    if (homeSaid) return;
    homeSaid = true;
    say('Opening your home page', homeNote(c), wordsNote(c));
    naming = askName(c);
  };
  const asCrawlers: { probed: Awaited<ReturnType<typeof probeBots>> | null } = { probed: null };
  const askAsCrawlers = async (c: Crawl) => {
    progress?.({ step: 'Asking as each AI crawler' });
    asCrawlers.probed = await probeBots(c.origin, c.robots, fetcher, { realRequests: true });
    say('Asking as each AI crawler', doorsNote(asCrawlers.probed.bots));
  };
  // What everyone else knows about the site only needs its pages, so it is asked while the site's links are still being
  // checked: two different places, and neither waits for the other. A failure is thrown after the crawl, like the name's.
  let world: Promise<Awaited<ReturnType<typeof askTheWorld>> | { failed: unknown }> | null = null;
  const startWorld = (c: Crawl) => {
    world ??= askTheWorld(c).catch((failed: unknown) => ({ failed }));
  };
  const crawl: Crawl = await crawlSite({ url: opts.url, fetcher, maxPages: opts.maxPages, local: opts.local, ownWords: true, onProgress: progress, onHome: sayHome, beforePages: askAsCrawlers, onPages: startWorld });
  sayHome(crawl); // one that never opened is a finding too
  startWorld(crawl);
  say('Reading your pages', pagesNote(crawl));
  const { home, pages } = crawl;
  const stack = detectStack(home, crawl.homeHeaders, crawl.homeHtml, opts.stack);
  const places = placesFor(stack);
  const name = detectBrand(context, home, crawl.host);

  if (!external) limits.push('Search boxes and outside lookups were skipped (--no-search).');
  if (!search) limits.push('Google rankings not checked: Google doesn\'t let scripts read its results. Add SERPER_API_KEY or BRAVE_API_KEY, or let your AI agent do it (see "Tasks for your AI agent").');
  if (!opts.pagespeedKey) limits.push('Phone speed not checked: Google\'s speed test needs a free key (PAGESPEED_API_KEY).');
  if (!opts.render) limits.push('No browser found, so we could not compare your page with what a browser really shows. Install Chrome for a sharper "Read" score.');
  if (crawl.challenged) limits.push('A firewall answered instead of your site, so most of this test could not run.');
  if (crawl.usedBrowserUa) limits.push('Your firewall refused our test until we asked as a normal browser. Search engines and AI crawlers may be refused too: see the Read section.');
  limits.push('Search volumes not included: real volumes need a paid data source, and we don\'t estimate them. Phrases are real, from search boxes, ranked against each other.');

  /** What the site itself does when it is asked: as an AI tool, in a browser. */
  const askTheSite = async () => {
    if (!home) return { twin: null, rendered: null, psi: null };
    progress?.({ step: 'Checking what AI tools get' });
    const twin = await probeTwin(crawl.origin, crawl.homeHeaders, crawl.homeHtml, fetcher);
    let rendered: RenderedCheck | null = null;
    let psi: PsiResult | null = null;
    if (opts.render) {
      progress?.({ step: 'Comparing with a real browser' });
      const html = await opts.render(home.finalUrl);
      if (html) rendered = compareRendered(home.text, home.headings.map((h) => h.text), html);
    }
    if (opts.pagespeedKey) {
      progress?.({ step: 'Running Google\'s speed test' });
      psi = await probeSpeed(home.finalUrl, opts.pagespeedKey, fetcher);
    }
    return { twin, rendered, psi };
  };

  /** What everyone else knows: search boxes about the name, then the searches that fit, then the rivals. */
  async function askTheWorld({ home, pages, host, sitemap }: Crawl) {
    const named = await naming!;
    if ('failed' in named) throw named.failed;
    const { exact } = named;
    const name = detectBrand(context, home, host);
    const guesses = home ? categoryGuesses(home, pages, compactName(name)) : [];
    const suggestWorked = Boolean(exact && Object.keys(exact.suggested).length);

    progress?.({ step: 'Finding what people really search' });
    const category = context.category?.trim().toLowerCase() || (await confirmCategory(guesses, suggestWorked ? suggest : null));
    const also = guesses.map((g) => g.text).filter((t) => t !== category);
    const kind: Kind = { text: category, from: context.category?.trim() ? 'you' : 'site', also };
    say('Finding what people really search', kindNote(kind, home));
    const keywords = await keywordReport({ context, home, pages, brand: name, category, also: alsoIs(guesses, category), addresses: sitemap.urls, suggest: suggestWorked ? suggest : null });
    say('Finding what people really search', searchesNote(keywords));

    progress?.({ step: 'Looking at your competitors' });
    const [rivals, brand] = await Promise.all([
      rivalsReport({ context, brand: name, host, category, pages, suggest: suggestWorked ? suggest : null, search, fetcher, keywords: keywords.keywords }).then((r) => {
        say('Looking at your competitors', rivalsNote(r));
        return r;
      }),
      brandReport({
        name,
        host,
        pages,
        suggest,
        search,
        searchSource,
        exact,
        fetcher: external ? fetcher : (async () => ({ status: 0, url: '', headers: new Headers(), text: '', ms: 0, redirected: false })) as Fetcher,
        resolve: external ? (opts.resolve ?? null) : null,
      }),
    ]);
    return { suggestWorked, kind, keywords, rivals, brand };
  }

  const { bots, browserStatus } = asCrawlers.probed ?? { bots: null, browserStatus: 0 };
  const [{ twin, rendered, psi }, known] = await Promise.all([askTheSite(), world!]);
  if ('failed' in known) throw known.failed;
  const { suggestWorked, kind, keywords, rivals, brand } = known;
  if (external && !suggestWorked) limits.push('Search boxes did not answer in this run, so misspellings and keywords could not be tested.');

  const category = kind.text;
  await breath();
  const human = humanReview({ unlinked: crawl.unlinked, home, pages, context, brand, category, rivals });
  // The draft position can use who the page itself says it's for.
  if (!context.audience && human.whoItsFor.word) rivals.positioning = rivals.positioning.replace('[who it is for]', human.whoItsFor.word);

  const own = home ? await ownSite(home.finalUrl, home.canonical, fetcher) : null;
  if (own?.state === 'open' || own?.state === 'unsure') limits.unshift(`This is a free address that names ${own.host} as the real one. If that is yours, test it instead: it is the one people find.`);

  await breath();
  const made = await madeCheckGently(madeInput(pages));
  const aged = agedPages(agedInput(pages), started.getTime());

  const ctx: Ctx = { crawl, context, stack, places, brand, category, keywords, rivals, human, bots, browserStatus, twin, rendered, psi, own, made, aged, local: Boolean(opts.local), searched: Boolean(search), suggestWorked, hasPsiKey: Boolean(opts.pagespeedKey) };
  const all: Check[] = [];
  for (const some of [foundChecks, readChecks, namedChecks, wantedChecks, chosenChecks, trustedChecks]) {
    all.push(...some(ctx));
    await breath();
  }
  const { checks, left } = onlyWhatWeSaw(all, crawl);
  if (left) limits.push(`Your home page arrived empty: its words come later, with JavaScript. We never saw them, so ${plural(left, 'check')} about them ${left === 1 ? 'was' : 'were'} left out.`);
  const sections = scoreSections(checks);
  const fixes = rankFixes(checks);
  const finished = new Date();
  return {
    schema: SCHEMA,
    tool: { name: 'ranktape', version: VERSION },
    id: crypto.randomUUID(),
    url: home?.finalUrl ?? opts.url,
    host: crawl.host,
    startedAt: started.toISOString(),
    finishedAt: finished.toISOString(),
    ms: finished.getTime() - started.getTime(),
    local: Boolean(opts.local),
    context: { ...context, brand: name, category },
    told: context,
    kind,
    stack,
    score: overallScore(sections),
    ...(left ? { unread: true as const } : {}),
    sections,
    checks,
    fixes,
    brand,
    keywords,
    rivals,
    human,
    pages: pages.map((p) => ({ url: p.url, status: p.status, title: p.title, description: p.description, words: p.words, h1: p.h1, depth: p.depth, ms: p.ms, ...(p === home && p.anchors ? { anchors: p.anchors } : {}) })),
    sitemap: { found: crawl.sitemap.found, urls: crawl.sitemap.urls.length, sampled: crawl.sitemapSample.length, healthy: crawl.sitemapSample.filter((s) => s.status === 200 && !s.redirected && !s.noindex).length, sources: crawl.sitemap.sources },
    made: { ...made, groups: made.groups.slice(0, 8).map((g) => ({ ...g, pages: g.pages.slice(0, 40) })) },
    aged: { ...aged, pages: aged.pages.slice(0, 60) },
    limits,
    agentTasks: agentTasksFor({ brand, category, rivals, hasSearch: Boolean(search), host: crawl.host.replace(/^www\./, '') }),
    plan: buildPlan(fixes),
    notes,
  };
}
export { orElse, sayFailuresTo, tell, type FailureSink } from './fellback';
