import type { Crawl } from './crawl';
import { priceOn } from './price';
import { KIND } from './category';
import { compactName, emptyWordsIn, readingEase, STOP, words } from './text';
import type { BrandReport, HumanReview, PageFacts, RivalsReport, SiteContext } from './types';

const VAGUE_BUTTONS = /^(learn more|read more|click here|submit|explore|discover|more|see more|continue|go|next|details|find out more|know more)$/i;
const PLATFORMS = /^(mac|macos|windows|linux|ios|android|iphone|ipad|web|desktop|mobile|free|everyone|all|you|your|the|a|an|chrome|safari|firefox|\d+)\b/i;

type SiteKind = 'product' | 'store' | 'content' | 'service';

export function siteKind(home: PageFacts | null, pages: PageFacts[]): SiteKind {
  if (!home) return 'product';
  const paths = pages.flatMap((p) => p.links.filter((l) => l.internal).map((l) => l.href)).join(' ');
  const text = `${home.title} ${home.description} ${home.text.slice(0, 5000)}`.toLowerCase();
  // A checkout page alone says nothing: software sells through one too. A store has things to put in a cart.
  const store = (/\/(cart|collections|shop|products?)\b/.test(paths) ? 1 : 0) + (/\b(add to cart|add to bag|in stock|out of stock|free shipping)\b/.test(text) ? 1 : 0) + (home.jsonLd.some((j) => j.type === 'Product' && j.data.offers) ? 2 : 0);
  const product = (/\/(pricing|plans|signup|sign-up|register|download|docs|features)\b/.test(paths) ? 1 : 0) + (/\b(sign up|free trial|get started|start free|download|install|api)\b/.test(text) ? 1 : 0);
  if (store >= 2 || (store === 1 && product === 0)) return 'store';
  if (product) return 'product';
  if (/\b(book a call|our services|consulting|agency|clinic|appointment|get a quote)\b/.test(text)) return 'service';
  if (/\/(blog|articles|posts|news)\b/.test(paths)) return 'content';
  return 'product';
}

const ROUTES: Record<SiteKind, Array<{ path: string; test: RegExp; why: string }>> = {
  product: [
    { path: '/pricing', test: /\/(pricing|plans)\b/, why: 'The page people most often look for before deciding, and the first thing AI tools get asked.' },
    { path: '/features', test: /\/(features?|product)\b/, why: 'One address for what it does, so each feature can be found by name.' },
    { path: '/about', test: /\/(about|team|company)\b/, why: 'Real people behind the name. Search engines and buyers both look for this.' },
    { path: '/contact', test: /\/(contact|support|help)\b/, why: 'A way to reach a human is one of the first trust checks.' },
    { path: '/alternatives', test: /\/(alternatives?|compare)\b/, why: 'People who already know the market search for this right before they choose.' },
    { path: '/vs/<rival>', test: /\/vs\b|-vs-/, why: 'Honest head-to-head pages catch people comparing you to someone specific.' },
    { path: '/guides', test: /\/(guides?|blog|learn|resources|articles)\b/, why: 'Where the "how do I…" searches and AI citations land.' },
    { path: '/changelog', test: /\/(changelog|updates|releases|whats-new)\b/, why: 'Dated proof that the product is alive.' },
    { path: '/privacy', test: /\/privacy\b/, why: 'Required for most businesses, and checked by buyers and app stores.' },
    { path: '/terms', test: /\/(terms|tos)\b/, why: 'People and companies look for it before paying.' },
  ],
  store: [
    { path: '/shop', test: /\/(shop|collections|products|store)\b/, why: 'The category pages are what shoppers search for.' },
    { path: '/shipping', test: /\/(shipping|delivery)\b/, why: 'Delivery cost is a top reason people leave at checkout.' },
    { path: '/returns', test: /\/(returns?|refunds?)\b/, why: 'A clear return policy removes the fear of buying.' },
    { path: '/reviews', test: /\/(reviews?|testimonials?)\b/, why: 'Real buyers carry more weight than anything you can say.' },
    { path: '/about', test: /\/(about|our-story)\b/, why: 'Shows there are real people behind the store.' },
    { path: '/contact', test: /\/(contact|help|support)\b/, why: 'Shoppers check that they can reach you before paying.' },
    { path: '/faq', test: /\/(faq|help)\b/, why: 'The questions people ask right before buying, answered in one place.' },
  ],
  service: [
    { path: '/services', test: /\/(services?|what-we-do)\b/, why: 'One address for each thing you do, so each can be found by name.' },
    { path: '/work', test: /\/(work|case-studies|portfolio|projects)\b/, why: 'Proof beats promises when someone is hiring you.' },
    { path: '/about', test: /\/(about|team)\b/, why: 'People hire people. Show who they would work with.' },
    { path: '/contact', test: /\/(contact|book|quote)\b/, why: 'The whole site should lead here.' },
    { path: '/reviews', test: /\/(reviews?|testimonials?)\b/, why: 'What past clients say is the main thing that sells.' },
  ],
  content: [
    { path: '/about', test: /\/(about|team)\b/, why: 'Who writes this? Search engines and readers both want to know.' },
    { path: '/contact', test: /\/contact\b/, why: 'A basic trust signal for any publisher.' },
    { path: '/topics', test: /\/(topics?|categories|tags|guides?)\b/, why: 'Topic pages gather your writing so a subject can be found as a whole.' },
    { path: '/privacy', test: /\/privacy\b/, why: 'Required for most sites that track or email anyone.' },
  ],
};

