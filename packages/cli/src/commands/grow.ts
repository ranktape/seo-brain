import { existsSync, readFileSync } from 'node:fs';
import type { Brief, Fall, LabIntent, LabKeyword, LabResult, LadderRow, Mover, PushItem, Recommend, Rung, SearchChance, Zone } from '@ranktape/engine';
import { call, needLink, trackUrl } from '../api';
import { fromEnv, type SiteLink } from '../project';
import { bold, CliError, dim, flag, green, has, list, note, pageWord, progress, red, say, yellow, type Args } from '../ui';

/**
 * `ranktape grow`: everything on the Traffic page, for the owner's AI. It reads the same data the page shows and writes
 * to the same place. Every answer can be narrowed down, so an AI carries only the rows it needs.
 */

export const GROW_HELP = `${bold('ranktape grow')}  Get found on Google and in AI answers. The same data as the Traffic page.

${bold('See')}
  ranktape grow plan                What's happening, and what to do next, biggest blocker first
  ranktape grow plan --prompt <id>  The ready instructions for one step
  ranktape grow pages               Every page: where it stands, the measured reason, and the next move. Most to win first
                                   --stage working|leaving|unclicked|close|rare|far|unshown|unlisted|hidden|unknown
                                   --limit 20  --all  (--rung have|listed|shown|clicked|visited|bought: how far each got)
  ranktape grow page /pricing       Everything measured about one page, and the command for the facts behind its fix
  ranktape grow searches            Searches you're shown for. --zone winning|almost|reach|far  --limit 30
  ranktape grow searches "long questions nobody clicks"
                                   Search Console without formulas: say what you look for, or paste somebody's regex.
                                   More like two you name: --like "<search>, <search>"  --days 28|90|480  --job
  ranktape grow rankings            Each search that was looked up: your place among the first ten, who is above you, and the
                                   sites you meet most. A place is the order in your AI's own search, not Google's number
                                   --limit 30
  ranktape grow outside             What only the owner can do, links earned, and sites that really send visitors

${bold('Research')}
  ranktape grow research            Open every page, read what ranks, look for the site elsewhere. Takes a minute or two
  ranktape grow keywords "<idea>"   Every way people type an idea, like a keyword tool, from real search boxes
                                   --filter questions|compare|buy|problem|learn|nopage  --include a,b  --exclude c
                                   --min-words 3  --limit 40  --saved (reuse the last lookup)
  ranktape grow brief "<search>"    What the top pages cover, and what your page is missing. --page /your-page
  ranktape grow cite <address>…     Before you cite: what kind of source each address is, and whether it is still there
                                   --page /your-page checks everything a page of yours points to  --for "<search>"
  ranktape grow track "<search>"    Follow a search's position over time. No words: list them. --remove
  ranktape grow gaps                What your competitors have a page for and you don't, from the lists of pages they publish.
                                   Works on the first day. It shows pages, never their visitors
                                   ranktape grow gaps acme.com bolt.com  names them (two to five)  --again reads now  --limit 12

${bold('Buying, and rivals')}
  ranktape grow checkout            Can a shopping AI buy from you? Door, offer, price, cart, checkout. Stops before paying
                                   --again walks it now (about a minute), then shows what changed
  ranktape grow rivals              You and your rivals side by side: named by AI, price, door, product data, AI guide
                                   --again looks at their public pages now

${bold('What the site offers')}
  ranktape grow map                 The map of the site, area by area: each kind of product it offers, the searches for
                                   it, its pages and its real rivals. Every part of Grow works per area from it
  ranktape grow map save --file map.json   Save a new map after reading every page. See: ranktape grow map --help

${bold('Send what you read')}  ${dim('see: ranktape grow feed --help')}
  ranktape grow feed search|index|serp|keywords
  ranktape grow ai "<question>" --engine "<you and your search tool>" --named yes|no --recommended yes|no --others "A,B" --sources "url,url"

${bold('Jobs the owner handed you')}
  ranktape grow tasks               The jobs, the rules, and the product facts to use
  ranktape grow done <id> [--proof <url>]   Finished. RankTape opens the page and checks the link is really there
  ranktape grow skip <id>           Not doing it

Add --json to any of these for clean output. --site <domain> picks a site if this folder has more than one.
`;

export const MAP_HELP = `${bold('ranktape grow map')}  What the site offers, area by area. Every part of Grow works per area from it:
the rivals a test opens, the questions asked of AIs, the searches a run looks up and the Rivals screen.

  ranktape grow map                        The map as it was saved, or how to make one
  ranktape grow map save --file map.json   Save a new map: it replaces the old one ${dim("(or --data '<json>', or pipe it in)")}

Read every page first: the sitemap lists them, and in the site's code they are all there. One area per kind of product
a buyer searches for: a clipboard app that is also a launcher and a PDF tool is three areas; a shop with one product
is one. The main area first. Each area's name as a buyer says it, not a slogan. Rivals only with their own website,
opened and checked. Never invent anything: leave out what you could not confirm.

  {
    "agent": "Claude",
    "oneLine": "A clipboard manager with a launcher and PDF tools, for Windows",
    "audience": "people who copy and paste all day",
    "unique": ["ten clipboards on the number keys"],
    "areas": [
      {
        "name": "clipboard manager",
        "searches": ["clipboard manager for windows", "clipboard history app"],
        "pages": ["/", "/clipboard"],
        "rivals": [{ "name": "Ditto", "url": "https://ditto-cp.sourceforge.io/" }]
      },
      { "name": "app launcher", "searches": ["app launcher for windows"], "pages": ["/launcher"], "rivals": [] }
    ]
  }

Up to 10 areas, each with up to 8 searches, 60 pages and 10 rivals.
`;

const FEED_HELP = `${bold('ranktape grow feed')}  Send what you read to RankTape. Only send what you really got. Never estimate.

${bold('ranktape grow feed search')} --file search.json   ${dim("(or --data '<json>', or pipe it in)")}
  Google Search Console's numbers. Read these, and send any parts you have:
    days     dimension date, last 90 days
    queries  dimensions query and page, last 28 days. Only positions 1 to 60 with 3+ impressions, top 1000. Never send all of them.
    now      dimension page, the last 7 days
    before   dimension page, the 14 days before that. If the daily numbers show one big drop, use the 14 days before the drop, and "now" = since the drop.
  Search Console's own rows work as they come: { "keys": [...], "clicks", "impressions", "position" }.
  {
    "source": "Search Console, through Claude",
    "property": "sc-domain:example.com",
    "days": [{ "date": "2026-11-03", "clicks": 3, "impressions": 207, "position": 58.1 }],
    "queries": [{ "query": "best invoice app", "page": "https://example.com/invoices", "clicks": 3, "impressions": 101, "position": 15.3 }],
    "now": { "from": "2026-10-28", "to": "2026-11-03", "pages": [{ "page": "https://example.com/invoices", "clicks": 3, "impressions": 101, "position": 15.3 }] },
    "before": { "from": "2026-10-14", "to": "2026-10-27", "pages": [] }
  }
  Days are merged with what's there. The other parts replace the last version. Rows for another site are dropped.

${bold('ranktape grow feed index')} --file index.json
  What Google says about each page. URL Inspection answers work as they come, in a list:
  [{ "url": "https://example.com/x", "result": { "inspectionResultLink": "...", "indexStatusResult": { "verdict": "NEUTRAL", "coverageState": "Discovered - currently not indexed", "lastCrawlTime": "..." } } }]
  Or short: [{ "url": "https://example.com/x", "coverage": "Submitted and indexed", "lastRead": "2026-11-01", "link": "..." }]

${bold('ranktape grow feed serp')} "<search>" --results '[{ "url": "https://...", "title": "..." }]' --engine "<your search tool>"
  The real top 10 for one search, from your own web search. Leave out plain spam, nothing else. RankTape reads how open it
  is for a young site, notes your position if you follow that search, and checks the list pages for your rivals and you
  on the next research.

${bold('ranktape grow feed keywords')} --file numbers.json
  Real numbers from a keyword tool, if you have one: [{ "keyword": "...", "volume": 1300, "difficulty": 22, "cpc": 1.2 }]
  They show next to each keyword. If you have none, send nothing: RankTape never makes up a volume.
`;

