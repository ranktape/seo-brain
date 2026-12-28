/**
 * What does it cost? The price a person would name after reading the page, or nothing.
 *
 * A page is full of money that isn't its price: a made-up receipt in a drawing, "$100 off", "$2M raised", what a
 * customer saved. Taking the first amount called a free app $1,280 (28 December 2026). So an amount counts only when
 * the page's own data gives it, or when the words around it sell something; what the page's data says comes first.
 * When nothing is sure, the answer is null: "we don't know" is better than a wrong price.
 */
import type { PageFacts } from './types';

export interface PriceSeen {
  /** as a person would say it: "$9/mo", "€230", "Free" */
  text: string;
  free: boolean;
  /** the page's own data for machines, or the words people read */
  from: 'data' | 'words';
}

export type PricePlace = 'home' | 'pricing' | 'product';

const SIGN: Record<string, string> = { USD: '$', EUR: '€', GBP: '£', INR: '₹', JPY: '¥' };
/** An amount with its sign, and the unit right after it. */
const MONEY = /(?:(?:US|CA|AU)?[$€£₹]\s?\d[\d,.]*(?!\d))(?:\s?(?:\/|per|a|each)\s?(?:mo(?:nth)?|yr|year|user|seat|member|site|week|day)\b)?/gi;
const UNIT = /(?:(?:\/|per|a|each)\s?|(?:agent|user|seat|member|editor)\s?\/\s?)(?:mo(?:nth)?|yr|year|user|seat|agent|member|editor|site|week|day)\b/i;
/** What you pay for each thing used, or a machine rented by the hour: never what a person pays to begin. */
const USED = /^\s?(?:USD|EUR|GBP|INR)?\s?(?:(?:\/|per|for each|an?|each)\s?(?:(?!mo|yr|year|week|day)\w+ )?(?:outcome|resolution|conversation|ticket|message|email|sms|call|minute|hour|hr|gb|tb|event|request|credit|token|contact|lead|session|page|image|run|task|transaction|order|chat|extra|\d[\d,]*k?)s?\b|(?:\/|per|a)\s?mo(?:nth)?\s[$€£₹]\s?[\d.]+\s?(?:\/|per|an?)\s?(?:hr|hour)\b)/i;
/** The plans have ended, and what follows is bought on top of one. */
const ON_TOP = /\badd[- ]?ons?\b/i;
/** The name of a plan, beside its price. */
const PLAN = /\b(?:plans?|pro|plus|starter|basic|premium|team|business|hobby|growth|scale|personal|essentials?|standard|launch|individual|professional)\b/i;
/** "1,265 00 /mo": the cents stand apart, raised. */
const CENTS = /^\s\d\d(?=\s?(?:\/|per))/i;
/** Right after an amount: it is a size, a saving or somebody's money, never a price. */
const NOT_AFTER = /^\s?(?:[kmb]\b|\+|million|billion|thousand|%|off\b|discount|saved|savings|raised|in (?:revenue|sales|savings|funding)|revenue|mrr\b|arr\b|worth|bonus|credits?\b|cash ?back|gift|prize|reward|refund|budget|valuation|salary)/i;
/** Right before an amount: a receipt, a story, a number that belongs to somebody else. */
const NOT_BEFORE = /(?:\b(?:sub)?total|\border\b.{0,30}|\binvoice.{0,20}|\breceipt.{0,20}|\bsaved?|\bsaving|\braised|\bearn(?:ed|ing|s)?|\bmade|\brevenue|\bsales|\bspent|\bspend(?:ing)?|\bworth|\bfund(?:ed|ing)|\bbalance|\bpaid out|\bpayout|\brefund(?:ed)?|\bbudget|\btax|\bshipping|\bdeposit|\btransfer(?:red)?|\bprofit|\bgrew|\bwas|\binstead of|\bnormally|\bcompared (?:to|with)|\bvs\.?|\bup to|\bover|\bnearly|\balmost|\bmore than)\s?:?\s?$/i;
/** Close before an amount: the price of a part you can add, not of the product. */
const ADDED = /\b(?:add[- ]?ons?|additional|each extra|extra|dedicated|overages?|top[- ]?up|onboarding|expert|consult\w*|training|ip(?:v4)? address(?:es)?)\b[^.$€£₹]{0,40}$/i;
/** Words that sell, near an amount without a unit. */
const SELLS = /\b(?:pricing|prices?|costs?|from|starts? at|starting at|only|just|buy|pay|purchase|one[- ]time|lifetime|once|plan|pro|premium|starter|basic|team|license|licence|upgrade|get it|for|billed|subscription)\b/i;
/** A page that says outright that it is free. "Free trial", "feel free" and "a free account" are not that. */
const FREE = /\b(?:(?:100|completely|totally|entirely|absolutely|always|forever)%? free\b(?! trial)|free (?:forever|for (?:everyone|everybody|life|ever|all|personal use)|of charge|to use|and open[- ]source|, open[- ]source)|(?:it.?s|is|are) (?:and (?:always )?will (?:always |forever )?be |and always was |now |currently |still )?free(?:\s?(?:to use|for (?:everyone|everybody|all|personal)|[.!,;)]|$))|(?:will always|will forever) be free|every (?:single )?feature,? (?:is )?free|costs? (?:you )?nothing|open[- ]source and free)/i;

