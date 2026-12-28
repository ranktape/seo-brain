import { MIND, type MindChange } from './mind';
import type { News } from './news';
import { CLAIMS, claimOf, counts, type Claim } from './rulebook';
import type { ComingUpdate, GoogleUpdate } from './updates';

/**
 * One week of the brain: what Google is doing, what it and Bing wrote, which of our rules still stand on their page,
 * what we changed our mind about, and the eight things to look at on your own site.
 *
 * It is worked out from what was read, by these rules alone. No AI writes any of it, so it can't make anything up.
 */

export type LookId = 'google' | 'place' | 'named' | 'links' | 'old' | 'made' | 'after' | 'build';

export interface Look {
  id: LookId;
  /** the question, as a person would ask it */
  asks: string;
  /** what to do about it, with nothing connected */
  free: string;
  /** what RankTape adds once the site is connected */
  with: string;
  /** the claims it rests on */
  because: string[];
  /** why it comes first this week, when it does */
  now: string | null;
}

export type GoogleState = 'moving' | 'settling' | 'quiet';

export interface BrainWeek {
  v: 1;
  /** "2026-W52" */
  week: string;
  /** YYYY-MM-DD, the day it was read */
  read: string;
  google: {
    state: GoogleState;
    /** the one rolling out, or the last one that ended */
    update: GoogleUpdate | null;
    /** the first day your numbers after it can be judged: a full week past its end */
    judgeFrom: string | null;
    coming: ComingUpdate | null;
  };
  rules: {
    /** advice that counts today, and the myths beside it */
    counting: number;
    myths: number;
    /** how many were looked for on their page, and what was found */
    read: number;
    found: number;
    unreachable: number;
    gone: Array<{ id: string; says: string; url: string }>;
  };
  /** the last seven days, only what touches most websites */
  news: News[];
  /** the newest that mattered, when this week had none */
  before: News | null;
  /** the last 31 days */
  mind: MindChange[];
  /** the ones this week points at come first */
  looks: Look[];
}

export interface Reading {
  id: string;
  state: 'found' | 'changed' | 'unreachable';
}

const DAY = 86_400_000;
const iso = (t: number) => new Date(t).toISOString().slice(0, 10);
const plus = (day: string, n: number) => iso(Date.parse(`${day}T00:00:00Z`) + n * DAY);

/** The week as the calendar counts it: it starts on Monday, and week 1 holds the year's first Thursday. */
export function weekOf(now: number): string {
  const d = new Date(now);
  const thursday = Date.UTC(d.getUTCFullYear(), d.getUTCMonth(), d.getUTCDate()) + (4 - (d.getUTCDay() || 7)) * DAY;
  const year = new Date(thursday).getUTCFullYear();
  return `${year}-W${String(Math.ceil(((thursday - Date.UTC(year, 0, 1)) / DAY + 1) / 7)).padStart(2, '0')}`;
}

const MONTHS = ['January', 'February', 'March', 'April', 'May', 'June', 'July', 'August', 'September', 'October', 'November', 'December'];
/** "2026-12-18" → "18 December" */
export const dayName = (day: string): string => `${Number(day.slice(8, 10))} ${MONTHS[Number(day.slice(5, 7)) - 1]}`;

const LOOKS: Array<Omit<Look, 'now'>> = [
  {
    id: 'google',
    asks: 'Did Google move, or did you?',
    free: "Compare your clicks with the week before. If one of Google's updates is running, write the numbers down and wait.",
    with: "Your clicks beside Google's own dates, and the reasons behind every rise and drop.",
    because: ['g-update-notice', 'g-update-wait', 'g-update-no-quick-fix'],
  },
  {
    id: 'place',
    asks: 'Where do you stand on Google now?',
    free: 'In Search Console, sort by position. The searches from 4 to 15 are the ones a better page can lift.',
    with: 'Every search as a ball on the stairs to first place, and who stands above you.',
    because: ['g-gsc-clicks', 'g-rank-by-use'],
  },
  {
    id: 'named',
    asks: 'Do the AI apps name you?',
    free: 'Ask ChatGPT and Gemini the three questions your buyers ask. Write down who is named, and which pages they link.',
    with: 'The same questions asked for you, who is named instead, and the pages to be on.',
    because: ['s-ai-weeks', 's-ai-named-by-others', 's-ai-own-results'],
  },
  {
    id: 'links',
    asks: 'Is your domain getting stronger?',
    free: 'Run `ranktape domain <site>`: your place among all websites, and who makes it strong. Then ask one website that links to a rival and not to you.',
    with: 'Your place among all websites, who makes it strong, and where the next link would bring you.',
    because: ['g-pagerank-now', 'g-rank-pages', 'g-no-bought-links'],
  },
  {
    id: 'old',
    asks: 'Which pages went out of date?',
    free: 'Open the five pages that bring the most visits. Is each price, picture and step still true?',
    with: 'The pages losing clicks that still show an old year or an old date.',
    because: ['g-hc-no-fake-dates', 'g-lastmod', 'stanford-updated'],
  },
  {
    id: 'made',
    asks: 'Are your pages copies of each other?',
    free: 'Run `ranktape made <site>`: it finds pages that are one page with a word swapped.',
    with: 'The same, read again each week, with the visits each copy really brings.',
    because: ['g-no-mass-ai-pages', 'g-no-doorways', 'g-ai-pages-not-quality'],
  },
  {
    id: 'after',
    asks: 'What do people do after the click?',
    free: 'Watch one person who has never seen your site look for your price. Say nothing.',
    with: 'The page where people from Google and AI leave, what they press that does nothing, and which of them pay.',
    because: ['nng-ten-seconds', 'g-people-first'],
  },
  {
    id: 'build',
    asks: 'What should you build next?',
    free: "Type your best searches into Google. Where three of the first ten results are tools people use on the page, make one small tool, not another article. Then run `ranktape tool <its address>`.",
    with: "The tools and templates your own searches ask for, each held against Google's first page, with the whole request for your AI.",
    because: ['g-tools-are-content', 's-ai-no-tool', 'g-no-many-sites'],
  },
];