// What the server sends. Only what this command reads.
interface View {
  domain: string;
  cli: string;
  job: { step: string; done: number; of: number } | null;
  researchedAt: number | null;
  /** Visits from search and AI since midnight, seen the moment they happen. Older servers don't send it. */
  today?: {
    search: number;
    ai: number;
    visits: Array<{ at: number; channel: string; source: string; page: string }>;
    reads: { total: number; complete?: boolean; by: Array<{ org: string; hits: number }>; latest?: Array<{ at: number; bot: string; org: string; purpose: string; path: string }> } | null;
  };
  google: { source: string; property: string | null; at: number; lastDate: string | null } | null;
  signal: { headline: string; sub: string };
  fall: Fall | null;
  movers: { up: Mover[]; down: Mover[] };
  ladder: { rungs: Rung[]; rows: LadderRow[] };
  plan: Array<PushItem & { state: string }>;
  searches: SearchChance[];
  recommend: Recommend[];
  links: { rows: Array<{ url: string; live?: boolean; named?: boolean; lostAt?: number; by: string }>; live: number; lost: number; sent: Array<{ host: string; visitors: number }> | null };
  tracked: Array<{ keyword: string; position: number | null; change: number | null; source: string | null; lastDate: string | null; page: string | null }>;
  labs: Array<{ seed: string; at: number; found: number }>;
  ai: { asked: number; named: number; names: Array<{ name: string; count: number; you: boolean }> };
}

const WHO: Record<string, string> = { ai: 'your AI', you: 'the owner', both: 'the owner decides, your AI does it', none: 'nothing to do' };
const out = (a: Args, data: unknown): boolean => {
  if (!has(a, 'json')) return false;
  say(JSON.stringify(data));
  return true;
};
const view = (link: SiteLink) => call<View>(link, 'GET', '/grow/traffic');
const pos = (n: number | null | undefined) => (n === null || n === undefined ? '–' : String(Math.round(n * 10) / 10));
const num = (n: number) => n.toLocaleString('en-US');

function ago(at: number, now = Date.now()): string {
  const s = Math.max(0, Math.round((now - at) / 1000));
  if (s < 60) return 'just now';
  if (s < 3600) return `${Math.floor(s / 60)} min ago`;
  if (s < 86_400) return `${Math.floor(s / 3600)} h ago`;
  return `${Math.floor(s / 86_400)} d ago`;
}

/** Today, from our own tracker: who just came from Google, Google's AI answers, ChatGPT and the rest, and who read the site. */
export function todayLines(t: NonNullable<View['today']>, now = Date.now()): string[] {
  const onlyGoogle = Boolean(t.reads?.by.length) && t.reads!.by.every((b) => b.org === 'Google');
  const reads = t.reads ? `, read by ${onlyGoogle ? 'Google' : 'bots'} ${num(t.reads.total)} ${t.reads.total === 1 ? 'time' : 'times'}` : '';
  const lines = [`${bold('Today')}  ${num(t.search)} from search, ${num(t.ai)} from AI${reads}`];
  const rows = [
    ...t.visits.map((v) => ({ at: v.at, who: v.source, page: v.page })),
    ...(t.reads?.latest ?? []).map((r) => ({ at: r.at, who: `${r.org || r.bot} read`, page: r.path })),
  ].sort((a, b) => b.at - a.at);
  for (const r of rows.slice(0, 6)) lines.push(`  ${r.who.padEnd(12)} ${r.page.padEnd(28)} ${dim(ago(r.at, now))}`);
  return lines;
}

/** A file, inline text, or what's piped in. */
function readInput(a: Args, usage: string): unknown {
  const file = flag(a, 'file');
  const inline = flag(a, 'data');
  let raw = '';
  if (file) {
    if (!existsSync(file)) throw new CliError(`Can't find the file ${file}.`);
    raw = readFileSync(file, 'utf8');
  } else if (inline) raw = inline;
  else if (!process.stdin.isTTY) raw = readFileSync(0, 'utf8');
  if (!raw.trim()) throw new CliError(usage);
  try {
    return JSON.parse(raw);
  } catch {
    throw new CliError(`That isn't valid JSON. ${usage}`);
  }
}

function listIn(a: Args, name: string): string[] {
  return list(a, name) ?? [];
}

// ---- see -----------------------------------------------------------------------------------------

async function plan(a: Args, link: SiteLink): Promise<void> {
  const v = await view(link);
  const id = flag(a, 'prompt');
  if (id) {
    const item = v.plan.find((p) => p.id === id);
    if (!item) throw new CliError(`No step called "${id}". There are: ${v.plan.map((p) => p.id).join(', ') || 'none right now'}.`);
    return void say(item.prompt);
  }
  if (out(a, { headline: v.signal.headline, summary: v.signal.sub, today: v.today ?? null, google: v.google, researched_at: v.researchedAt, fall: v.fall, climbing: v.movers.up, falling: v.movers.down, ladder: v.ladder.rungs, plan: v.plan, ai_answers: { asked: v.ai.asked, named: v.ai.named }, following: v.tracked })) return;
  if (v.today) say(`${todayLines(v.today).join('\n')}\n`);
  say(bold(v.signal.headline));
  say(v.signal.sub);
  if (!v.researchedAt) say(yellow(`\nThis site hasn't been researched yet. Run: ${v.cli} grow research`));
  if (v.fall) {
    say(`\n${bold('What fell')}`);
    say(`  From ${v.fall.date}: shown ${num(v.fall.before)} a day, then ${num(v.fall.after)} (-${v.fall.pct}%).`);
    if (v.fall.lost.length) say(`  ${v.fall.lost.length} pages Google used to show don't exist any more, and ${v.fall.toHome} of them send people to the home page.`);
  }
  if (v.movers.up.length) {
    say(`\n${bold('Climbing')}  ${dim('position, lower is better')}`);
    for (const m of v.movers.up) say(`  ${green(`${pos(m.from)} → ${pos(m.to)}`.padEnd(14))} ${m.page}`);
  }
  if (v.movers.down.length) {
    say(`\n${bold('Falling')}`);
    for (const m of v.movers.down) say(`  ${red(`${pos(m.from)} → ${pos(m.to)}`.padEnd(14))} ${m.page}`);
  }
  say(`\n${bold('How far your pages get')}`);
  for (const r of v.ladder.rungs) say(`  ${r.label.padEnd(24)} ${r.count === null ? dim('not known yet') : r.count}`);
  say(`\n${bold('What to do, biggest blocker first')}`);
  if (!v.plan.length) say('  Nothing urgent. Follow more searches, and look again next week.');
  for (const [i, p] of v.plan.entries()) {
    say(`\n${bold(`${i + 1}. ${p.title}`)}  ${dim(p.id)}${p.state === 'done' ? green('  done') : ''}`);
    say(`   ${p.why}`);
    say(`   ${dim(`${WHO[p.who] ?? p.who}. ${p.effort}.`)}`);
    say(`   ${dim(`Sign it worked: ${p.sign}`)}`);
    for (const e of p.evidence) say(`   ${dim('·')} ${e.label}${e.value ? dim(`  ${e.value}`) : ''}`);
    say(`   ${dim(`Instructions: ${v.cli} grow plan --prompt ${p.id}`)}`);
  }
  const open = v.recommend.filter((r) => r.state === 'open').length;
  if (open) say(`\n${open} things only the owner can do. See: ${v.cli} grow outside`);
  say(`\n${dim(trackUrl(link, '&tab=traffic'))}`);
}

// ---- every page -----------------------------------------------------------------------------------

/** What the server says about a page. Only what these commands read. */
export interface PageSaid {
  page: string;
  stage: string;
  stands: string;
  why: string;
  next: string;
  who: string;
  command: string | null;
}
export interface PagesAnswer {
  cli: string;
  headline: string;
  stages: Array<{ id: string; label: string; count: number }>;
  most_to_win_first: PageSaid[];
  more: number;
  could_not_see: string[];
  one_page: string;
}
export interface OnePage extends PageSaid {
  cli: string;
  google: { state: string; in_its_words: string; last_read: string | null } | null;
  shown_for: { searches: number; top: Array<{ search: string; place: number; shown: number; clicks: number; title_says_it: boolean | null }> };
  the_page: { opened_at: string | null; title: string; words: number; description_length: number | null; in_sitemap: boolean; asks_not_to_be_listed: boolean; names_another_page_as_real: string | null; pages_linking_to_it: number | null; menus_or_footers_linking_to_it?: number | null; link_to_it_from?: string[]; answers_like_a_missing_address?: boolean } | null;
  our_script_28_days: { visits_from_search: number; left_within_seconds: number; sales: number; visits_from_ai_answers: number } | null;
  ai: { line: string | null };
  competes_with: string | null;
  rules: string;
  after: string;
  could_not_see: string[];
}

const STAGES = ['working', 'leaving', 'unclicked', 'close', 'rare', 'far', 'unshown', 'unlisted', 'hidden', 'unknown'];
const GOOGLE_SAYS: Record<string, string> = { listed: 'listed', passed: 'read, and left out', waiting: 'not opened yet', unknown: 'unknown to it', moved: 'treated as a copy of another page', hidden: 'kept out' };
const times = (n: number, one: string, many = `${one}s`) => `${num(n)} ${n === 1 ? one : many}`;

