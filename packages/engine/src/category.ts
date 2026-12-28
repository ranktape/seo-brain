import { leftoversIn } from './leftovers';
import type { Suggester } from './suggest';
import { STOP } from './text';
import type { PageFacts, SiteContext } from './types';

/**
 * What kind of thing is this site? "Form builder", "clipboard manager", "website analytics": the words someone would
 * type who had never heard of the name. Everything about real searches and rivals builds on this one answer, so it is
 * better to say nothing than to say something wrong.
 *
 * Four rules, learned on real sites (category.test.ts keeps them):
 *  - A site says what it is in its title, its headline and its description. Words deep in the page are examples,
 *    customers and menus. An invoice tool that shows "best note app" in a sample table is not a note app.
 *  - The words before the kind of thing matter, and praise doesn't: "a powerful, privacy-first photo editor" is a photo editor.
 *  - What comes after "with" or "for" is what it has or who it serves: "form builder with AI automation" is a form builder.
 *  - Somebody has to type it. When search boxes can be asked, a guess nobody types loses to one that people do.
 */

/** Words that name a kind of thing. */
export const KIND = new RegExp(
  `^(?:${[
    // software
    'apps?|applications?|software|tools?|toolkits?|platforms?|systems?|suites?|kits?|services?|plugins?|extensions?|add-ons?|apis?|sdks?|frameworks?|library|libraries|boilerplates?|starters?|templates?|themes?',
    'managers?|builders?|generators?|makers?|creators?|editors?|designers?|trackers?|monitors?|checkers?|testers?|scanners?|finders?|planners?|schedulers?|organizers?|calculators?|converters?|compressors?|optimizers?|removers?|recorders?|players?|readers?|viewers?|writers?|translators?|transcribers?|summarizers?|scrapers?|crawlers?|validators?|detectors?|launchers?|downloaders?|uploaders?',
    'analytics|crm|cms|erp|dashboards?|browsers?|keyboards?|wallets?|engines?|bots?|chatbots?|assistants?|agents?|copilots?|clients?|databases?|calendars?|notetakers?|whiteboards?|spreadsheets?|marketplaces?|exchanges?|directory|directories|helpdesks?',
    // what is done for you
    'hosting|monitoring|tracking|scheduling|invoicing|accounting|bookkeeping|marketing|automation|testing|training|coaching|consulting|photography|insurance|delivery|rentals?|repairs?|cleaning|catering|tuition|tutoring',
    // places and people
    'agency|agencies|studios?|stores?|shops?|clinics?|restaurants?|cafes?|salons?|gyms?|schools?|courses?|bootcamps?|communit(?:y|ies)|newsletters?|podcasts?|magazines?|blogs?|games?|lawyers?|dentists?|plumbers?|electricians?|photographers?|consultants?',
  ].join('|')})$`,
);
/** Kinds so wide that a platform in front of them says nothing: a "web app" could be anything, "web hosting" could not. */
const WIDE = /^(apps?|applications?|software|tools?|toolkits?|platforms?|systems?|suites?|kits?|services?)$/;
const PLATFORM = /^(mac|macos|windows|linux|ios|android|iphone|ipad|web|website|site|mobile|desktop|cloud|saas)$/;

