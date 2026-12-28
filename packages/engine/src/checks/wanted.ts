import type { Check } from '../types';
import { make, plural, some, type Ctx } from './ctx';
import { KIND } from '../category';
import { STOP, words } from '../text';

/** Do your pages use the words people actually search? */
export function wantedChecks(c: Ctx): Check[] {
  const { crawl, keywords, category, places, brand } = c;
  const out: Check[] = [];
  const add = (id: string, weight: number, status: Check['status'], title: string, why: string, extra: Parameters<typeof make>[6] = {}) => out.push(make('wanted', id, weight, status, title, why, extra));
  const home = crawl.home;
  if (!home) return out;

  // Say what you are, where it counts
  if (/\balternatives?$/.test(category)) {
    // "DocSend alternative" is what one page of theirs is about, not what they are.
    add('category-words', 5, 'unknown', 'We could not tell what category you are in', `We only read "${category}". Tell us in one line: run \`ranktape init\`, or set "category" in ranktape.json.`);
  } else if (category) {
    // "Newsletter software" and "newsletter platform" are one idea; so are "form builder" and "create beautiful forms".
    const every = words(category).filter((w) => !STOP.has(w));
    const telling = every.filter((w) => !KIND.test(w));
    const stem = (w: string) => w.replace(/(ing|es|s|e)$/, '');
    const says = (text: string) => {
      const there = new Set(words(text).map(stem));
      const need = telling.length ? telling : every;
      return need.filter((w) => there.has(stem(w))).length >= need.length / 2;
    };
    // A fault only when the owner told us what they are. From our own guess it is a thought, and never counts.
    const told: Check['status'] = c.context.category ? 'warn' : 'info';
    const inTitle = says(home.title);
    const inH1 = says(home.h1.join(' '));
    // A headline can be a promise, as long as the line right under it says plainly what you are.
    const inSub = says(home.subhead);
    if (inTitle && inH1) {
      add('category-words', 5, 'pass', `Your title and main heading both say "${category}"`, 'Someone who has never heard of you can find you by what you do.');
    } else if (inTitle && inSub) {
      add('category-words', 5, 'pass', `Your title and the line under your heading say "${category}"`, 'Your headline can make a promise, because the next line says plainly what you are.', { evidence: [{ url: home.finalUrl, saw: `Title: ${home.title}\nUnder the heading: ${home.subhead}` }] });
    } else if (inTitle || inH1) {
      add('category-words', 5, told, `Only your ${inTitle ? 'title' : 'main heading'} says "${category}"`, 'A clever line can win attention, but what you are needs to be in both places: people search for the plain words.', {
        evidence: [{ url: home.finalUrl, saw: `Title: ${home.title}\nMain heading: ${home.h1[0] ?? 'none'}` }],
        // When the first lines only hint at the category, the "five seconds" check already asks for this same change.
        fix: inTitle && c.human.whatItIs.partial ? undefined : { what: `Use "${category}" in ${inTitle ? 'the main heading, or the line right under it' : 'the title'}`, how: `${inTitle ? 'Keep your headline if you love it, and put the plain words in the line under it.' : `Edit ${places.head}.`} Only the words change, not the design.`, effort: 'minutes', speed: 'days', who: 'agent', impact: 3 },
      });
    } else {
      add('category-words', 5, told, `Your title and heading don't say "${category}"`, 'That is what we take you for, from the rest of your page. People who don\'t know your name search for words like these.', {
        evidence: [{ url: home.finalUrl, saw: `Title: ${home.title}\nMain heading: ${home.h1[0] ?? 'none'}` }],
        fix: { what: `Put "${category}" in the title and main heading`, how: `Example title: "${brand.name}: ${category}". Edit ${places.head}. Only the words change, not the design. If that isn't the right category, set it in ranktape.json and run the test again.`, effort: 'minutes', speed: 'days', who: 'agent', impact: 3 },
      });
    }
  } else {
    add('category-words', 5, 'unknown', 'We could not tell what category you are in', 'Run `ranktape init` and tell us in one line, or set "category" in ranktape.json.');
  }

  if (!keywords.keywords.length) {
    add('coverage', 5, 'unknown', 'Real searches not checked', 'Search-box checks were skipped or did not answer, so we have no real phrases to compare your pages with.');
    return out;
  }

  // Real searches, real pages
  const relevant = keywords.keywords.filter((k) => k.intent !== 'brand' && k.fit >= 0.6);
  const covered = relevant.filter((k) => k.page);
  const share = relevant.length ? covered.length / relevant.length : 0;
  // What only you do comes before what everybody wants: the page you can win, not the most typed.
  const missing = relevant.filter((k) => !k.page).sort((a, b) => Number(b.reach === 'specialty') - Number(a.reach === 'specialty') || b.demand - a.demand);
  if (relevant.length) {
    const status = share >= 0.6 ? 'pass' : 'info';
    add('coverage', 5, status, `You have a page for ${covered.length} of ${relevant.length} real searches that fit you`, 'These are phrases people really type into Google, Bing and DuckDuckGo. We looked for each one in your titles and headings. We show you which are popular relative to each other, not how many people search: that needs a paid data source.', {
      evidence: missing.slice(0, 8).map((k) => ({ saw: `"${k.text}" → no page yet, suggest ${k.suggestPage}` })),
      fix: missing.length ? { what: `Build the top missing pages first: ${some([...new Set(missing.map((k) => k.suggestPage))].slice(0, 3), 3)}`, how: `Create them in ${places.newPage}, using your existing page template so the design doesn't change. Each page answers one search in full, with real details. Don't publish thin pages: three good ones beat twenty thin ones.`, effort: 'days', speed: 'weeks', who: 'agent', impact: 3 } : undefined,
    });
  }

  // Specialty
  const special = keywords.keywords.filter((k) => k.reach === 'specialty' && k.intent !== 'brand');
  const specialCovered = special.filter((k) => k.page);
  if (special.length) {
    add('specialty', 4, specialCovered.length >= special.length * 0.5 ? 'pass' : 'info', `You cover ${specialCovered.length} of ${special.length} searches in your specialty`, 'The smallest circle you can win is the place to start. Own this before going after the broader market.', {
      evidence: special.filter((k) => !k.page).slice(0, 6).map((k) => ({ saw: `"${k.text}" → ${k.suggestPage}` })),
      fix: specialCovered.length < special.length * 0.5 ? { what: 'Make these your first new pages', how: 'They are the most specific to what you do, so they are the fastest to win.', effort: 'days', speed: 'weeks', who: 'agent', impact: 3 } : undefined,
    });
  } else if (!c.context.unique?.length) {
    add('specialty', 4, 'unknown', 'We don\'t yet know your specialty', 'Tell us what you do that others don\'t: run `ranktape init`, or set "unique" in ranktape.json. Your strongest keywords often come from there.');
  }

  // Questions
  if (keywords.questions.length) {
    add('questions', 3, 'info', `People are asking ${plural(keywords.questions.length, 'question')} you don't answer yet`, 'Each of these is one good page, or one section on an existing page. They are also what AI tools get asked.', {
      evidence: keywords.questions.slice(0, 8).map((saw) => ({ saw })),
      fix: { what: 'Answer the top questions', how: 'First sentence is the answer. Add them to an existing page if they are related, or to /guides if not.', effort: 'hours', speed: 'weeks', who: 'agent', impact: 2 },
    });
  }

  // Compare intent
  const buying = relevant.filter((k) => k.intent === 'compare' || k.intent === 'buy');
  const buyingMissing = buying.filter((k) => !k.page);
  if (buying.length) {
    add('buying-words', 4, buyingMissing.length > buying.length * 0.7 ? 'info' : 'pass', `${buying.length - buyingMissing.length} of ${buying.length} searches from people ready to choose lead to a page of yours`, 'People searching "best…", "…vs…" or "…alternative" are close to a decision. These visits are worth the most.', {
      evidence: buyingMissing.slice(0, 6).map((k) => ({ saw: `"${k.text}" → ${k.suggestPage}` })),
    });
  }

  // Google data
  add('gsc', 3, 'unknown', 'Your real Google numbers are not in this test', 'Clicks and positions for your pages only come from Google Search Console. Connect it in RankTape, or run `ranktape connect`, and the next test will include them.');
  return out;
}