/** One page as a few lines: where it stands, why, the next move, and the command that gives the facts for it. */
function saidLines(p: PageSaid, lead: string, pad: string): string[] {
  return [
    `${lead}${bold(p.page)}  ${dim(p.stands)}`,
    `${pad}${p.why}`,
    `${pad}Next: ${p.next}${p.who === 'none' ? '' : dim(`  ${WHO[p.who] ?? p.who}`)}`,
    ...(p.command ? [`${pad}${dim(`Facts for the change: ${p.command}`)}`] : []),
  ];
}

/** Every page, most to win first. */
export function pagesLines(r: PagesAnswer, stage?: string): string[] {
  const lines = [bold(r.headline), ''];
  for (const s of r.stages) lines.push(`  ${s.label.padEnd(24)} ${String(s.count).padStart(4)}${s.id === stage ? dim('  shown below') : ''}`);
  if (r.stages.length) lines.push('');
  const label = stage ? (r.stages.find((s) => s.id === stage)?.label ?? stage) : null;
  if (!r.most_to_win_first.length) lines.push(label ? `No page stands at "${label}".` : `No pages yet. Run: ${r.cli} grow research`);
  else lines.push(bold(label ? `${label}, most to win first` : 'Most to win first'));
  for (const [i, p] of r.most_to_win_first.entries()) lines.push('', ...saidLines(p, `${String(i + 1).padStart(2)}. `, '    '));
  if (r.more) lines.push('', dim(`${times(r.more, 'more page')}. All of them: ${r.cli} grow pages --all${stage ? ` --stage ${stage}` : ''}`));
  if (r.could_not_see.length) lines.push('', dim('What we could not see:'), ...r.could_not_see.map((b) => dim(`  ${b}`)));
  lines.push('', dim(r.one_page));
  return lines;
}

/** Everything measured about one page. */
export function pageLines(p: OnePage, now = Date.now()): string[] {
  const lines = [...saidLines(p, '', ''), ''];
  lines.push(`${bold('Searches it is shown for')}  ${dim('place, times shown, clicks. Your own name is left out')}`);
  if (!p.shown_for.top.length) lines.push(dim('  None that we were given.'));
  for (const q of p.shown_for.top) lines.push(`  ${pos(q.place).padStart(5)}  ${String(q.shown).padStart(6)} shown  ${String(q.clicks).padStart(4)} clicks  ${q.search}${q.title_says_it === false ? yellow("  title doesn't say it") : ''}`);
  if (p.shown_for.searches > p.shown_for.top.length) lines.push(dim(`  and ${times(p.shown_for.searches - p.shown_for.top.length, 'more search', 'more searches')}`));
  lines.push('');
  lines.push(p.google ? `Google: ${GOOGLE_SAYS[p.google.state] ?? p.google.state}${p.google.in_its_words ? dim(`  "${p.google.in_its_words}"`) : ''}${p.google.last_read ? dim(`  last read ${p.google.last_read.slice(0, 10)}`) : ''}` : dim('Google: nothing said about this page yet.'));
  const t = p.the_page;
  if (t) {
    const parts = [
      `"${t.title}"`,
      times(t.words, 'word'),
      t.description_length === null ? '' : t.description_length ? `description of ${t.description_length} characters` : 'no description',
      t.in_sitemap ? 'in the sitemap' : 'not in the sitemap',
      t.pages_linking_to_it === null
        ? ''
        : t.pages_linking_to_it === 0
          ? // No text links to it. Whether a menu does is said only when menus were read.
            t.menus_or_footers_linking_to_it
            ? yellow('only your menu or footer links to it')
            : yellow(t.menus_or_footers_linking_to_it === 0 ? 'no page of yours links to it at all' : 'no page of yours links to it in its text')
          : `${times(t.pages_linking_to_it, 'page')} of yours ${t.pages_linking_to_it === 1 ? 'links' : 'link'} to it`,
      t.asks_not_to_be_listed ? red('asks not to be listed (noindex)') : '',
      t.names_another_page_as_real ? red(`names ${t.names_another_page_as_real} as the real page`) : '',
    ].filter(Boolean);
    // What came back is what any address of the site gets: its title and words are not this page's, so they are not printed.
    const said = t.answers_like_a_missing_address ? yellow("it answers the way an address that doesn't exist does, so its title and words can't be read") : parts.join(', ');
    lines.push(`The page: ${said}${t.opened_at ? dim(`  opened ${ago(Date.parse(t.opened_at), now)}`) : ''}`);
    if (t.link_to_it_from?.length) lines.push(`Pages that fit to link to it from: ${t.link_to_it_from.join(', ')}`);
  } else lines.push(dim(`The page has not been opened yet. Run: ${p.cli} grow research`));
  const o = p.our_script_28_days;
  lines.push(o ? `Our script, 28 days: ${num(o.visits_from_search)} from search, ${num(o.left_within_seconds)} left within seconds, ${times(o.sales, 'sale')}, ${num(o.visits_from_ai_answers)} from AI answers` : dim("Our script: its record couldn't be read just now."));
  if (p.ai.line) lines.push(`AI: ${p.ai.line}`);
  if (p.competes_with) lines.push(`Shown for the same search: ${p.competes_with}`);
  lines.push('', dim(p.rules), dim(p.after));
  if (p.could_not_see.length) lines.push('', dim('What we could not see:'), ...p.could_not_see.map((b) => dim(`  ${b}`)));
  return lines;
}

async function pages(a: Args, link: SiteLink): Promise<void> {
  // The older view, by how far each page got, is still here for whoever uses it.
  if (flag(a, 'rung')) return rungs(a, link);
  const stage = flag(a, 'stage');
  if (stage && !STAGES.includes(stage)) throw new CliError(`--stage can be ${STAGES.join(', ')}.`);
  const asked = Number(flag(a, 'limit') ?? 20);
  const q = new URLSearchParams({ limit: String(has(a, 'all') ? 200 : asked > 0 ? Math.round(asked) : 20) });
  if (stage) q.set('stage', stage);
  const r = await call<PagesAnswer>(link, 'GET', `/grow/traffic/pages?${q}`);
  if (out(a, r)) return;
  for (const l of pagesLines(r, stage)) say(l);
}

async function page(a: Args, link: SiteLink): Promise<void> {
  const at = flag(a, 'page') ?? a._[1];
  if (!at) throw new CliError('Say which page: ranktape grow page /pricing');
  const r = await call<OnePage>(link, 'GET', `/grow/traffic/pages?page=${encodeURIComponent(pageWord(at))}`);
  if (out(a, r)) return;
  for (const l of pageLines(r)) say(l);
}

/** What competitors have pages for and this site doesn't, as the server answers it. */
/** What is new on their lists: the pages that were not on a list the last time it was read, the last 30 days. */
export interface GapsNews {
  window_days: number;
  said: string;
  competitors: Array<{ name: string; site: string; watching_since: string | null; last_read: string | null; new_pages: number; rebuilt_at: string | null }>;
  pages: Array<{ competitor: string; page: string; kind: string; subject: string; about_you: boolean; found_at: string }>;
}

export interface GapsAnswer {
  cli: string;
  read_at: string | null;
  headline: string;
  competitors: Array<{ name: string; site: string; list_of_pages_found: boolean; pages_read: number; builds: Record<string, number> }>;
  news: GapsNews;
  named_by: string | null;
  subjects: Array<{ subject: string; kind: string; said: string; who: Array<{ name: string; pages: number; example: string }>; search_box_offers_it: boolean | null; command: string | null }>;
  more: number;
  kinds_of_page: Array<{ kind: string; what: string; said: string; who: Array<{ name: string; pages: number; example: string }> }>;
  their_pages_about_you: Array<{ name: string; url: string }>;
  next: string;
  could_not_see: string[];
  left_out: string | null;
}

/** What is new on their lists in the last 30 days. Nothing is said when there is no list to compare with yet. */
function newsLines(n: GapsNews | undefined, now: number): string[] {
  if (!n) return [];
  const reads = n.competitors.flatMap((c) => (c.last_read ? [Date.parse(c.last_read)] : []));
  if (!n.pages.length && !n.competitors.some((c) => c.rebuilt_at)) {
    return reads.length ? ['', dim(`New on their lists: none in the last ${n.window_days} days. Last read ${ago(Math.max(...reads), now)}.`)] : [];
  }
  const out = ['', bold(`New on their lists, last ${n.window_days} days`)];
  for (const c of n.competitors) if (c.rebuilt_at) out.push(yellow(`  ${c.name}: its list changed all at once ${ago(Date.parse(c.rebuilt_at), now)}. That reads as a rebuilt site, so none of it is listed.`));
  for (const p of n.pages) out.push(`  ${p.competitor.padEnd(18)} ${p.kind}${p.subject ? `: ${p.subject}` : ''}  ${p.page}${p.about_you ? dim('  about you') : ''}  ${dim(ago(Date.parse(p.found_at), now))}`);
  out.push(dim(n.said));
  return out;
}