/** "improving how our systems evaluate content, including freshness, …" says which look it touches. */
const TOUCHES: Array<[LookId, RegExp, string]> = [
  ['old', /fresh|up[- ]to[- ]date|outdated/i, 'fresh pages'],
  ['named', /longer|complex question|conversation/i, 'longer questions'],
  ['links', /\blinks?\b/i, 'links'],
  ['made', /spam|scaled|low[- ]quality/i, 'pages made in bulk'],
];

function ordered(google: BrainWeek['google'], news: News[], updates: GoogleUpdate[], read: string): Look[] {
  const now = new Map<LookId, string>();
  const { update, coming, state } = google;
  if (state === 'moving' && update) now.set('google', `The ${update.name} is rolling out. Write your numbers down, and change nothing because of a drop yet.`);
  if (state === 'settling' && update) now.set('google', `The ${update.name} ended on ${dayName(update.end!)}. Judge your numbers from ${dayName(google.judgeFrom!)}, not before.`);
  if (coming?.about) {
    for (const [id, re, what] of TOUCHES) if (re.test(coming.about) && !now.has(id)) now.set(id, `Google named ${what} when it announced the ${coming.name}.`);
  }
  // A full week after a big update is the first honest moment to look at places again.
  if (state === 'quiet' && update?.end && /core/i.test(update.name) && google.judgeFrom! >= plus(read, -13)) {
    now.set('place', `The ${update.name} ended on ${dayName(update.end)}. A full week has passed, so your places can be judged now.`);
  }
  const spam = updates.find((u) => /spam/i.test(u.name) && u.end && u.end >= plus(read, -31) && u.end <= read);
  // "December 2022 link spam update": that one was about links, not pages.
  const about: LookId = spam && /link/i.test(spam.name) ? 'links' : 'made';
  if (spam && !now.has(about)) now.set(about, `Google's ${spam.name} ended on ${dayName(spam.end!)}.`);
  if (news.some((n) => n.topic === 'ai') && !now.has('named')) now.set('named', 'Google or Bing changed what they say about AI answers this week.');
  const looks = LOOKS.map((l): Look => ({ ...l, now: now.get(l.id) ?? null }));
  return [...looks.filter((l) => l.now), ...looks.filter((l) => !l.now)];
}

export function brainWeek(input: {
  now: number;
  updates: GoogleUpdate[];
  coming: ComingUpdate[];
  news: News[];
  readings: Reading[];
  claims?: Claim[];
  mind?: MindChange[];
}): BrainWeek {
  const { now, updates, coming, claims = CLAIMS, mind = MIND } = input;
  const read = iso(now);
  const started = updates.filter((u) => u.start <= read);
  const moving = started.find((u) => u.end === null || u.end > read) ?? null;
  const last = [...started].filter((u) => u.end).sort((a, b) => b.end!.localeCompare(a.end!))[0] ?? null;
  // Judge a full week after the last update that ended, and never while one is running.
  const judgeFrom = moving || !last ? null : plus(last.end!, 7);
  const google: BrainWeek['google'] = {
    state: moving ? 'moving' : judgeFrom && judgeFrom > read ? 'settling' : 'quiet',
    update: moving ?? last,
    judgeFrom,
    coming: coming[0] ?? null,
  };
  const state = new Map(input.readings.map((r) => [r.id, r.state]));
  const known = claims.filter((c) => state.has(c.id));
  const newest = [...input.news].filter((n) => n.forMost && n.date <= read).sort((a, b) => b.date.localeCompare(a.date));
  const news = newest.filter((n) => n.date > plus(read, -7)).slice(0, 6);
  return {
    v: 1,
    week: weekOf(now),
    read,
    google,
    rules: {
      counting: claims.filter((c) => counts(c, read) && state.get(c.id) !== 'changed').length,
      myths: claims.filter((c) => c.grade === 'D').length,
      read: known.length,
      found: known.filter((c) => state.get(c.id) === 'found').length,
      unreachable: known.filter((c) => state.get(c.id) === 'unreachable').length,
      gone: known.filter((c) => state.get(c.id) === 'changed').map((c) => ({ id: c.id, says: c.says, url: c.source.url })),
    },
    news,
    before: news.length ? null : (newest[0] ?? null),
    mind: mind.filter((m) => m.date <= read && m.date > plus(read, -31)),
    looks: ordered(google, news, started, read),
  };
}