/** Praise and size. True or not, nobody searches for it, and it never says what the thing is. */
export const PRAISE = new RegExp(
  `^(?:${[
    'best|top|free|new|ultimate|simple|powerful|modern|smart|easy|fast|beautiful|leading|trusted|favou?rite|great|good|better|perfect|official|online|open|source|open-source|real|full|native|tiny|small|big|little|lightweight|privacy|private|secure|professional|convenient|advanced|complete|effortless|intuitive|affordable|customi[sz]able|scalable|reliable|robust|instant|collaborative|virtual|popular|amazing|awesome|premium|unlimited|responsive|flexible|minimal|clean|elegant|friendly|honest|last|next|own|other|different|single|unified|dedicated|purpose-built|unsupported|following|pro|rated|no-code|low-code|cookieless|codeless|seamless',
    'easiest|fastest|simplest|smartest|cheapest|greatest|latest|newest|largest|biggest|quickest|safest|cleanest|finest',
    'all|one|first|only|every|any|each|multiple|many|more|two|three|ten|our|your|my|the',
  ].join('|')})$|^(?:easiest|easy|fastest|simplest|simple|best|top|highest|world|award|all)-|-(?:first|friendly|based|ready|powered|driven|focused|native|grade|quality|class|built|in-one|free|rated|winning|leading)$`,
);
/** Fine in a sentence, useless as part of a name for what you are. */
const VAGUE = /^(things?|stuff|everything|anything|something|ways?|people|world|works?|right|days?|today|now|minutes?|seconds?|hours?|much|pretty|lot|lots|help|start|started|welcome|home|page|login|pricing|features?)$/;
/** "Create newsletters", "sell courses": what you can do with it, not what it is. */
const DOING =
  /^(send|get|make|create|build|start|try|grow|turn|save|find|manage|run|launch|stop|keep|meet|join|see|do|go|let|take|give|bring|use|write|sell|buy|learn|discover|automate|connect|share|organi[sz]e|copy|paste|never|always|finally|plan|publish|collect|choose|pick|explore|browse|download|install|add|import|export|edit|convert|compress|design|review|compare|earn|host|offer|replace|measure|understand|deliver|reach|drive|capture|handle|power|put|automat(?:e|es)|scale)$/;
/** Doing words that are also things, when "the" or praise stands in front: "the open-source design platform". */
const ALSO_A_THING = /^(design|review|plan|host|copy|share|export|import|download|capture|exchange)$/;
const POINTS = /^(a|an|the|your|our|this)$/;
/** "The most connected platform": whatever comes next is praise too. */
const MORE_SO = /^(most|more|very|really|highly|truly|fully|super|ultra)$/;
/** What follows is a part, a user or a place, not the thing itself. */
const BELONGS = /^(with|without|for|by|using|via|like|than|from|into|inside|in|on|across|through|over|behind)$/;
/** Numbers glued to words are counters on the page ("answered63"), unless they are words of their own. */
const NUMBERED = /^(3d|2d|b2b|b2c|d2c|web3|mp3|mp4|e2e|k8s)$/;
/** Companies whose own products carry a kind in the name: "Google Analytics" is theirs, not what you are. */
export const COMPANY = /^(google|microsoft|apple|adobe|amazon|meta|facebook|twitter|linkedin|openai)$/;

/** One of them. Short names that only end in s (CMS, LMS, DNS, POS) are names, and so are Postgres and Kubernetes. */
const one = (w: string) => (/ies$/.test(w) ? `${w.slice(0, -3)}y` : w.length <= 3 || /(ss|us|is|analytics|saas|macos|js|sales|news|postgres|kubernetes|canvas|atlas)$/.test(w) ? w : w.replace(/s$/, ''));
const escape = (s: string) => s.replace(/[.*+?^${}()|[\]\\]/g, '\\$&');

/** Words and the breaks between them. A phrase never crosses a break. */
function tokens(text: string): string[] {
  return text.toLowerCase().match(/[\p{L}\p{N}][\p{L}\p{N}'’+#-]*|[.,;:!?()|/–—\n·•&]/gu)?.map((t) => t.replace(/['’]s$/, '').replace(/-+$/, '')) ?? [];
}
const isBreak = (t: string | undefined) => !t || /^[^\p{L}\p{N}]/u.test(t);

interface Guess {
  text: string;
  score: number;
  /** said outright in the title, the headline, the description or the line under the headline: not in a list, not after "with" */
  strong: boolean;
  /** "google analytics alternative": true, but only used when the site doesn't also say what it is */
  alternative: boolean;
  /** a phrase the site leads with, without a word for the kind of thing */
  lead: boolean;
}

/** Everything the site might be calling itself, the likeliest first. */
/** A title or description its builder wrote ("Lovable App") says who made the tool, not what the site is. */
const ownWords = (text: string) => (leftoversIn({ title: text, description: text, picture: '', icon: '' }).length ? '' : text);