export function gapsLines(r: GapsAnswer, now = Date.now()): string[] {
  const lines = [bold(r.headline)];
  if (r.read_at) lines.push(dim(`Read ${ago(Date.parse(r.read_at), now)}, from the lists of pages they publish for search engines.${r.named_by ? ` Competitors named by ${r.named_by}.` : ''}`));
  if (r.competitors.length) lines.push('');
  for (const c of r.competitors) {
    const builds = Object.entries(c.builds).map(([kind, n]) => `${n} ${kind}`);
    lines.push(`  ${c.name.padEnd(18)} ${c.pages_read ? `${times(c.pages_read, 'page')} read${builds.length ? dim(`  ${builds.join(', ')}`) : ''}` : dim(c.list_of_pages_found ? 'a list with no page about a subject' : 'no list of pages we could read')}  ${dim(c.site)}`);
  }
  lines.push(...newsLines(r.news, now));
  if (r.subjects.length) lines.push('', bold('They have a page for it, and you have none'));
  for (const [i, g] of r.subjects.entries()) {
    lines.push('', `${String(i + 1).padStart(2)}. ${bold(g.subject)}  ${dim(g.kind)}`, `    ${g.said}`);
    for (const w of g.who) lines.push(dim(`    ${w.name}: ${w.example}${w.pages > 1 ? `  and ${times(w.pages - 1, 'more page')}` : ''}`));
    if (g.command) lines.push(`    ${dim('Before you build it:')} ${g.command}`);
  }
  if (r.more) lines.push('', dim(`${times(r.more, 'more subject')}: ${r.cli} grow gaps --limit 40`));
  if (r.kinds_of_page.length) lines.push('', bold('Kinds of page they build, and you have none'));
  for (const k of r.kinds_of_page) lines.push(`  ${k.said}${k.what ? dim(`  ${k.what}`) : ''}`);
  if (r.their_pages_about_you.length) lines.push('', bold('Their pages about you'), ...r.their_pages_about_you.map((x) => `  ${x.name}: ${x.url}`));
  if (r.left_out) lines.push('', yellow(r.left_out));
  lines.push('', r.next);
  if (r.could_not_see.length) lines.push('', dim('What we could not see:'), ...r.could_not_see.map((b) => dim(`  ${b}`)));
  return lines;
}

/** `ranktape grow gaps`: the last read. With websites after it, or --again, their lists are read now. */
async function gaps(a: Args, link: SiteLink): Promise<void> {
  const named = a._.slice(1);
  const asked = Number(flag(a, 'limit') ?? 12);
  const limit = asked > 0 ? Math.min(40, Math.round(asked)) : 12;
  let r = named.length || has(a, 'again') ? null : await call<GapsAnswer>(link, 'GET', `/grow/traffic/gaps?limit=${limit}`);
  // Never read yet: read now, so the first run already answers.
  if (!r || !r.read_at) {
    if (!has(a, 'json')) note('Reading the lists of pages your competitors publish. About 10 seconds.');
    r = await call<GapsAnswer>(link, 'POST', '/grow/traffic/gaps', { ...(named.length ? { competitors: named } : {}), limit });
  }
  if (out(a, r)) return;
  for (const l of gapsLines(r)) say(l);
}

/** Where the site stands, search by search, as the server answers it. */
export interface RankingsAnswer {
  cli: string;
  headline: string;
  searches_looked_up: number;
  in_the_first_ten: number;
  in_the_first_three: number;
  moved_up: number;
  moved_down: number;
  searches: Array<{
    search: string;
    place: number | 'not in the first ten';
    place_at_the_look_before?: number | 'not in the first ten';
    your_page: string | null;
    search_used: string;
    looked_at: string;
    followed: boolean;
    google_search_console?: { average_place_28_days: number; times_shown: number };
    first_five: Array<{ place: number; site: string; you?: boolean; competitor?: string }>;
  }>;
  more: number;
  followed_not_looked_up_yet: string[];
  met_most: Array<{ site: string; competitor?: string; in_searches: number; best_place: number; above_you_in: number }>;
  what_a_place_is: string;
  next: string;
  caution: string;
}

/** What changed since the look before, in a word or two. Nothing when there is nothing to compare with. */
function movedWords(place: number | 'not in the first ten', was: number | 'not in the first ten' | undefined): string {
  if (was === undefined) return '';
  if (typeof place === 'number') {
    if (typeof was !== 'number') return green('new in the first ten');
    return was > place ? green(`up from ${was}`) : was < place ? yellow(`down from ${was}`) : dim('as the look before');
  }
  return typeof was === 'number' ? yellow(`was at ${was}`) : '';
}

export function rankingsLines(r: RankingsAnswer, now = Date.now()): string[] {
  const lines = [bold(r.headline)];
  const waiting = r.followed_not_looked_up_yet ?? [];
  const waits = waiting.length ? ['', bold('Followed, and not looked up yet'), ...waiting.map((w) => `  ${w}`)] : [];
  if (!r.searches.length) return [...lines, ...waits, '', r.next];
  const counts = [`${num(r.in_the_first_three)} in the first three`, r.moved_up ? `${num(r.moved_up)} moved up` : '', r.moved_down ? `${num(r.moved_down)} moved down` : ''].filter(Boolean);
  lines.push(dim(counts.join(' · ')));
  for (const s of r.searches) {
    const moved = movedWords(s.place, s.place_at_the_look_before);
    lines.push('', `${(typeof s.place === 'number' ? String(s.place) : '–').padStart(3)}  ${bold(s.search)}${moved ? `  ${moved}` : ''}${s.followed ? dim('  followed') : ''}`);
    lines.push(dim(`     ${typeof s.place === 'number' ? (s.your_page ?? 'your site') : 'not in the first ten'} · ${s.search_used} · ${ago(Date.parse(s.looked_at), now)}`));
    if (s.first_five.length) lines.push(dim(`     ${s.first_five.map((t) => `${t.place} ${t.you ? 'you' : t.site}${t.competitor ? ` (${t.competitor})` : ''}`).join(', ')}`));
    if (s.google_search_console) lines.push(dim(`     Google's own average place: ${pos(s.google_search_console.average_place_28_days)}, shown ${times(s.google_search_console.times_shown, 'time')} in 28 days`));
  }
  if (r.more) lines.push('', dim(`${times(r.more, 'more search', 'more searches')}: ${r.cli} grow rankings --limit 200`));
  lines.push(...waits);
  if (r.met_most.length) lines.push('', bold('The sites you meet most in these searches'));
  for (const m of r.met_most) {
    lines.push(`  ${`${m.site}${m.competitor ? ` (${m.competitor})` : ''}`.padEnd(30)} ${dim(`in ${times(m.in_searches, 'search', 'searches')}, above you in ${num(m.above_you_in)}, best place ${m.best_place}`)}`);
  }
  lines.push('', dim(r.what_a_place_is), '', r.next, '', dim(r.caution));
  return lines;
}

/** `ranktape grow rankings`: every search that was looked up, the site's place in it, and who else is there. */
async function rankings(a: Args, link: SiteLink): Promise<void> {
  const asked = Number(flag(a, 'limit') ?? 30);
  const limit = asked > 0 ? Math.min(200, Math.round(asked)) : 30;
  const r = await call<RankingsAnswer>(link, 'GET', `/grow/traffic/rankings?limit=${limit}`);
  if (out(a, r)) return;
  for (const l of rankingsLines(r)) say(l);
}

async function rungs(a: Args, link: SiteLink): Promise<void> {
  const v = await view(link);
  const rung = flag(a, 'rung');
  const order = ['have', 'listed', 'shown', 'clicked', 'visited', 'bought'];
  if (rung && !order.includes(rung)) throw new CliError(`--rung can be ${order.join(', ')}.`);
  const rows = rung ? v.ladder.rows.filter((r) => order.indexOf(r.rung) >= order.indexOf(rung)) : v.ladder.rows;
  if (out(a, rows)) return;
  for (const r of rows) say(`${r.rung.padEnd(8)} ${pos(r.position).padStart(5)}  ${String(r.impressions).padStart(6)} shown  ${String(r.clicks).padStart(4)} clicks  ${r.page}${r.state ? dim(`  Google: ${r.detail}`) : ''}${r.movedTo ? dim(`  moved to ${r.movedTo}`) : ''}`);
  if (!rows.length) say('No pages here yet.');
}