function audienceFrom(text: string, ctx: SiteContext): string {
  if (ctx.audience && text.toLowerCase().includes(ctx.audience.toLowerCase())) return ctx.audience;
  const re = /\bfor\s+((?:[a-z-]+\s){0,2}[a-z-]+s)\b/gi;
  for (const m of text.matchAll(re)) {
    const who = m[1]!.toLowerCase();
    if (!PLATFORMS.test(who)) return who;
  }
  const built = /\b(?:built|made|designed|perfect|ideal)\s+for\s+([a-z -]{3,30})/i.exec(text)?.[1];
  return built && !PLATFORMS.test(built) ? built.trim().toLowerCase() : '';
}

function proofIn(home: PageFacts, pages: PageFacts[]): string[] {
  const proof = new Set<string>();
  const t = pages.map((p) => p.text.slice(0, 12_000)).join(' ');
  if (home.quotes > 0 || /\btestimonials?\b/i.test(t)) proof.add('words from customers');
  if (/\b\d[\d,.]*\s?(k|m|\+)?\s*(customers|users|downloads|installs|companies|teams|members|developers|subscribers|sites|stores)\b/i.test(t)) proof.add('a number of customers');
  if (/\b(trusted by|used by|loved by|customers include)\b/i.test(t)) proof.add('names of who uses it');
  if (/(★|⭐|\b\d(\.\d)?\s?(\/\s?5|out of 5|stars?)\b|\brated\b)/i.test(t) || home.jsonLd.some((j) => j.data.aggregateRating)) proof.add('ratings');
  if (/\b(as seen (on|in)|featured (on|in)|product hunt)\b/i.test(t)) proof.add('press or Product Hunt');
  if (/\b(soc ?2|iso ?27001|gdpr|hipaa|pci)\b/i.test(t)) proof.add('security or compliance badges');
  if (/\bcase stud(y|ies)\b/i.test(t)) proof.add('case studies');
  if (/github\.com\/[\w-]+\/[\w-]+/i.test(pages.flatMap((p) => p.links.map((l) => l.href)).join(' '))) proof.add('public code on GitHub');
  return [...proof];
}

/** Kinds nobody counts: one tool is "scheduling software" and "website analytics", never "a software". */
const UNCOUNTED = /(software|analytics|hosting|photography|automation|insurance|delivery|catering|tuition|[a-z]{3,}ing)$/i;