export function categoryGuesses(home: PageFacts, pages: PageFacts[], brandC: string): Guess[] {
  // The name comes out first, so that Photopea's "photo editor" isn't mistaken for a piece of the name.
  const letters = [...brandC].map(escape);
  const nameRe = letters.length >= 3 ? new RegExp(`(?<![\\p{L}\\p{N}])${letters.join("[\\s.'’-]*")}(?:['’]s)?(?![\\p{L}\\p{N}])`, 'giu') : null;
  const bare = (t: string) => (nameRe ? t.replace(nameRe, ' | ') : t).replace(/\s-\s/g, ' | ');

  const found = new Map<string, Guess & { from: Map<string, number> }>();
  const pairs = new Map<string, number>();
  const put = (text: string, place: string, weight: number, strong: boolean, alternative = false) => {
    if (weight <= 0) return;
    const g = found.get(text) ?? { text, score: 0, strong: false, alternative, lead: false, from: new Map<string, number>() };
    // Said ten times in one place is still one place saying it.
    const had = g.from.get(place) ?? 0;
    if (weight > had) {
      g.score += weight - had;
      g.from.set(place, weight);
    }
    g.strong ||= strong;
    found.set(text, g);
  };

  const consider = (raw: string, place: string, weight: number, strong: boolean) => {
    const t = tokens(bare(raw));
    let part = false;
    // "Presentation maker & website builder": of two things in one title, the first is what they lead with.
    let said = 0;
    for (let i = 0; i < t.length; i++) {
      const head = t[i]!;
      if (/^[.!?:|–—\n()]$/.test(head)) part = false;
      else if (BELONGS.test(head)) part = true;
      if (i > 0 && !isBreak(t[i - 1]) && !isBreak(head)) pairs.set(`${one(t[i - 1]!)} ${one(head)}`, (pairs.get(`${one(t[i - 1]!)} ${one(head)}`) ?? 0) + 1);
      if (/^alternatives?$/.test(head)) {
        // "Google Analytics alternative", and "the alternative to Google Analytics".
        const before = run(t, i - 1, () => true);
        const after: string[] = [];
        if (t[i + 1] === 'to') for (let j = i + 2; j < t.length && after.length < 3 && !isBreak(t[j]) && !STOP.has(t[j]!); j++) after.push(t[j]!);
        const other = before.length ? before : after;
        if (other.length) put(`${other.join(' ')} alternative`, place, weight, strong, true);
        continue;
      }
      if (!KIND.test(head)) continue;
      // In "the invoice app for software companies" and "analytics dashboard", the first word only describes the second.
      if (KIND.test(t[i + 1] ?? '') && !DOING.test(t[i + 1]!)) continue;
      const words = run(t, i - 1, (w, first) => !(first && PLATFORM.test(w) && WIDE.test(head)) && !(COMPANY.test(w) && !/^(plugin|extension|add-on)s?$/.test(head)));
      // "Plan, build, and review software": a list of things to do, not a kind of software.
      const from = i - words.length;
      if (words.length && /^(and|or|&|,)$/.test(t[from - 1] ?? '') && t.slice(Math.max(0, from - 7), from).some((w) => DOING.test(w))) continue;
      // The product's own rival or host: "than Google Analytics".
      if (!words.length || COMPANY.test(t[from - 1] ?? '')) continue;
      if (words.every((w) => WIDE.test(w))) continue;
      const kind = one(head);
      // One of a row of things ("testimonials, case studies, NPS, and brand monitoring") says less than the one thing it is.
      const before = t.slice(Math.max(0, from - 9), from);
      const sentence = before.slice(before.map((x) => /^[.!?:|\n]$/.test(x)).lastIndexOf(true) + 1);
      // "Simple, cookieless website analytics" is one thing with praise in front, not a row.
      const listed = /^(and|or|,|&)$/.test(sentence.at(-1) ?? '') && sentence.includes(',') && !(sentence.at(-1) === ',' && PRAISE.test(sentence.at(-2) ?? ''));
      const w = weight * (part ? 0.4 : 1) * (listed ? 0.6 : 1) * (said++ && place === 'title' ? 0.7 : 1);
      for (let n = 1; n <= words.length; n++) {
        const mods = words.slice(-n).map(one);
        if (!mods.some((m) => m.length > 1)) continue;
        put([...mods, kind].join(' '), place, w, strong && !part && !listed);
      }
      // "SEO, AI search and analytics tool" is three tools. The word for the thing stands once, at the end.
      if (!WIDE.test(head)) continue;
      for (let at = from - 1, joined = /^(and|or|&)$/.test(t[at] ?? ''); joined && at > 0 && /^(and|or|&|,)$/.test(t[at] ?? ''); ) {
        const end = t[at - 1] === ',' ? at - 2 : at - 1;
        const other = run(t, end, (x, first) => !(first && PLATFORM.test(x)) && !COMPANY.test(x));
        const start = end - other.length;
        // It has to be the whole piece: what stands between two commas, or from the start of the line.
        if (!other.length || !(start < 0 || isBreak(t[start]) || /^(and|or)$/.test(t[start]!) || POINTS.test(t[start]!) || PRAISE.test(t[start]!))) break;
        put([...other.map(one), kind].join(' '), place, w * 0.9, strong && !part);
        at = start;
      }
    }
  };

  consider(ownWords(home.title), 'title', 9, true);
  consider(home.h1.join('. '), 'h1', 5, true);
  consider(ownWords(home.description), 'description', 4, true);
  consider(home.subhead, 'subhead', 3, true);
  if (home.ogTitle !== home.title) consider(ownWords(home.ogTitle ?? ''), 'og', 3, true);
  for (const item of home.jsonLd) {
    const cat = item.data.applicationCategory;
    // "BusinessApplication" and "DeveloperTools" are drawers in an app store, not something anyone types. "Clipboard manager" is.
    if (typeof cat === 'string' && /\s/.test(cat.trim())) consider(cat, 'data', 3, true);
    if (typeof item.data.description === 'string' && !/Article|Posting|Page|Product/.test(item.type)) consider(item.data.description, 'data', 3, true);
  }
  consider(home.headings.filter((h) => h.level === 2).map((h) => h.text).join('. '), 'headings', 1.5, false);
  consider(home.text.slice(0, 6000), 'body', 0.5, false);
  for (const [i, p] of pages.entries()) {
    if (p === home || /\/(blog|guides?|docs?|templates?|learn|articles?|news|resources|help|posts?|customers?|discover|changelog)(\/|$)/i.test(p.url)) continue;
    consider(ownWords(p.title), `page ${i}`, 1, false);
    consider(p.h1.join('. '), `page ${i}`, 1, false);
    consider(ownWords(p.description), `page ${i}`, 0.5, false);
  }

  // Of "media tool" and "social media tool", the longer one is meant when its first pair of words also lives without the kind.
  // Said outright in one of the four places, or repeated widely elsewhere. Anything less is a mention.
  // "AI agent" and "AI tool" are on every page these days, so those two words alone need to be said outright.
  const all = [...found.values()].filter((g) => (g.strong ? g.score >= 2.5 : g.score >= 3.5 && !/^ai \S+$/.test(g.text)));
  const kept = all.filter((g) => {
    const around = all.filter((o) => o.text !== g.text && o.text.endsWith(` ${g.text}`) && o.alternative === g.alternative).sort((a, b) => b.score - a.score || a.text.length - b.text.length);
    const longer = around[0];
    if (!longer) return true;
    // "Website monitoring service" in the title, "uptime monitoring service" in the headline: never just a "monitoring service".
    if (around.filter((o) => o.text.split(' ').length === g.text.split(' ').length + 1).reduce((a, o) => a + o.score, 0) >= g.score * 0.8 && around.length > 1) return false;
    if (longer.score < g.score * 0.5) return true;
    const [a, b] = longer.text.split(' ');
    const extra = longer.text.slice(0, -g.text.length - 1);
    return !(extra.split(' ').length === 1 && ((pairs.get(`${a} ${b}`) ?? 0) > longer.from.size || longer.score >= g.score));
  });
  // Longest first among equals: "product development system" before "development system".
  kept.sort((a, b) => Number(a.alternative) - Number(b.alternative) || b.score - a.score || b.text.length - a.text.length);
  // A site that only says what it replaces is that: "a Google Analytics alternative".
  const plain = kept.filter((g) => !g.alternative && g.strong);
  const ordered = plain.length ? kept.filter((g) => !g.alternative) : [...kept.filter((g) => g.alternative && g.strong), ...kept.filter((g) => !g.alternative)];
  const out: Guess[] = ordered.slice(0, 4);
  for (const text of leads(home, bare)) if (out.length < 6 && !out.some((g) => g.text.includes(text) || text.includes(g.text))) out.push({ text, score: 1, strong: true, alternative: false, lead: true });
  return out;
}

