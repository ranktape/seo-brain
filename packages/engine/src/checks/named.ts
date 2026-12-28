import { jsonLdCode } from '../places';
import { compactName, mentionsName } from '../text';
import type { Check } from '../types';
import { make, plural, some, type Ctx } from './ctx';

/** Do people reach you when they type your name, even misspelled? */
export function namedChecks(c: Ctx): Check[] {
  const { crawl, brand, stack, places } = c;
  const out: Check[] = [];
  const add = (id: string, weight: number, status: Check['status'], title: string, why: string, extra: Parameters<typeof make>[6] = {}) => out.push(make('named', id, weight, status, title, why, extra));
  const home = crawl.home;
  if (!home) return out;
  const C = compactName(brand.name);

  // One name, one spelling
  // Other spellings the site names on purpose ("also written Clip Ten", alternateName) are help for people, not a slip.
  const declared = new Set(crawl.pages.flatMap((p) => p.jsonLd.flatMap((j) => (Array.isArray(j.data.alternateName) ? (j.data.alternateName as unknown[]) : [j.data.alternateName]))).filter((x): x is string => typeof x === 'string').map((x) => x.toLowerCase()));
  const explained = (f: string) => crawl.pages.some((p) => new RegExp(`(?:also|sometimes|often|or) (?:written|spelled|spelt|called|known|typed|searched)[^.]{0,120}\\b${f.replace(/[.*+?^${}()|[\]\\]/g, '\\$&')}\\b`, 'i').test(p.text));
  // "umami" in a logo and "a bear" in a sentence are the same spelling in small letters.
  const all = brand.writtenAs.filter((f) => compactName(f) === C).filter((f, i, l) => l.findIndex((g) => g.toLowerCase() === f.toLowerCase()) === i);
  const forms = all.filter((f, i) => i === 0 || (!declared.has(f.toLowerCase()) && !explained(f)));
  if (forms.length > 1) {
    add('one-spelling', 2, 'warn', `Your site writes your name ${forms.length} different ways`, 'Search engines and AI tools build one picture of you from how you\'re named. Mixed spellings blur it, and teach people the wrong one.', {
      evidence: [{ saw: forms.join(' / ') }],
      fix: { what: `Use "${forms[0]}" everywhere`, how: 'Search your code and content for the other spellings. Include the title tags, footer and your social profiles.', effort: 'minutes', speed: 'days', who: 'agent', impact: 2 },
    });
  } else {
    add('one-spelling', 3, 'pass', `Your site always writes your name as "${forms[0] ?? brand.name}"`, 'One clear spelling for people and machines to learn.');
  }

  const titleStarts = compactName(home.title).startsWith(C);
  const hasName = compactName(home.title).includes(C);
  if (!hasName) {
    add('name-in-title', 3, 'fail', 'Your name isn\'t in your home page title', 'The simplest signal of all that this page is the one people want when they search your name.', {
      evidence: [{ url: home.finalUrl, saw: home.title || 'No title' }],
      fix: { what: 'Put your exact name in the home page title', how: `Edit ${places.head}. Example: "${brand.name}: ${c.category || 'what you do'}".`, effort: 'minutes', speed: 'days', who: 'agent', impact: 3 },
    });
  } else {
    add('name-in-title', 3, 'pass', titleStarts ? 'Your home page title starts with your name' : 'Your name is in your home page title', 'People searching your name can see at once that this is you.');
  }

  // The search box and your exact name
  if (!c.suggestWorked) {
    add('name-known', 4, 'unknown', 'Search boxes not checked', 'This run skipped search-box checks, or they did not answer.');
  } else if (brand.exact) {
    const elsewhere = brand.exact.leadsTo;
    if (brand.exact.reachesYou) {
      const on = Object.entries(brand.exact.suggested).filter(([, list]) => (list ?? []).some((s) => mentionsName(s, brand.name))).map(([e]) => e);
      add('name-known', 4, 'pass', `Search boxes know your name (${on.join(', ')})`, 'People starting to type it get offered it.', { evidence: Object.entries(brand.exact.suggested).map(([e, list]) => ({ saw: `${e}: ${some(list ?? [], 4)}` })) });
    } else {
      add('name-known', 0, 'info', elsewhere ? `Type "${brand.exact.typed}" and search boxes offer "${elsewhere}" instead` : `Search boxes don't know "${brand.exact.typed}" yet`, 'Search boxes learn from what enough people search. Young brands start here, so it isn\'t a mistake on your part. But it does mean that a person who heard your name can get steered away. The fixes below make sure the name itself clearly belongs to you.', {
        evidence: Object.entries(brand.exact.suggested).map(([e, list]) => ({ saw: `${e}: ${(list ?? []).length ? some(list ?? [], 4) : 'nothing suggested'}` })),
        fix: { what: 'Tie your exact name to your site everywhere', how: `Use the exact name in the title and first heading of your home page. Use the same spelling on every profile. Link each profile back to you. Then give people reasons to search for it by name: put it in your emails, invoices and share images. It moves when people search, not when you edit a page.`, effort: 'hours', speed: 'weeks', who: 'you', impact: 2 },
      });
    }
  }

  // Misspellings
  const tested = brand.variants.filter((v) => Object.keys(v.suggested).length > 0);
  if (tested.length) {
    const reaching = tested.filter((v) => v.reachesYou);
    const lost = tested.filter((v) => !v.reachesYou && v.leadsTo);
    const site = home.jsonLd.find((j) => j.type === 'WebSite');
    const alts = Array.isArray(site?.data.alternateName) ? (site?.data.alternateName as string[]) : typeof site?.data.alternateName === 'string' ? [site.data.alternateName as string] : [];
    const fix = {
      what: 'Tell machines the other ways your name gets written',
      how: `Paste this in ${places.layout}.${brand.alternateNames.length ? ` Then add one natural line to your About page or FAQ: "${brand.name} is sometimes written ${some(brand.alternateNames.slice(0, 2), 2)}."` : ''} Google says it may use alternate names but doesn't promise to, and says nothing about misspellings: plain text on your pages is what helps AI tools and search match the spelling. Never hide misspellings in the page: search engines treat that as spam.`,
      code: jsonLdCode(stack, { '@type': 'WebSite', name: brand.name, ...(brand.alternateNames.length ? { alternateName: brand.alternateNames } : {}), url: `${crawl.origin}/` }),
      effort: 'minutes' as const,
      speed: 'days' as const,
      who: 'agent' as const,
      impact: 3 as const,
    };
    const evidence = (lost.length ? lost : tested).slice(0, 8).map((v) => ({ saw: v.leadsTo === v.typed ? `"${v.typed}" (${v.how}) → already the name of something else` : v.leadsTo ? `"${v.typed}" (${v.how}) → "${v.leadsTo}"` : `"${v.typed}" (${v.how}) → ${v.reachesYou ? 'reaches you' : 'nothing useful'}` }));
    if (reaching.length === tested.length) {
      add('misspellings', 0, 'pass', `All ${tested.length} common misspellings still lead to you`, 'Search boxes correct people back to your name.');
    } else {
      // Every short name is a letter away from something else. Worth knowing, and nobody's fault.
      add('misspellings', 0, 'info', lost.length ? `${lost.length} of ${tested.length} common misspellings send people somewhere else` : `${tested.length - reaching.length} of ${tested.length} common misspellings don't find you`, 'Someone heard your name, typed it slightly wrong, and now sees another name. These are people already looking for you.', { evidence, fix });
    }
    if (!site) {
      add('site-name', 2, 'info', 'You don\'t state your site name for Google', 'Google uses WebSite data to pick the name shown above your search result. Without it, it guesses.', { fix });
    } else {
      add('site-name', 2, 'pass', alts.length ? `You list other names for your site (${some(alts, 3)})` : 'You state your site name for Google', 'It can use it above your search result.');
    }
  }

  // Names too close to yours
  const collisions = tested.filter((v) => !v.reachesYou && v.leadsTo === v.typed && !v.typed.includes(' '));
  if (collisions.length) {
    add('collisions', 0, 'info', `${plural(collisions.length, 'spelling')} of your name ${collisions.length === 1 ? 'is' : 'are'} already someone else's`, 'People searching for these find a different product. This is worth knowing, even if there\'s no quick fix.', {
      evidence: collisions.slice(0, 5).map((v) => ({ saw: `"${v.typed}": ${some(Object.values(v.suggested).flat() as string[], 3)}` })),
      fix: { what: 'Always say what you are next to your name', how: `Write "${brand.name}, the ${c.category || '[what you are]'}" in your titles, profiles and bios so people and AI tools can tell you apart.`, effort: 'minutes', speed: 'weeks', who: 'you', impact: 2 },
    });
  }

  // Search rank
  const ranked = [brand.exact, ...brand.variants].filter((v) => v && (v.rank !== null || v.topResult));
  if (ranked.length && brand.exact) {
    const exact = brand.exact;
    if (exact.rank === 1) {
      add('name-rank', 5, 'pass', 'You are the first result when people search your name', `Measured with ${brand.rankSource}.`);
    } else if (exact.rank) {
      add('name-rank', 5, exact.rank <= 3 ? 'warn' : 'fail', `You are number ${exact.rank} when people search your exact name`, `Measured with ${brand.rankSource}. ${exact.topResult ? `First is ${exact.topResult}.` : ''} Your own name should be yours.`, {
        evidence: ranked.slice(0, 6).map((v) => ({ saw: `"${v!.typed}": ${v!.rank ? `you are #${v!.rank}` : 'not in the top results'}${v!.topResult ? `, first is ${v!.topResult}` : ''}` })),
        fix: { what: 'Make your home page the clear answer to your name', how: 'Put the exact name in the title, first heading, first paragraph and Organization data. Keep every profile linked to your domain. If a similar name is first, always add what you are next to your name.', effort: 'hours', speed: 'weeks', who: 'agent', impact: 3 },
      });
    } else {
      add('name-rank', 5, 'fail', 'You aren\'t in the top results for your own name', `Measured with ${brand.rankSource}. ${exact.topResult ? `First is ${exact.topResult}.` : ''} Often this means Google hasn't listed the site yet.`, {
        evidence: ranked.slice(0, 6).map((v) => ({ saw: `"${v!.typed}": ${v!.rank ? `you are #${v!.rank}` : 'not in the top results'}${v!.topResult ? `, first is ${v!.topResult}` : ''}` })),
        fix: { what: 'Check that Google has your site at all', how: `Search site:${crawl.host.replace(/^www\./, '')}. If nothing shows, verify in Google Search Console, submit your sitemap and request indexing for your home page.`, effort: 'minutes', speed: 'days', who: 'you', impact: 3 },
      });
    }
  } else {
    add('name-rank', 5, 'unknown', 'Where you rank for your name was not checked', 'Google doesn\'t allow scripts to read its results, so we won\'t pretend. Add a search key (SERPER_API_KEY or BRAVE_API_KEY), or let your AI agent search and feed the results back with `ranktape feed`.');
  }

  // Pages for "name + something"
  const missing = brand.intents.filter((i) => !i.covered);
  if (missing.length) {
    add('name-plus', 0, 'info', `${plural(missing.length, 'thing')} people often look up beside a name ${missing.length === 1 ? 'has' : 'have'} no page of yours`, 'People who know your name often search it with one more word. If you have no page for it, a review site or a competitor gets that visit.', {
      evidence: [{ saw: some(missing.map((i) => i.query), 6) }],
      fix: { what: 'Add a page for each one that applies to you', how: `Create them in ${places.newPage}. Skip anything you don't offer. For "alternatives", write the honest comparison yourself: see the Chosen section.`, effort: 'hours', speed: 'weeks', who: 'agent', impact: 2 },
    });
  } else {
    add('name-plus', 2, 'pass', 'You have a page for the common searches with your name', 'Pricing, login, reviews, alternatives, download and docs.');
  }

  // Lookalike addresses
  const taken = brand.typoDomains.filter((d) => d.taken);
  if (brand.typoDomains.length) {
    add('typo-domains', 0, 'info', taken.length ? `${taken.length} of ${brand.typoDomains.length} lookalike addresses are in use` : `${brand.typoDomains.length} lookalike addresses appear to be free`, taken.length ? 'Someone who mistypes your address lands on these. Probably harmless, but worth a look.' : 'Registering the likeliest one and forwarding it to you costs little. Worth it once you have paying customers.', {
      evidence: brand.typoDomains.slice(0, 6).map((d) => ({ saw: `${d.domain}: ${d.taken === null ? 'could not check' : d.taken ? `in use${d.title ? `, "${d.title}"` : ''}` : 'no address found'}` })),
    });
  }
  if (brand.wikidata) {
    add('wikidata', 0, 'info', brand.wikidata.found ? `There's a public knowledge entry named ${brand.wikidata.label}` : 'You have no public knowledge entry', brand.wikidata.found ? `Wikidata says: ${brand.wikidata.description ?? 'no description'}. Check that it is about you and not something with a similar name.` : 'AI tools lean on Wikidata and Wikipedia to tell who\'s who. Only notable subjects qualify, so wait until you have real press to cite.');
  }
  if (brand.spellRisk >= 30) {
    add('spell-risk', 0, 'info', `Your name is ${brand.spellRisk >= 50 ? 'hard' : 'a little tricky'} to spell from memory`, brand.spellNotes.join(' '));
  }
  return out;
}