/** "an invoice app", "a clipboard manager", but "GST-ready invoices" and "website analytics" stay as they are. */
export function aThing(category: string): string {
  const last = category.split(' ').pop() ?? '';
  if (UNCOUNTED.test(last) || (/[^s]s$/i.test(last) && !/(ss|us|is)$/i.test(last))) return category;
  return `${/^([aeiou]|(?:seo|sms|hr|mcp|nft)\b)/i.test(category) ? 'an' : 'a'} ${category}`;
}

/** The category with your own capital letters ("GST-ready invoices", not "Gst-Ready Invoices"). */
export function writtenAs(category: string, texts: string[]): string {
  const re = new RegExp(category.replace(/[.*+?^${}()|[\]\\]/g, '\\$&').replace(/\s+/g, '\\s+'), 'i');
  for (const t of texts) {
    const m = re.exec(t);
    if (m) return m[0].replace(/\s+/g, ' ');
  }
  return category;
}

function list(a: string[]): string {
  if (a.length <= 1) return a[0] ?? '';
  return `${a.slice(0, -1).join(', ')} and ${a[a.length - 1]}`;
}

/** A plain review, in the voice of a person looking at the site for the first time. Facts only. */
/** Where a small team answers people: its issue list, its chat room, its forum. */
const ASK_THERE = /^https?:\/\/(?:(?:www\.)?github\.com\/[^/]+\/[^/]+\/(?:issues|discussions)|(?:www\.)?(?:discord\.gg|discord\.com\/invite|t\.me|wa\.me|cal\.com|calendly\.com)\/\w|(?:community|forum|support|help|discord|slack)\.[a-z0-9-]+\.)/i;

type Links = PageFacts['links'];
export const reachable = (links: Links): boolean => links.some((l) => /^mailto:|^tel:/i.test(l.href) || (l.internal && /\/(contact|support|help)\b/i.test(l.href)) || /\bcontact\b/i.test(l.text) || ASK_THERE.test(l.href));
export const hasLegal = (links: Links): boolean => links.some((l) => /\/(privacy|terms|legal)\b/i.test(l.href) || /\b(privacy|terms)\b/i.test(l.text));