interface Sifted {
  state: 'ready' | 'none';
  parts: Array<{ says: string }>;
  from: string;
  to: string;
  searches: number;
  stays: { searches: number; shown: number; clicks: number };
  groups: Array<{ q: string; ways: number; shown: number; clicks: number; place: number; page: string }>;
  formula: { match: string[]; skip: string[] };
  job: string | null;
}

export function siftLines(r: Sifted, limit = 20): string[] {
  if (r.state === 'none') return ['No Search Console numbers for this site yet. Connect Google on the dashboard, or send them: ranktape grow feed --help'];
  const n = (x: number) => x.toLocaleString('en-US');
  const out = [`${bold(r.parts.length ? r.parts.map((p) => p.says).join(' + ') : 'Every search')}  ${dim(`${r.from} to ${r.to}`)}`, `${n(r.stays.searches)} of ${n(r.searches)} searches stay: shown ${n(r.stays.shown)} times, ${n(r.stays.clicks)} clicks`, ''];
  for (const g of r.groups.slice(0, limit)) out.push(`  ${g.q}${g.ways > 1 ? dim(`  asked ${g.ways} ways`) : ''}`, dim(`    shown ${n(g.shown)}, ${n(g.clicks)} clicks, place ${Math.round(g.place)}, ${g.page}`));
  if (r.groups.length > limit) out.push(dim(`  and ${n(r.groups.length - limit)} more questions (--limit)`));
  if (r.formula.match.length + r.formula.skip.length) out.push('', dim(`In Google's own screen (Query, then Custom regex), one at a time:`), ...r.formula.match.map((f) => `  ${f}`), ...r.formula.skip.map((f) => `  doesn't match: ${f}`));
  if (r.job) out.push('', `${bold('What to do about them')}  ${dim('--job prints the whole request')}`);
  return out;
}

/** Search Console asked in plain words, or with a formula, or by example. */
async function sift(a: Args, link: SiteLink, said: string, like: string[]): Promise<void> {
  const q = new URLSearchParams();
  if (said) q.set('say', said);
  for (const l of like) q.append('like', l);
  if (flag(a, 'days')) q.set('days', flag(a, 'days')!);
  const r = await call<Sifted>(link, 'GET', `/sift?${q}`);
  if (has(a, 'json')) return void say(JSON.stringify(r));
  if (has(a, 'job')) return void say(r.job ?? 'Nothing stayed, so there is nothing to do about it.');
  for (const l of siftLines(r, Number(flag(a, 'limit')) || 20)) say(l);
}

async function searches(a: Args, link: SiteLink): Promise<void> {
  const said = a._.slice(1).join(' ').trim();
  const like = list(a, 'like') ?? [];
  if (said || like.length) return sift(a, link, said, like);
  const v = await view(link);
  const zone = flag(a, 'zone') as Zone | undefined;
  const limit = Number(flag(a, 'limit') ?? 30);
  const rows = (zone ? v.searches.filter((s) => s.zone === zone) : v.searches).slice(0, limit);
  if (out(a, rows)) return;
  if (!rows.length) return void say(v.google ? 'No searches here.' : `Nothing from Google yet. See: ${v.cli} grow feed --help`);
  for (const s of rows) say(`${pos(s.position).padStart(5)}  ${String(s.impressions).padStart(6)} shown  ${String(s.clicks).padStart(3)} clicks  ${s.query}  ${dim(s.page)}${s.titleSaysIt === false ? yellow("  title doesn't say it") : ''}${s.serp ? dim(`  ${s.serp.verdict}`) : ''}`);
}

async function outside(a: Args, link: SiteLink): Promise<void> {
  const v = await view(link);
  if (out(a, { only_the_owner_can_do: v.recommend, links: v.links })) return;
  const open = v.recommend.filter((r) => r.state !== 'skip');
  if (!open.length) say(v.researchedAt ? 'Nothing here right now.' : `Nothing yet. Run: ${v.cli} grow research`);
  for (const r of open) {
    say(`${bold(r.title)}${r.state === 'done' ? green('  done') : r.state === 'ai' ? dim('  handed to your AI') : ''}  ${dim(r.id)}`);
    say(`  ${r.why}`);
    say(`  ${r.how}`);
    if (r.href) say(`  ${r.href}`);
    for (const l of r.links ?? []) say(`  ${l.label}: ${l.href}`);
    if (r.draft) say(dim(`  Words you can use: ${r.draft}`));
    say();
  }
  if (v.links.rows.length) {
    say(bold(`Links earned: ${v.links.live} live, ${v.links.lost} lost`));
    for (const l of v.links.rows) say(`  ${l.live ? green('live') : l.lostAt ? red('lost') : yellow('not seen')}  ${l.url}`);
    say();
  }
  if (!v.links.sent) say(dim("Sites that sent visitors: couldn't be counted just now."));
  else if (v.links.sent.length) {
    say(bold('Sites that really sent visitors, last 28 days'));
    for (const s of v.links.sent) say(`  ${String(s.visitors).padStart(5)}  ${s.host}`);
  }
}

// ---- research ------------------------------------------------------------------------------------

async function research(a: Args, link: SiteLink): Promise<void> {
  await call(link, 'POST', '/grow/traffic/research', {});
  if (has(a, 'no-wait')) return void say('Started. It takes a minute or two.');
  const bar = progress();
  const until = Date.now() + 6 * 60_000;
  for (;;) {
    await new Promise((r) => setTimeout(r, 3000));
    const v = await view(link);
    if (!v.job) {
      bar.done();
      if (out(a, { done: true, researched_at: v.researchedAt })) return;
      return void say(`Done. See it: ${v.cli} grow plan`);
    }
    bar.step(v.job.step, v.job.of ? `${v.job.done} of ${v.job.of}` : undefined);
    if (Date.now() > until) {
      bar.done();
      throw new CliError('This is taking longer than usual. It keeps going on the server, so check back in a few minutes.');
    }
  }
}

export function filterLab(keywords: LabKeyword[], opts: { filter?: string; include?: string[]; exclude?: string[]; minWords?: number }): LabKeyword[] {
  const intents: Record<string, LabIntent> = { compare: 'compare', buy: 'buy', problem: 'problem', learn: 'learn' };
  const hasWord = (k: LabKeyword, w: string) => k.text.includes(w.toLowerCase());
  return keywords.filter((k) => {
    if (opts.filter === 'questions' && !k.question) return false;
    if (opts.filter === 'nopage' && k.page) return false;
    const intent = opts.filter ? intents[opts.filter] : undefined;
    if (intent && k.intent !== intent) return false;
    if (opts.include?.length && !opts.include.every((w) => hasWord(k, w))) return false;
    if (opts.exclude?.some((w) => hasWord(k, w))) return false;
    if (opts.minWords && k.words < opts.minWords) return false;
    return true;
  });
}

const FILTERS = ['questions', 'compare', 'buy', 'problem', 'learn', 'nopage'];

async function keywords(a: Args, link: SiteLink): Promise<void> {
  const seed = a._.slice(1).join(' ').trim();
  if (!seed) throw new CliError('Say which idea: ranktape grow keywords "invoice app"');
  const filter = flag(a, 'filter');
  if (filter && !FILTERS.includes(filter)) throw new CliError(`--filter can be ${FILTERS.join(', ')}.`);
  let lab: LabResult;
  if (has(a, 'saved')) lab = await call<LabResult>(link, 'GET', `/grow/traffic/lab?seed=${encodeURIComponent(seed)}`);
  else {
    const bar = progress();
    bar.step(`Asking search boxes about "${seed}"`);
    lab = await call<LabResult>(link, 'POST', '/grow/traffic/lab', { seed }).finally(() => bar.done());
  }
  const rows = filterLab(lab.keywords, { filter, include: listIn(a, 'include'), exclude: listIn(a, 'exclude'), minWords: Number(flag(a, 'min-words') ?? 0) });
  const limit = Number(flag(a, 'limit') ?? 40);
  if (out(a, { seed: lab.seed, total: rows.length, failed: lab.failed, groups: lab.groups, keywords: rows.slice(0, limit) })) return;
  if (lab.failed) throw new CliError("The search boxes didn't answer just now, so this says nothing about demand. Try again in a few minutes.");
  say(dim(`${rows.length} phrases. "offered" compares phrases with each other and is not search volume. Real numbers show only when they exist.`));
  if (lab.groups.length) say(dim(`Groups: ${lab.groups.slice(0, 14).map((g) => `${g.word} (${g.count})`).join(', ')}`));
  say();
  for (const k of rows.slice(0, limit)) {
    const real = [k.volume !== undefined ? `${num(k.volume)}/mo` : '', k.difficulty !== undefined ? `KD ${k.difficulty}` : '', k.position !== undefined ? `you ${pos(k.position)}` : '', k.impressions !== undefined ? `${k.impressions} shown` : '', k.serp ?? ''].filter(Boolean).join(', ');
    say(`${String(k.offered).padStart(3)}  ${k.text.padEnd(46)} ${k.page ? dim(k.page) : yellow('no page')}${real ? `  ${real}` : ''}`);
  }
}