/** Who says so: each name, or each number after it, is a link to the page that says it. */
export function cite(ids: string[]): string {
  const by = new Map<string, Claim[]>();
  for (const c of ids.map((id) => claimOf(id))) if (c) by.set(c.source.publisher, [...(by.get(c.source.publisher) ?? []), c]);
  const link = (text: string, c: Claim) => `[${text}](${c.source.url} "${c.says.replace(/"/g, "'")}")`;
  return [...by].map(([who, cs]) => (cs.length === 1 ? link(who, cs[0]!) : `${who} (${cs.map((c, i) => link(String(i + 1), c)).join(', ')})`)).join(', ');
}

/** What Google is doing, in one or two sentences. */
export function googleLine(g: BrainWeek['google']): string {
  if (!g.update) return "We couldn't read Google's status page this week.";
  if (g.state === 'moving') return `Google is changing its ranking right now: the ${g.update.name} started on ${dayName(g.update.start)}. Don't judge a rise or a drop until a week after it ends.`;
  const ended = `The ${g.update.name} ended on ${dayName(g.update.end!)}.`;
  return g.state === 'settling' ? `${ended} Judge your numbers from ${dayName(g.judgeFrom!)}: Google asks for a full week.` : `Google is quiet. ${ended}`;
}

/** The week as a page, for people and for agents. `rules` is where the whole rulebook can be read, when it lies beside the page. */
export function weekPage(w: BrainWeek, opts: { rules?: string } = {}): string {
  const [year, week] = [w.week.slice(0, 4), Number(w.week.slice(6))];
  const out = [`# Week ${week} of ${year}`, '', `Read on ${dayName(w.read)} ${w.read.slice(0, 4)}. Worked out by code from the pages it links to. No AI wrote it.`, '', '## Google', '', googleLine(w.google)];
  const c = w.google.coming;
  if (c) out.push('', `**Coming: the ${c.name}.** Google said so on ${dayName(c.said)}.${c.about ? ` In its words, it focuses on "${c.about}".` : ''} [Google's note](${c.url})`);
  out.push('', '## Look at these on your own site', '');
  w.looks.forEach((l, i) => {
    out.push(`${i + 1}. **${l.asks}** ${l.now ?? ''}`.trimEnd(), `   - ${l.free}`, `   - With RankTape: ${l.with.charAt(0).toLowerCase()}${l.with.slice(1)}`, `   - Why: ${cite(l.because)}`);
  });
  if (w.mind.length) {
    out.push('', '## What we changed our mind about', '');
    for (const m of w.mind) out.push(`- **${dayName(m.date)}**`, `  - We said: ${m.was}`, `  - Now: ${m.now}`, `  - Because: ${cite(m.because)}`);
  }
  out.push('', '## What Google and Bing wrote', '');
  const line = (n: News) => `- ${dayName(n.date)}, ${n.from}: [${n.title.replace(/[[\]]/g, '')}](${n.url}). ${n.says}`;
  if (w.news.length) out.push(...w.news.map(line));
  else out.push('Nothing this week that touches most websites.', ...(w.before ? ['The last one that did:', '', line(w.before)] : []));
  const r = w.rules;
  out.push('', '## The rules', '', `${r.counting} rules count today, and ${r.myths} myths are kept beside them so they are never repeated.`);
  if (r.read) out.push(`We opened the page behind each one again and looked for the exact words: ${r.found} of ${r.read} are still there.${r.unreachable ? ` For ${r.unreachable}, the page didn't open this time, so nothing changed.` : ''}`);
  if (r.gone.length) out.push('', 'Switched off, because their page no longer says it:', '', ...r.gone.map((g) => `- ${g.says} ([page](${g.url}))`));
  if (opts.rules) out.push('', `[Every rule, with its sentence and its page](${opts.rules})`);
  return `${out.join('\n')}\n`;
}