export function humanReview(o: { unlinked?: Crawl['unlinked']; home: PageFacts | null; pages: PageFacts[]; context: SiteContext; brand: BrandReport; category: string; rivals: RivalsReport }): HumanReview {
  const { home, pages, context, brand, category, unlinked } = o;
  const headline = home?.h1[0] ?? '';
  const subhead = home?.subhead ?? '';
  const firstLines = `${headline}. ${subhead}`;
  const seen = `${home?.title ?? ''} ${firstLines}`;

  // "Newsletter software", "newsletter platform" and "newsletter tool" say the same: the telling word is "newsletter".
  const allCat = words(category).filter((w) => !STOP.has(w));
  const telling = allCat.filter((w) => !KIND.test(w));
  const catWords = telling.length ? telling : allCat;
  const firstLineWords = new Set(words(firstLines));
  const seenWords = new Set(words(seen));
  // "invoicing" and "invoices" are the same idea to a reader.
  const stem = (w: string) => w.replace(/(ing|es|s|e)$/, '');
  const stems = (set: Set<string>) => new Set([...set].map(stem));
  const firstStems = stems(firstLineWords);
  const seenStems = stems(seenWords);
  const has = (set: Set<string>, w: string) => set.has(w) || set.has(`${w}s`) || (w.endsWith('s') && set.has(w.slice(0, -1))) || (set === firstLineWords ? firstStems : seenStems).has(stem(w));
  const inFirstLines = catWords.length > 0 && catWords.filter((w) => has(firstLineWords, w)).length >= catWords.length / 2;
  const partly = catWords.filter((w) => has(firstLineWords, w));
  const inTitle = catWords.length > 0 && catWords.every((w) => has(seenWords, w));
  const whatItIs = { clear: inFirstLines, partial: !inFirstLines && partly.length > 0, word: inFirstLines || inTitle || partly.length ? category : '' };

  const audience = audienceFrom(`${firstLines} ${home?.description ?? ''} ${home?.title ?? ''}`, context);
  const whoItsFor = { clear: Boolean(audience), word: audience };

  const empty = emptyWordsIn(`${firstLines} ${home?.description ?? ''} ${(home?.headings ?? []).slice(0, 8).map((h) => h.text).join('. ')}`);
  const ease = readingEase(`${headline}. ${subhead}. ${home?.description ?? ''}`);
  const mainButton = home?.heroCtas[0] ?? '';
  const buttonIsClear = Boolean(mainButton) && !VAGUE_BUTTONS.test(mainButton);
  const internal = pages.flatMap((p) => p.links.filter((l) => l.internal));
  const pricingLink = internal.some((l) => /\/(pricing|plans)\b/i.test(l.href) || /\bpricing\b/i.test(l.text));
  const pricePage = pages.find((p) => p !== home && /\/(pricing|plans)\b/i.test(p.url));
  const onHome = home ? priceOn(home, 'home') : null;
  const onPricing = pricePage ? priceOn(pricePage, 'pricing') : null;
  const price: HumanReview['price'] = onHome ? 'shown' : pricingLink || onPricing ? 'linked' : 'hidden';
  // The price page knows best what it costs; a front page may only say there is a free plan.
  const priceSeen = (onPricing ?? onHome)?.text ?? '';
  const proof = home ? proofIn(home, pages) : [];
  const allText = pages.map((p) => p.text.slice(0, 15_000)).join(' ');
  const people = /\b(founder|co-founder|our team|meet the team|about us|built by|made by|created by|i built|i made|hi, i'm|my name is)\b/i.test(allText) || internal.some((l) => /\/(about|team)\b/i.test(l.href));
  const allLinks = pages.flatMap((p) => p.links);
  const contact = reachable(allLinks) || Boolean(unlinked?.contact);
  const legal = hasLegal(allLinks) || Boolean(unlinked?.legal);
  const dates = pages.map((p) => p.date).filter(Boolean).map((d) => ({ d, t: Date.parse(d) })).filter((x) => !Number.isNaN(x.t)).sort((a, b) => b.t - a.t);
  const footerYear = /©\s*(?:\d{4}\s*[-–]\s*)?(\d{4})/.exec(home?.text ?? '')?.[1];
  const lastUpdated = dates[0]?.d.slice(0, 10) ?? (footerYear ? `© ${footerYear} in the footer` : '');

  const review: string[] = [];
  if (!home) {
    review.push(`We could not read this site, so there is nothing to review yet.`);
  } else {
    // Don't double up the punctuation when the quote already ends a sentence.
    const quote = (t: string) => (/[.!?…]$/.test(t) ? `"${t}"` : `"${t}".`);
    let first = headline ? `Someone lands on your home page and reads: ${quote(headline)}` : `Someone lands on your home page and finds no main heading to read.`;
    if (subhead) first += ` Then: ${quote(subhead.length > 150 ? `${subhead.slice(0, 147)}…` : subhead)}`;
    if (whatItIs.clear) first += ` That is enough to know this is ${aThing(category)}.`;
    else if (whatItIs.partial) first += inTitle ? ` That hints at what it is. The plain words "${category}" are only in the browser tab, so some people will have to work it out.` : ` That hints at what it is, but the plain words "${category}" don't appear near the top, so some people will have to work it out.`;
    else if (whatItIs.word) first += ` The browser tab says ${category}, but the page itself doesn't say so in its first lines, so they have to work it out.`;
    else first += ` They still can't say what you sell, and five seconds is about what they'll give it.`;
    review.push(first);

    let second = whoItsFor.clear ? `It speaks to ${whoItsFor.word}, which helps the right people feel at home.` : `It doesn't say who it's for, so nobody feels it was made for them.`;
    if (mainButton) second += buttonIsClear ? ` The first button says "${mainButton}", so the next step is clear.` : ` The first button says "${mainButton}", which doesn't say what happens next.`;
    else second += ` There's no clear button to press near the top, so they have to decide what to do by themselves.`;
    second += price === 'shown' ? ' The price is right there, so nobody has to wonder.' : price === 'linked' ? ' Pricing is one click away.' : ' There is no price anywhere we could find, and that makes people assume the worst.';
    review.push(second);

    let third = proof.length ? `As for proof, they can see ${list(proof)}.` : `There's nothing yet that shows other people use this: no customer words, no numbers, no names.`;
    if (!people) third += ` No sign of who is behind it, which matters more than most founders think.`;
    if (!contact) third += ` We also couldn't find a way to reach a person.`;
    if (empty.length) third += ` Words like "${empty.slice(0, 3).join('", "')}" sound fine and say little: readers skip them, and so do AI tools looking for facts.`;
    review.push(third);

    const forms = brand.writtenAs.filter((f) => compactName(f) === compactName(brand.name));
    let fourth = forms.length > 1 ? `Your own site writes your name in ${forms.length} ways (${forms.slice(0, 3).join(', ')}), so search engines and people get mixed signals.` : `Your name is written the same way across the site, which helps.`;
    if (brand.exact) {
      fourth += brand.exact.reachesYou ? ` When someone starts typing it, the search box already knows you.` : brand.exact.leadsTo ? ` When someone types it, the search box offers "${brand.exact.leadsTo}" instead, so people who heard your name can end up somewhere else.` : ` The search box doesn't know your name yet, which is normal early on: it learns from people searching for you.`;
    }
    const lost = brand.variants.filter((v) => !v.reachesYou && v.leadsTo && v.leadsTo !== v.typed);
    const taken = brand.variants.filter((v) => !v.reachesYou && v.leadsTo === v.typed);
    if (lost.length) fourth += ` Mistype it as "${lost[0]!.typed}" and it suggests "${lost[0]!.leadsTo}".`;
    if (taken.length) fourth += ` "${taken[0]!.typed}" is already the name of something else.`;
    review.push(fourth);
  }

  // Starting points in the site's own words. Your agent should make these better, not copy them.
  const taglines: string[] = [];
  const asWritten = category ? writtenAs(category, [home?.title ?? '', ...(home?.h1 ?? []), home?.description ?? '', home?.subhead ?? '', home?.text.slice(0, 6000) ?? '']) : '';
  const capCat = asWritten ? asWritten[0]!.toUpperCase() + asWritten.slice(1) : '';
  if (capCat) {
    const u = context.unique?.[0];
    const a = context.audience ?? (whoItsFor.word || '');
    if (a) taglines.push(`${capCat} for ${a}.`);
    if (u) taglines.push(`The ${asWritten} that ${u}.`);
    // We won't invent what makes you special. These are the shapes that work, with the blanks left for you.
    if (!a) taglines.push(`${capCat} for [the people you serve best].`);
    if (!u) taglines.push(`The ${asWritten} that [does what the others can't].`);
    taglines.push(`${capCat}, without [the thing people hate about the others].`);
  }

  const kind = siteKind(home, pages);
  const paths = pages.flatMap((p) => [p.url, ...p.links.filter((l) => l.internal).map((l) => l.href)]).map((u) => {
    try {
      return new URL(u).pathname;
    } catch {
      return '';
    }
  });
  const routes = ROUTES[kind].map((r) => {
    const hit = paths.find((p) => r.test.test(p));
    return { path: r.path, why: r.why, have: Boolean(hit), page: hit };
  });

  return { headline, subhead, whatItIs, whoItsFor, emptyWords: empty, readingEase: ease, mainButton, buttonIsClear, price, priceSeen, proof, people, contact, legal, lastUpdated, review, taglines, routes };
}