/** The describing words directly in front of position `end`, at most three, stopping at praise, filler and verbs. */
function run(t: string[], end: number, fits: (w: string, first: boolean) => boolean): string[] {
  const out: string[] = [];
  for (let j = end; j >= 0 && out.length < 3; j--) {
    const w = t[j]!;
    const before = t[j - 1] ?? '';
    if (isBreak(w) || STOP.has(w) || PRAISE.test(w) || VAGUE.test(w) || MORE_SO.test(before) || (/\d/.test(w) && !NUMBERED.test(w)) || !fits(w, j === end)) break;
    if (DOING.test(w) || DOING.test(one(w))) {
      if (ALSO_A_THING.test(w) && (POINTS.test(before) || PRAISE.test(before))) out.unshift(w);
      break;
    }
    out.unshift(w);
  }
  return out;
}

/** With no word for the kind of thing anywhere, the two or three words the title and the headline or description share. */
function leads(home: PageFacts, bare: (t: string) => string): string[] {
  const grams = (text: string) => {
    const t = tokens(bare(text));
    const got = new Set<string>();
    for (let i = 0; i < t.length; i++)
      for (const n of [3, 2]) {
        const w = t.slice(i, i + n);
        if (w.length < n || w.some((x) => isBreak(x) || STOP.has(x) || PRAISE.test(x) || VAGUE.test(x) || DOING.test(x) || /^\d/.test(x) || x.length < 3)) continue;
        got.add(w.join(' '));
      }
    return got;
  };
  const places = [...new Set([home.title, home.h1.join('. '), home.description, home.subhead])].map(grams);
  const seen = new Map<string, number>();
  for (const p of places) for (const g of p) seen.set(g, (seen.get(g) ?? 0) + 1);
  return [...seen.entries()].filter(([, n]) => n >= 2).sort((a, b) => b[1] - a[1] || b[0].length - a[0].length).map(([g]) => g).slice(0, 2);
}

