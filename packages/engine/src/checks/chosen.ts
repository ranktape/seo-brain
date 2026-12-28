import type { Check } from '../types';
import { make, plural, some, type Ctx } from './ctx';

/** Words of a site that takes money. */
const SELLING = /\b(add to (?:cart|bag|basket)|buy now|book a demo|request a quote|contact sales|talk to sales|get a quote|start (?:your )?free trial|per seat|enterprise plan)\b/i;

/** Why would someone pick you over the others? */
export function chosenChecks(c: Ctx): Check[] {
  const { crawl, rivals, human, places, brand, category } = c;
  const out: Check[] = [];
  const add = (id: string, weight: number, status: Check['status'], title: string, why: string, extra: Parameters<typeof make>[6] = {}) => out.push(make('chosen', id, weight, status, title, why, extra));
  const home = crawl.home;
  if (!home) return out;
  const reached = rivals.rivals.filter((r) => r.reached);

  // Do you know who you're up against?
  if (!reached.length) {
    add('rivals', 3, 'unknown', 'We couldn\'t confirm any competitors', rivals.namesSeen.length ? `Search boxes mention ${some(rivals.namesSeen, 4)} next to you. List your real competitors in ranktape.json, or ask your AI agent to find them, to unlock this section.` : 'List your real competitors in ranktape.json, or ask your AI agent to find them, to unlock this section.');
  } else {
    add('rivals', 3, 'pass', `We compared you with ${plural(reached.length, 'competitor')}`, some(reached.map((r) => r.name), 5), { evidence: reached.map((r) => ({ url: r.url, saw: r.h1 || r.title })) });
  }

  // Do you sound different?
  if (reached.length) {
    if (rivals.onlyYou.length >= 3) {
      add('different', 4, 'pass', `You say ${rivals.onlyYou.length} things none of them say`, some(rivals.onlyYou, 5), { evidence: [{ saw: `Only you: ${some(rivals.onlyYou, 8)}` }, ...(rivals.theyAllSay.length ? [{ saw: `Only they say: ${some(rivals.theyAllSay, 6)}` }] : [])] });
    } else {
      add('different', 4, 'info', 'You sound a lot like your competitors', 'When everyone says the same thing, buyers pick on price. Say the one thing they can\'t.', {
        evidence: [...(rivals.everyoneSays.length ? [{ saw: `Everyone says: ${some(rivals.everyoneSays, 6)}` }] : []), ...(rivals.theyAllSay.length ? [{ saw: `Only they say: ${some(rivals.theyAllSay, 6)}` }] : [])],
        fix: { what: 'Lead with what only you do', how: 'Write down what you do that the others can\'t or won\'t. Put it in your main heading or the line below. Use it as a keyword too. Your own customers\' words are the best source.', effort: 'hours', speed: 'days', who: 'you', impact: 3 },
      });
    }
    if (rivals.theyAllSay.length) {
      add('their-words', 2, 'info', 'Words your competitors all use, and you don\'t', `${some(rivals.theyAllSay, 8)}. If these describe you too, use them: they may be how buyers search. If they don't, leave them out.`);
    }
  }

  // Comparison pages
  const paths = crawl.pages.flatMap((p) => [p.url, ...p.links.filter((l) => l.internal).map((l) => l.href)]).join(' ');
  const hasCompare = /\/(vs|alternatives?|compare)(\/|-|\b)|-vs-/i.test(paths);
  const rivalCompare = reached.filter((r) => r.comparePages.length);
  if (hasCompare) {
    add('compare-pages', 4, 'pass', 'You have comparison pages', 'You tell your side of the story to people who are deciding.');
  } else {
    const first = reached[0]?.name ?? rivals.namesSeen[0] ?? '[competitor]';
    add('compare-pages', 4, 'info', rivalCompare.length ? `${plural(rivalCompare.length, 'competitor')} ${rivalCompare.length === 1 ? 'compares itself' : 'compare themselves'} with others, and you don't` : 'You have no comparison pages', 'People who search "X vs Y" or "X alternative" are about to choose. If you have no page, they read someone else\'s version of you.', {
      evidence: rivalCompare.slice(0, 4).map((r) => ({ url: r.url, saw: some(r.comparePages, 3) })),
      fix: { what: `Add /vs/${first.toLowerCase().replace(/[^a-z0-9]+/g, '-')} and /alternatives`, how: `Create them in ${places.newPage} with your existing page template. Be fair: say what they do better, say who should pick them. Honest pages convert better, and AI tools quote them. Check every fact against their site on the day you publish, and date the page.`, effort: 'days', speed: 'weeks', who: 'agent', impact: 3 },
    });
  }

  // Price
  if (human.price === 'hidden') {
    const shown = reached.filter((r) => r.hasPricing);
    // A free app or a museum has no price to show: a tip, unless the site sells.
    add('price-public', 3, SELLING.test(home.text) ? 'warn' : 'info', shown.length ? `${shown.length} of ${reached.length} competitors show a price, and you don't` : 'You don\'t show a price', 'Asking the price is among the first things people do, and AI tools can only answer it if the price is on a page.', {
      evidence: shown.slice(0, 4).map((r) => ({ url: r.url, saw: r.priceSeen || 'Has a pricing page' })),
      fix: { what: 'Add a /pricing page', how: `Create it in ${places.newPage}. Even "from $X" or "free while in beta" beats silence. Use your real prices.`, effort: 'hours', speed: 'days', who: 'you', impact: 3 },
    });
  } else {
    add('price-public', 3, 'pass', human.priceSeen === 'Free' ? 'You say that it is free' : human.price === 'shown' ? 'Your price is on the home page' : 'People can find your price', 'One less reason to leave.');
  }

  // Audience
  if (!human.whoItsFor.clear) {
    add('audience', 3, 'info', 'We didn\'t read who this is for', 'If it is for somebody in particular, name them: it also gives you words to rank for ("… for freelancers").', {
      fix: { what: 'Name your best customer near the top', how: `Add it to the line under your main heading. For example: "${brand.name} is for ${c.context.audience ?? '[the people who get the most from it]'}." The design doesn't need to change.`, effort: 'minutes', speed: 'days', who: 'you', impact: 2 },
    });
  } else {
    add('audience', 3, 'pass', `You say who it's for: ${human.whoItsFor.word}`, 'The right people recognise themselves.');
  }

  // Features as keywords
  const unique = c.context.unique ?? [];
  if (unique.length) {
    const titles = crawl.pages.flatMap((p) => [p.title, ...p.h1, ...p.headings.filter((h) => h.level <= 2).map((h) => h.text)]).join(' ').toLowerCase();
    const missing = unique.filter((u) => !titles.includes(u.toLowerCase()));
    if (missing.length) {
      add('features-as-pages', 3, 'info', `${plural(missing.length, 'thing')} that make${missing.length === 1 ? 's' : ''} you different ${missing.length === 1 ? 'has' : 'have'} no heading of ${missing.length === 1 ? 'its' : 'their'} own`, 'A unique feature is a keyword nobody else can claim. Without its own heading or page, nobody can find it.', {
        evidence: [{ saw: some(missing, 6) }],
        fix: { what: 'Give each one a section or a page', how: `Use the words people would search for it. Create them in ${places.newPage}.`, effort: 'hours', speed: 'weeks', who: 'agent', impact: 2 },
      });
    } else {
      add('features-as-pages', 3, 'pass', 'What makes you different has its own headings', some(unique, 5));
    }
  }

  // Positioning draft (not scored)
  if (rivals.positioning && category) {
    add('positioning', 0, 'info', 'A first draft of your position', rivals.positioning);
  }
  return out;
}