function amountIn(offer: unknown, depth = 0): { low: number; currency: string; per: string } | null {
  if (depth > 3 || !offer || typeof offer !== 'object') return null;
  if (Array.isArray(offer)) {
    const all = offer.map((o) => amountIn(o, depth + 1)).filter((x): x is NonNullable<typeof x> => x !== null);
    if (!all.length) return null;
    // The smallest one that costs something is where a person starts; all free is free.
    const paid = all.filter((a) => a.low > 0).sort((a, b) => a.low - b.low);
    return paid[0] ?? all[0]!;
  }
  const o = offer as Record<string, unknown>;
  const spec = (Array.isArray(o.priceSpecification) ? o.priceSpecification[0] : o.priceSpecification) as Record<string, unknown> | undefined;
  const raw = o.price ?? o.lowPrice ?? spec?.price;
  if (raw === undefined || raw === null || raw === '') return o.offers ? amountIn(o.offers, depth + 1) : null;
  const low = Number(String(raw).replace(/[^\d.]/g, ''));
  if (!Number.isFinite(low)) return null;
  const unit = String(spec?.unitText ?? spec?.unitCode ?? spec?.billingDuration ?? '');
  const per = /^(?:mon|month|p1m)/i.test(unit) ? '/mo' : /^(?:ann|year|p1y)/i.test(unit) ? '/year' : '';
  return { low, currency: String(o.priceCurrency ?? spec?.priceCurrency ?? ''), per };
}

/** What the page's own data for machines says it sells for. */
export function priceInData(f: Pick<PageFacts, 'jsonLd'>): PriceSeen | null {
  for (const item of f.jsonLd) {
    if (!/^(?:Product|ProductGroup|SoftwareApplication|WebApplication|MobileApplication|Service|Course|Offer|AggregateOffer)$/.test(item.type)) continue;
    const a = amountIn(/Offer$/.test(item.type) ? item.data : item.data.offers);
    if (!a) continue;
    if (a.low === 0) return { text: 'Free', free: true, from: 'data' };
    return { text: `${SIGN[a.currency.toUpperCase()] ?? (a.currency ? `${a.currency} ` : '')}${a.low}${a.per}`, free: false, from: 'data' };
  }
  return null;
}

/** The price in the words people read. A price page and a shop's product page are believed sooner than a front page. */
export function priceInWords(text: string, place: PricePlace): PriceSeen | null {
  const free = FREE.test(text);
  const found: Array<{ text: string; amount: number; unit: boolean }> = [];
  let last = 0;
  // Sixty amounts and more are a rate card: every machine and gigabyte has its own. The first plan on it is the price.
  const rates = place === 'pricing' && [...text.matchAll(MONEY)].length > 60;
  for (const m of text.matchAll(MONEY)) {
    const said = m[0].replace(/[,.]+$/, '');
    const before = text.slice(Math.max(0, m.index - 48), m.index);
    const after = text.slice(m.index + m[0].length, m.index + m[0].length + 40).replace(CENTS, '');
    if (place === 'pricing' && found.some((x) => x.unit) && ON_TOP.test(text.slice(last, m.index))) break;
    last = m.index;
    if (rates && !PLAN.test(text.slice(Math.max(0, m.index - 140), m.index))) continue;
    if (USED.test(after) || USED.test(text.slice(m.index + /^\D*[\d,.]*\d/.exec(m[0])![0].length, m.index + m[0].length + 40))) continue;
    if (!/[1-9]/.test(said) || NOT_AFTER.test(after) || NOT_BEFORE.test(before) || (place === 'pricing' && ADDED.test(before))) continue;
    // "$0.00005 per event" is a rate, not what a person pays to begin.
    const amount = Number(/\d[\d,.]*/.exec(said)![0].replace(/,(?=\d{3})/g, ''));
    if (amount < 0.5) continue;
    const perSomething = UNIT.test(said) || new RegExp(`^\\s?(?:USD|EUR|GBP|INR)?\\s?${UNIT.source}`, 'i').test(after);
    const once = /^\s?(?:USD|EUR|GBP|INR)?\s?(?:one[- ]time|once\b|lifetime|billed)/i.test(after);
    if (place === 'home' && !perSomething && !once) {
      // A front page that says it is free, with money somewhere on it: the money is in a story or a drawing.
      if (free || !SELLS.test(before.slice(-28))) continue;
    }
    const unit = UNIT.test(said) ? '' : (new RegExp(`^\\s?(?:USD|EUR|GBP|INR)?\\s?(${UNIT.source})`, 'i').exec(after)?.[1] ?? '');
    found.push({ text: `${said}${unit ? ` ${unit}` : ''}`.replace(/(\d)(per\b)/i, '$1 $2').replace(/\s*(?:\/|per|\ba\b)\s*month\b/i, '/month').replace(/\s*\/\s*/, '/').replace(/([$€£₹])\s/, '$1'), amount, unit: perSomething || once });
    // On a front page or a product's page the first price is the price. A price page lists plans: the smallest is where people start.
    if (place !== 'pricing' || found.length === 12 || (rates && (perSomething || once))) break;
  }
  // "$24/month" on a price page beats a bare "$5" beside it.
  const first = found.sort((a, b) => Number(b.unit) - Number(a.unit) || a.amount - b.amount)[0];
  if (first) return { text: first.text, free: false, from: 'words' };
  return free ? { text: 'Free', free: true, from: 'words' } : null;
}

/** The page's price: its own data first, then its words. Null when nothing on it is surely a price. */
export function priceOn(f: Pick<PageFacts, 'jsonLd' | 'text'>, place: PricePlace): PriceSeen | null {
  let data = priceInData(f);
  // "$0.99" in the data and "$0.99 per outcome" on the page: the data left out what it is paid for.
  if (data && !data.free) {
    const at = f.text.indexOf(data.text);
    if (at >= 0 && USED.test(f.text.slice(at + data.text.length, at + data.text.length + 40))) data = null;
  }
  // Data that says 0 beside a paid plan in the words: a free plan was marked up. The words name what it costs.
  if (data && !data.free) return data;
  const words = priceInWords(f.text, place);
  if (data?.free) return words && !words.free && place === 'pricing' ? words : data;
  return words;
}