/** What else it says outright that it is. "Invoice app for freelance designers" is not a freelance designer. */
export const alsoIs = (guesses: Guess[], category: string): string[] => guesses.filter((g) => !g.lead && g.strong && g.text !== category).map((g) => g.text);

/** The best guess from the pages alone. What the owner told us always wins. Empty when the site doesn't say. */
export function detectCategory(ctx: SiteContext, home: PageFacts | null, pages: PageFacts[], brandC: string): string {
  if (ctx.category) return ctx.category.toLowerCase();
  return home ? (categoryGuesses(home, pages, brandC).find((g) => !g.lead)?.text ?? '') : '';
}

const flat = (s: string) => s.replace(/-/g, ' ');

/**
 * Do people really type it? A search box finishes a phrase that people use, and goes quiet on one they don't, so between
 * two things a site says about itself, the one people type wins unless the site says the other far more plainly.
 * Leads are never picked: with no word for the kind of thing we don't know, and the owner is asked instead.
 */
export async function confirmCategory(guesses: Guess[], suggest: Suggester | null): Promise<string> {
  const named = guesses.filter((g) => !g.lead);
  if (!named.length || !suggest) return named[0]?.text ?? '';
  const worth = await Promise.all(
    named.map(async (g) => {
      const list = await suggest(g.text, 'google');
      // The search box didn't answer: the site's own word stands as it is.
      if (!list) return g.score;
      const typed = list.filter((s) => `${flat(s)} `.startsWith(`${flat(g.text)} `) || flat(s).startsWith(`${flat(g.text)}s`)).length;
      return g.score * (typed >= 3 ? 1 : typed ? 0.6 : 0.3);
    }),
  );
  return named[worth.indexOf(Math.max(...worth))]!.text;
}