async function brief(a: Args, link: SiteLink): Promise<void> {
  const q = a._.slice(1).join(' ').trim();
  if (!q) throw new CliError('Say which search: ranktape grow brief "best invoice app" --page /invoices');
  const own = flag(a, 'page');
  const r = await call<{ brief: Brief; where: { page: string; position: number; impressions: number; clicks: number } | null; titleSaysIt: boolean | null; next: string | null }>(link, 'POST', '/grow/traffic/brief', { query: q, page: own ? pageWord(own) : undefined });
  if (out(a, r)) return;
  const b = r.brief;
  say(bold(`Brief: ${b.query}`));
  if (r.where) say(`You: position ${pos(r.where.position)} on ${r.where.page}, shown ${r.where.impressions} times, ${r.where.clicks} clicks.`);
  if (b.title) say(`Your title: "${b.title}"${r.titleSaysIt === false ? yellow("  doesn't say this search") : ''}`);
  if (r.next) say(yellow(r.next));
  if (b.serp) say(`How open: ${bold(b.serp.verdict)}. ${b.serp.why.join('. ')}.`);
  if (b.pagesRead) say(dim(`Read ${b.pagesRead} top pages. Typical length: ${b.typicalWords ?? 'unknown'} words.`));
  const part = (title: string, rows: string[]) => {
    if (!rows.length) return;
    say(`\n${bold(title)}`);
    for (const x of rows) say(`  ${x}`);
  };
  part('What most top pages cover', b.mustCover);
  part('Questions they answer', b.questions);
  part("What your page doesn't mention yet", b.yourGaps);
  // What to rest the page on: the strongest pages the top results point to. Measured, never made up.
  part(
    'Sources the top pages rest on',
    (b.sources ?? []).map((s) => `${s.label}: ${s.title ? `${s.title} ` : ''}${s.url}${s.citedBy > 1 ? dim(`  ${s.citedBy} top pages point to it`) : ''}${s.state === 'unchecked' ? yellow("  it wouldn't answer us: open it yourself before you cite it") : ''}`),
  );
  if (b.evidence) {
    const e = b.evidence;
    say(`\n${bold('The bar')}`);
    say(`  ${e.citing} of ${e.of} top pages name a source of standing. ${e.signed} say who wrote them, ${e.dated} show a date.${e.stats !== null ? ` A typical one states ${e.stats} ${e.stats === 1 ? 'number' : 'numbers'}.` : ''}`);
    if (b.yours) say(`  Your page names ${b.yours.sources}${b.yours.author ? '' : ", doesn't say who wrote it"}${b.yours.dated ? '' : ', shows no date'}.`);
  }
  part('Rules', b.rules);
  part('Where the rules come from', (b.basis ?? []).map((x) => `${x.rule}: ${x.from}, ${x.url}`));
  if (b.caution) say(`\n${dim(b.caution)}`);
}

interface Checked {
  url: string;
  kind: string | null;
  label: string;
  known: boolean;
  note: string;
  state: 'open' | 'unchecked' | 'gone' | null;
  title?: string;
}

/** Before citing: what each address is and whether it is still there. Or everything one page of the site points to. */
async function cite(a: Args, link: SiteLink): Promise<void> {
  const page = flag(a, 'page');
  const urls = a._.slice(1).map((u) => u.trim()).filter(Boolean);
  if (!page && !urls.length) throw new CliError('Say what to check: ranktape grow cite https://… https://…\nOr everything your own page points to: ranktape grow cite --page /guide --for "the search it is for"');
  const r = await call<{ page: string | null; checked: Checked[]; summary: Record<string, number>; bar?: { search: string; top_pages_naming_a_source: string }; next: string; caution: string }>(link, 'POST', '/grow/traffic/sources', page ? { page, query: flag(a, 'for') } : { urls });
  if (out(a, r)) return;
  say(bold(r.page ? `What ${r.page} rests on` : 'Before you cite'));
  for (const c of r.checked) {
    const mark = c.state === 'gone' ? red('gone  ') : c.kind === null ? red('no    ') : c.known && c.kind !== 'other' ? green('strong') : yellow('weak  ');
    say(`  ${mark}  ${c.label}${c.title ? `: ${c.title}` : ''}`);
    say(`          ${c.url}`);
    say(dim(`          ${c.note}`));
  }
  if (!r.checked.length) say(dim('  It points to no outside page.'));
  if (r.bar) say(`\n${r.bar.top_pages_naming_a_source} top pages for "${r.bar.search}" name a source of standing.`);
  say(`\n${r.next}`);
  if (r.checked.some((c) => c.title)) say(dim(r.caution));
}

async function track(a: Args, link: SiteLink): Promise<void> {
  const words = a._.slice(1).map((w) => w.trim()).filter(Boolean);
  if (words.length) {
    const r = await call<{ tracked: number }>(link, 'POST', '/grow/traffic/track', { keywords: words, remove: has(a, 'remove') });
    if (out(a, r)) return;
    return void say(`${has(a, 'remove') ? 'Removed' : 'Following'}. ${r.tracked} searches followed.`);
  }
  const v = await view(link);
  if (out(a, v.tracked)) return;
  if (!v.tracked.length) return void say('Not following any searches yet. Add one: ranktape grow track "best invoice app"');
  for (const t of v.tracked) say(`${pos(t.position).padStart(5)}  ${t.change === null ? '     ' : (t.change > 0 ? green(`+${t.change}`) : red(String(t.change))).padEnd(5)}  ${t.keyword}  ${dim([t.page, t.source, t.lastDate].filter(Boolean).join(', '))}`);
}

// ---- send ----------------------------------------------------------------------------------------

async function feed(a: Args, link: () => SiteLink): Promise<void> {
  const kind = a._[1];
  if (!kind || has(a, 'help') || has(a, 'h')) return void say(FEED_HELP);
  const usage = `Give the data with --file <path>. See: ranktape grow feed --help`;
  switch (kind) {
    case 'search': {
      const r = await call<{ days: number; queries: number; now: number; before: number; dropped: number }>(link(), 'POST', '/grow/traffic/feed/search', readInput(a, usage));
      if (out(a, r)) return;
      say(`Saved. ${r.days} days, ${r.queries} searches, ${r.now} pages now, ${r.before} pages before.${r.dropped ? ` Left out ${r.dropped} rows I couldn't read.` : ''}`);
      return void say(dim('Look next: ranktape grow plan'));
    }
    case 'index': {
      const data = readInput(a, usage);
      const r = await call<{ saved: number; dropped: number }>(link(), 'POST', '/grow/traffic/feed/index', { rows: data });
      if (out(a, r)) return;
      return void say(`Saved ${r.saved} pages.${r.dropped ? ` Left out ${r.dropped} rows that weren't for this site.` : ''}`);
    }
    case 'serp': {
      const query = a._.slice(2).join(' ').trim();
      const raw = flag(a, 'results');
      if (!query) throw new CliError('Say which search: ranktape grow feed serp "best invoice app" --results \'[{"url":"https://…","title":"…"}]\'');
      let results: unknown;
      try {
        results = raw ? JSON.parse(raw) : readInput(a, usage);
      } catch (e) {
        if (e instanceof CliError) throw e;
        throw new CliError('--results has to be JSON: [{"url":"https://…","title":"…"}]');
      }
      const r = await call<{ saved: number; verdict: string; you: number | null; why: string[] }>(link(), 'POST', '/grow/traffic/feed/serp', { query, results, engine: flag(a, 'engine') });
      if (out(a, r)) return;
      return void say(`Saved ${r.saved} results. ${bold(r.verdict)}: ${r.why.join('. ')}.${r.you ? ` You're at ${r.you}.` : ' You are not in these results.'}`);
    }
    case 'keywords': {
      const data = readInput(a, usage);
      const r = await call<{ saved: number }>(link(), 'POST', '/grow/traffic/feed/keywords', { rows: data });
      if (out(a, r)) return;
      return void say(`Saved numbers for ${r.saved} keywords.`);
    }
    default:
      throw new CliError(`There's no feed called "${kind}". They are search, index, serp and keywords. See: ranktape grow feed --help`);
  }
}

async function logAi(a: Args, link: SiteLink): Promise<void> {
  const question = a._.slice(1).join(' ').trim();
  const engine = flag(a, 'engine');
  const named = flag(a, 'named');
  if (!question || !engine || !['yes', 'no'].includes(named ?? '')) throw new CliError('Say what came back: ranktape grow ai "<question>" --engine "<you and your search tool>" --named yes|no --recommended yes|no --others "A,B" --sources "url,url" --note "<anything wrong it said>"');
  const r = await call<{ asked: number; named: number }>(link, 'POST', '/grow/traffic/ai', { question, engine, named: named === 'yes', ...(flag(a, 'recommended') ? { recommended: flag(a, 'recommended') === 'yes' } : {}), others: listIn(a, 'others'), sources: listIn(a, 'sources'), position: flag(a, 'position') ? Number(flag(a, 'position')) : undefined, note: flag(a, 'note') });
  if (out(a, r)) return;
  say(`Saved. You've been named in ${r.named} of ${r.asked} answers logged so far.`);
}

// ---- buying, and rivals --------------------------------------------------------------------------

type StepState = 'pass' | 'fail' | 'unknown';
interface Road {
  kind: 'shopify' | 'woocommerce' | 'other';
  product: { name: string; price: string | null; currency: string | null; url: string } | null;
  steps: Array<{ id: string; state: StepState; reason?: string; url?: string }>;
  signals: { productData: boolean; ucp: boolean; acp: boolean; llmsTxt: boolean };
}
interface CheckoutView {
  check: (Road & { at: number; history: Array<{ at: number; passed: number }> }) | null;
  running: boolean;
}
interface RivalsView {
  looks: { at: number; rows: Array<{ name: string; url: string; priceSeen?: string; road: Road | null }> } | null;
  you: (Road & { at: number }) | null;
  named: Array<{ name: string; count: number; you: boolean }>;
  /** the owner's AI's map of what the site offers; null when nobody mapped it */
  profile?: { at: number; areas: Array<{ name: string }> } | null;
  running: boolean;
}

const STEPS: Record<string, string> = { door: 'Door', offer: 'Offer', price: 'Price', cart: 'Cart', checkout: 'Checkout' };

/** The same words as the Checkout page: what stopped it, then what to do. */
const STOPPED: Record<string, string> = {
  bot_check: 'Robot check. Security settings stop AI shoppers before they see the page. Allow them in the firewall or bot protection.',
  robots: 'Shut in robots.txt. It tells AI shoppers to stay out. Remove those lines.',
  refused: 'Refused. The server turns AI shoppers away. Allow them.',
  unreachable: "Couldn't open. The page did not answer.",
  broken_page: 'Broken page. It answers with an error. A person would be stopped here too.',
  no_offer: 'Nothing to buy. No product or pricing page is linked from the home page.',
  no_price: "No price. It isn't in the page's text, so an AI reading it can't see it. Put it in the text, and add Product data.",
  sold_out: 'Sold out. Everything we tried is out of stock.',
  no_button: 'No button. There is no real button or link saying Buy. An AI presses what it can name.',
  signin_wall: 'Sign-in wall. It has to make an account first, and most AIs stop there. Let people buy as a guest.',
  needs_browser: "Can't tell. This step needs the page's scripts to run, so a plain read can't see it. Many AIs read pages the same way.",
  turned_away: 'Turned away. The site turned the check away just now, even as a plain browser, so this says nothing about AI shoppers yet. Run --again later.',
};

const priceText = (p: Road['product']) => (p?.price ? `${p.currency ? `${p.currency} ` : ''}${p.price}` : null);

/** One line per stop: passed, stopped, can't tell, or not reached, with what to do. */
export function roadLines(road: Road): string[] {
  return road.steps.map((s) => {
    const word = s.state === 'pass' ? 'pass' : s.state === 'fail' ? 'stopped' : s.reason ? "can't tell" : 'not reached';
    const paint = s.state === 'pass' ? green : s.state === 'fail' ? red : s.reason ? yellow : dim;
    const name = s.id === 'cart' && road.kind === 'other' ? 'Button' : (STEPS[s.id] ?? s.id);
    const why = s.reason ? STOPPED[s.reason] ?? s.reason : '';
    return `  ${paint(word.padEnd(11))}  ${name.padEnd(9)}${why ? ` ${why}` : ''}${s.url ? dim(`  ${s.url}`) : ''}`;
  });
}

const yes = (b: boolean) => (b ? green('yes') : red('no'));

async function waitWhile<T extends { running: boolean }>(first: T, again: () => Promise<T>, what: string, minutes: number): Promise<T> {
  let v = first;
  if (!v.running) return v;
  const bar = progress();
  bar.step(what);
  const until = Date.now() + minutes * 60_000;
  while (v.running) {
    if (Date.now() > until) {
      bar.done();
      throw new CliError('This is taking longer than usual. It keeps going on the server, so run this again in a few minutes.');
    }
    await new Promise((r) => setTimeout(r, 3000));
    v = await again();
  }
  bar.done();
  return v;
}

async function checkout(a: Args, link: SiteLink): Promise<void> {
  const read = () => call<CheckoutView>(link, 'GET', '/grow/checkout');
  let v = await read();
  if (has(a, 'again') || (!v.check && !v.running)) v = await call<CheckoutView>(link, 'POST', '/grow/checkout');
  if (has(a, 'no-wait') && v.running) return void say('Walking. It takes about a minute: ranktape grow checkout');
  v = await waitWhile(v, read, 'Walking the road a shopping AI takes', 4);
  if (out(a, v)) return;
  const c = v.check;
  if (!c) return void say("Couldn't walk it just now. Try again in a few minutes: ranktape grow checkout --again");
  const passed = c.steps.filter((s) => s.state === 'pass').length;
  const before = c.history.length > 1 ? c.history[c.history.length - 2]!.passed : null;
  const moved = before === null || before === passed ? '' : passed > before ? green(`  +${passed - before}`) : red(`  ${passed - before}`);
  say(`${bold(`${passed} of ${c.steps.length}`)} steps an AI shopper gets through${moved}  ${dim(`walked ${ago(c.at)}`)}`);
  if (c.product) say(dim(`Tried: ${c.product.name || c.product.url}${priceText(c.product) ? `, ${priceText(c.product)}` : ''}  ${c.product.url}`));
  say();
  for (const l of roadLines(c)) say(l);
  say();
  say(`Product data ${yes(c.signals.productData)}   AI guide (llms.txt) ${yes(c.signals.llmsTxt)}   Google checkout (UCP) ${yes(c.signals.ucp)}   ChatGPT checkout (ACP) ${yes(c.signals.acp)}`);
  if (c.steps.some((s) => s.state === 'fail')) say(dim('\nFix what stopped it, then run: ranktape grow checkout --again'));
}

/** You first, then rivals by how often AI names them. */
export function rivalRows(v: RivalsView, you: string): Array<{ name: string; named: number; price: string; door: string; data: string; guide: string }> {
  const named = (n: string) => v.named.find((x) => x.name.toLowerCase() === n.toLowerCase())?.count ?? 0;
  const cells = (r: Road | null) => ({
    door: !r ? '–' : r.steps[0]?.state === 'pass' ? 'yes' : r.steps[0]?.state === 'fail' ? 'no' : '?',
    data: !r ? '–' : r.signals.productData ? 'yes' : 'no',
    guide: !r ? '–' : r.signals.llmsTxt ? 'yes' : 'no',
  });
  const mine = { name: `You (${you})`, named: v.named.find((x) => x.you)?.count ?? 0, price: priceText(v.you?.product ?? null) ?? '–', ...cells(v.you) };
  const theirs = (v.looks?.rows ?? []).map((r) => ({ name: r.name, named: named(r.name), price: priceText(r.road?.product ?? null) ?? r.priceSeen ?? '–', ...cells(r.road) }));
  return [mine, ...theirs.sort((x, y) => y.named - x.named || x.name.localeCompare(y.name))];
}

async function rivals(a: Args, link: SiteLink): Promise<void> {
  const read = () => call<RivalsView>(link, 'GET', '/grow/rivals');
  let v = await read();
  if (has(a, 'again') || (!v.looks && !v.running)) {
    await call(link, 'POST', '/grow/rivals');
    v = { ...v, running: true };
  }
  if (has(a, 'no-wait') && v.running) return void say("Looking at your rivals' public pages. It takes a minute or two: ranktape grow rivals");
  v = await waitWhile(v, read, "Looking at your rivals' public pages", 6);
  if (out(a, v)) return;
  if (!v.looks?.rows.length) return void say(v.profile ? 'No rival in the map has a website yet. Add each rival\'s own site: ranktape grow map shows how.' : 'No rivals with a website yet. Map what the site offers first, with each area\'s real rivals: ranktape grow map shows how. Then: ranktape grow rivals --again');
  const rows = rivalRows(v, link.domain);
  const ahead = rows.slice(1).filter((r) => r.named > rows[0]!.named).length;
  say(`${bold(`${ahead} of ${rows.length - 1}`)} rivals AI names more than you  ${dim(`looked ${ago(v.looks.at)}`)}`);
  say();
  const w = Math.min(28, Math.max(...rows.map((r) => r.name.length)) + 2);
  const paint = (x: string) => (x === 'yes' ? green(x.padEnd(6)) : x === 'no' ? red(x.padEnd(6)) : dim(x.padEnd(6)));
  say(dim(`  ${''.padEnd(w)}${'Named'.padStart(5)}  ${'Price'.padEnd(14)}${'Door'.padEnd(6)}${'Data'.padEnd(6)}Guide`));
  for (const r of rows) say(`  ${r.name.slice(0, w - 2).padEnd(w)}${String(r.named).padStart(5)}  ${r.price.slice(0, 13).padEnd(14)}${paint(r.door)}${paint(r.data)}${paint(r.guide)}`);
  say(dim('\nNamed: times AI answers named them, last 28 days. Door: lets AI shoppers in. Data: product and price a machine can read. Guide: llms.txt.'));
  if (v.profile === null) say(`\nNot mapped yet: these rivals were found from the site's pages and searches, not per product. ${bold('ranktape grow map')} shows how to map each kind of product it offers, with its real rivals.`);
}

// ---- what the site offers ------------------------------------------------------------------------

interface ProductMap {
  at: number;
  agent?: string;
  oneLine: string;
  audience: string;
  unique: string[];
  areas: Array<{ name: string; searches: string[]; pages: string[]; rivals: Array<{ name: string; url: string }> }>;
}

/** The map as lines for a terminal: each area with its searches, pages and rivals, the main one first. */
export function mapLines(p: ProductMap, stale: boolean, now = Date.now()): string[] {
  const lines = [`${bold(p.oneLine || 'What the site offers')}  ${dim(`mapped ${p.agent ? `by ${p.agent} ` : ''}${ago(p.at, now)}`)}`];
  if (p.audience) lines.push(dim(`For ${p.audience}`));
  if (stale) lines.push(yellow('This map is over two months old. Read the site again and save a new one.'));
  for (const [i, x] of p.areas.entries()) {
    lines.push('', `${bold(x.name)}${i === 0 ? dim('  main') : ''}`);
    if (x.searches.length) lines.push(`  Searches  ${x.searches.join(', ')}`);
    lines.push(`  Pages     ${x.pages.length ? x.pages.join(', ') : dim('none listed')}`);
    lines.push(`  Rivals    ${x.rivals.length ? x.rivals.map((v) => `${v.name} ${dim(v.url)}`).join(', ') : dim('none listed')}`);
  }
  if (p.unique.length) lines.push('', `${bold('Only this site')}  ${p.unique.join(', ')}`);
  return lines;
}

async function productMap(a: Args, link: () => SiteLink): Promise<void> {
  if (has(a, 'help') || has(a, 'h')) return void say(MAP_HELP);
  const what = a._[1];
  if (what && what !== 'save') throw new CliError(`Unknown: ranktape grow map ${what}. See: ranktape grow map --help`);
  if (what === 'save') {
    const data = readInput(a, 'Give the map with --file <path>. See: ranktape grow map --help');
    if (!data || typeof data !== 'object' || Array.isArray(data)) throw new CliError('The map is one JSON object with "areas" in it. See: ranktape grow map --help');
    const agent = flag(a, 'agent') ?? fromEnv('AGENT');
    const r = await call<{ saved: ProductMap }>(link(), 'PUT', '/grow/profile', agent && !('agent' in data) ? { ...data, agent } : data);
    if (out(a, r)) return;
    const areas = r.saved.areas;
    const rivals = areas.reduce((n, x) => n + x.rivals.length, 0);
    say(`${green('Saved.')} ${areas.length} ${areas.length === 1 ? 'area' : 'areas'} and ${rivals} ${rivals === 1 ? 'rival' : 'rivals'}: ${areas.map((x) => x.name).join(', ')}.`);
    say(dim('Their rivals are being looked at now, and the next test and run use the map: ranktape grow rivals, ranktape run'));
    return;
  }
  const r = await call<{ profile: ProductMap | null; stale?: boolean; how?: string }>(link(), 'GET', '/grow/profile');
  if (out(a, r)) return;
  if (!r.profile) {
    say(bold('Nobody has mapped what the site offers yet.'));
    if (r.how) say(r.how);
    say(`\nThen: ranktape grow map save --file map.json   ${dim('(its shape: ranktape grow map --help)')}`);
    return;
  }
  for (const line of mapLines(r.profile, Boolean(r.stale))) say(line);
}

// ---- jobs ----------------------------------------------------------------------------------------

async function tasks(a: Args, link: SiteLink): Promise<void> {
  const r = await call<{ rules: string[]; kit: Record<string, string>; tasks: Array<{ id: string; title: string; how: string; where?: string; links?: Array<{ label: string; href: string }>; words?: string }> }>(link, 'GET', '/grow/traffic/tasks');
  if (out(a, r)) return;
  if (!r.tasks.length) return void say('Nothing has been handed to you. The owner hands over jobs on the Traffic page.');
  say(bold('The rules'));
  for (const x of r.rules) say(`  ${x}`);
  say(`\n${bold('The product')}`);
  for (const [k, v] of Object.entries(r.kit)) if (v) say(`  ${k.replace('_', ' ')}: ${v}`);
  say(`\n${bold('The jobs')}`);
  for (const t of r.tasks) {
    say(`\n${bold(t.title)}  ${dim(t.id)}`);
    say(`  ${t.how}`);
    if (t.where) say(`  ${t.where}`);
    for (const l of t.links ?? []) say(`  ${l.label}: ${l.href}`);
    if (t.words) say(dim(`  Words to start from: ${t.words}`));
  }
}

async function finish(a: Args, link: SiteLink, state: 'done' | 'skip'): Promise<void> {
  const id = a._[1];
  if (!id) throw new CliError(`Say which one: ranktape grow ${state === 'done' ? 'done' : 'skip'} <id>. The ids are in: ranktape grow tasks`);
  const r = await call<{ ok: true; link?: { url: string; live?: boolean; named?: boolean } }>(link, 'POST', '/grow/traffic/item', { id, state, proof: flag(a, 'proof') });
  if (out(a, r)) return;
  if (!r.link) return void say(state === 'done' ? 'Marked done.' : 'Skipped.');
  if (r.link.live) return void say(green(`Marked done. The link is on that page, and it points to this site. ${r.link.url}`));
  say(yellow(`Marked done, but ${r.link.named ? 'that page names this site without a link to it' : "I can't see this site on that page yet"}. RankTape keeps checking it. ${r.link.url}`));
}

export async function growCommand(a: Args): Promise<void> {
  const sub = a._[0];
  const link = () => needLink(flag(a, 'site'));
  if (!sub || sub === 'help' || ((has(a, 'help') || has(a, 'h')) && sub !== 'feed' && sub !== 'map')) return void say(GROW_HELP);
  switch (sub) {
    case 'plan':
      return plan(a, link());
    case 'pages':
      return pages(a, link());
    case 'page':
      return page(a, link());
    case 'searches':
      return searches(a, link());
    case 'outside':
      return outside(a, link());
    case 'research':
      return research(a, link());
    case 'keywords':
      return keywords(a, link());
    case 'brief':
      return brief(a, link());
    case 'cite':
      return cite(a, link());
    case 'track':
      return track(a, link());
    case 'feed':
      return feed(a, link);
    case 'ai':
      return logAi(a, link());
    case 'checkout':
      return checkout(a, link());
    case 'rivals':
      return rivals(a, link());
    case 'map':
      return productMap(a, link);
    case 'gaps':
      return gaps(a, link());
    case 'rankings':
      return rankings(a, link());
    case 'tasks':
      return tasks(a, link());
    case 'done':
      return finish(a, link(), 'done');
    case 'skip':
      return finish(a, link(), 'skip');
    default:
      throw new CliError(`Unknown: ranktape grow ${sub}. See: ranktape grow help`);
  }
}
