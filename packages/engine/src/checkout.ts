import { parse } from 'node-html-parser';
import { BROWSER_UA, type Fetcher, type FetchResult } from './http';
import { every, parsePage } from './html';
import { drawsItself } from './plaincopy';
import { allowed, parseRobots } from './robots';
import { BOTS } from './probes';
import { priceInWords } from './price';

/**
 * Can a shopping AI buy from this site? The same road an AI walks: get in, find something to buy, read its price,
 * put it in a cart as a guest, reach the checkout. Stops before payment, and never fills in a form.
 * Without a real browser some of this can't be seen. Then the answer is "can't tell", never a guess.
 */
export type RoadStep = 'door' | 'offer' | 'price' | 'cart' | 'checkout';
export type RoadState = 'pass' | 'fail' | 'unknown';

/** Why a step stopped, in the three ways AIs get stopped, and the plainer ones. */
export type RoadReason =
  | 'bot_check'
  | 'robots'
  | 'refused'
  | 'unreachable'
  | 'broken_page'
  | 'no_offer'
  | 'no_price'
  | 'sold_out'
  | 'no_button'
  | 'signin_wall'
  | 'needs_browser'
  /** the site turned our check away, even as a plain browser, so this step says nothing about AI shoppers yet */
  | 'turned_away';

export interface RoadResult {
  id: RoadStep;
  state: RoadState;
  /** unknown with no reason means an earlier step stopped the walk, so this one was never reached */
  reason?: RoadReason;
  url?: string;
}

export interface RoadSignals {
  /** a Product with an Offer that a machine can read */
  productData: boolean;
  /** Universal Commerce Protocol file */
  ucp: boolean;
  /** Agentic Commerce Protocol file */
  acp: boolean;
  llmsTxt: boolean;
}

export interface CheckoutRoad {
  kind: 'shopify' | 'woocommerce' | 'other';
  product: { name: string; price: string | null; currency: string | null; url: string } | null;
  steps: RoadResult[];
  signals: RoadSignals;
}

const readPage = (html: string, url: string) => parsePage(html, url, { status: 200, ms: 0, xRobots: '', contentType: 'text/html', finalUrl: url, depth: 0 });

const ORDER: RoadStep[] = ['door', 'offer', 'price', 'cart', 'checkout'];
const HEADERS = { 'User-Agent': BROWSER_UA, Accept: 'text/html,application/json;q=0.9,*/*;q=0.8' };
const AGENTS = BOTS.filter((b) => ['ChatGPT-User', 'Claude-User', 'Perplexity-User'].includes(b.token));

/** Answers that mean a robot check stopped us, not a broken page. */
export function isBotCheck(r: Pick<FetchResult, 'status' | 'headers' | 'text'>): boolean {
  if (r.headers.get('cf-mitigated') === 'challenge' || r.headers.get('x-amzn-waf-action')) return true;
  const page = r.text.slice(0, 20_000);
  if (r.status !== 403 && r.status !== 429 && r.status !== 503 && r.status !== 202) return /<title>\s*(Just a moment|Attention Required|Access denied|Robot or human|Are you a (robot|human)|Verify you are human|Pardon Our Interruption)/i.test(page);
  return /cf-chl|challenge-platform|Just a moment|Attention Required|captcha|datadome|perimeterx|px-captcha|incapsula|akamai|Access denied|Robot or human|Pardon Our Interruption/i.test(page);
}

/** A refusal of any kind: a robot check, "forbidden", or "too many requests". */
const REFUSED = new Set([401, 403, 429, 430, 503]);
const turnedAway = (r: Pick<FetchResult, 'status' | 'headers' | 'text'>) => isBotCheck(r) || REFUSED.has(r.status);

const SIGN_IN = /\/(log-?in|sign[-_]?in|sign[-_]?up|register|join|create-account|account(\/login)?|my-account|auth|users\/sign_in)(\/|\?|$)/i;
const SIGN_IN_HOST = /^(auth|login|signin|sso|accounts?)\./i;
const PAY_HOSTS = /(^|\.)(checkout\.stripe\.com|buy\.stripe\.com|checkout\.dodopayments\.com|lemonsqueezy\.com|checkout\.paddle\.com|pay\.paddle\.io|gumroad\.com|rzp\.io|razorpay\.com|paypal\.com|checkout\.shopify\.com|polar\.sh)$/i;
const CHECKOUT_PATH = /\/checkouts?\b/i;
const BUY = /add to (cart|bag|basket)|buy( it)?( now)?\b|order now|subscribe|purchase|check ?out|get (it|started)|start (free|your|my)|try .*free|upgrade/i;

interface ProductFacts {
  name: string;
  price: string | null;
  currency: string | null;
  inStock: boolean | null;
}

function readOffer(offers: unknown): { price: string | null; currency: string | null; stock: string } | null {
  const raw = Array.isArray(offers) ? offers[0] : offers;
  if (!raw || typeof raw !== 'object') return null;
  const o = raw as Record<string, unknown>;
  const spec = (Array.isArray(o.priceSpecification) ? o.priceSpecification[0] : o.priceSpecification) as Record<string, unknown> | undefined;
  const price = o.price ?? o.lowPrice ?? spec?.price ?? null;
  const currency = o.priceCurrency ?? spec?.priceCurrency;
  return {
    price: price === null || price === '' ? null : String(price),
    currency: typeof currency === 'string' ? currency : null,
    stock: typeof o.availability === 'string' ? o.availability : '',
  };
}

function offerIn(data: Record<string, unknown>): ProductFacts | null {
  const list = Array.isArray(data['@graph']) ? (data['@graph'] as Array<Record<string, unknown>>) : [data];
  for (const item of list) {
    const type = item['@type'];
    const types = Array.isArray(type) ? type : [type];
    // A product that comes in sizes and colours may keep its price on each one.
    const variants = Array.isArray(item.hasVariant) ? (item.hasVariant as Array<Record<string, unknown>>) : [];
    const offers = [item.offers, ...variants.map((v) => v.offers)].map(readOffer).filter((o): o is NonNullable<typeof o> => Boolean(o));
    const offer = offers.find((o) => o.price) ?? offers[0] ?? null;
    if (!offer?.price && !types.includes('Product') && !types.includes('ProductGroup')) continue;
    return {
      name: String(item.name ?? ''),
      price: offer?.price ?? null,
      currency: offer?.currency ?? null,
      inStock: offer?.stock ? /InStock|PreOrder|LimitedAvailability/i.test(offer.stock) : null,
    };
  }
  return null;
}

/** What a page says about its product, the way an AI reads it. */
export function readProduct(html: string, url: string): { facts: ProductFacts | null; currency: string | null; visiblePrice: boolean; priceText: string | null; words: number; buttons: string[]; buyLink: string | null; scripted: boolean } {
  const page = readPage(html, url);
  let facts: ProductFacts | null = null;
  for (const j of page.jsonLd) {
    const f = offerIn(j.data);
    if (f && (f.price || !facts)) facts = f;
    if (facts?.price) break;
  }
  const root = parse(html);
  const place = (href: string | null): string | null => {
    if (!href || href.startsWith('#') || /^(javascript|mailto|tel):/i.test(href)) return null;
    try {
      return new URL(href, url).toString();
    } catch {
      return null;
    }
  };
  // Real buttons and links with a name are what an AI's browser can see and press. A <div> that reacts to clicks isn't.
  const named = (el: { text: string; getAttribute: (n: string) => string | undefined }) => (el.getAttribute('aria-label') ?? el.getAttribute('value') ?? el.text).replace(/\s+/g, ' ').trim();
  const pressable = every(root, (el, tag) => tag === 'button' || el.getAttribute('role') === 'button' || (tag === 'a' && el.getAttribute('href') !== undefined) || (tag === 'input' && el.getAttribute('type')?.toLowerCase() === 'submit')).map((el) => ({ name: named(el), to: place(el.getAttribute('href') ?? null) }));
  // A link straight to a payment page counts whatever it's called.
  const toPay = pressable.filter((b) => {
    if (!b.to) return false;
    const u = new URL(b.to);
    return PAY_HOSTS.test(u.hostname) || CHECKOUT_PATH.test(u.pathname);
  });
  const buys = pressable.filter((b) => b.name && b.name.length < 60 && BUY.test(b.name));
  const buttons = [...new Set([...buys, ...toPay].filter((b) => b.name).map((b) => b.name))];
  const buyLink = toPay[0]?.to ?? buys.find((b) => b.to)?.to ?? null;
  return {
    facts,
    currency: facts?.currency ?? /<meta[^>]+(?:og|product):price:currency[^>]+content=["']([A-Za-z]{3})["']/i.exec(html)?.[1] ?? null,
    visiblePrice: priceInWords(page.text, 'product') !== null,
    priceText: priceInWords(page.text, 'product')?.text ?? null,
    words: page.words,
    buttons,
    buyLink,
    scripted: (html.match(/<script[^>]+src=|rel=["']?modulepreload|__NEXT_DATA__|__NUXT__/gi)?.length ?? 0) >= 3,
  };
}

const ok = (id: RoadStep, url?: string): RoadResult => ({ id, state: 'pass', ...(url ? { url } : {}) });
const no = (id: RoadStep, reason: RoadReason, url?: string): RoadResult => ({ id, state: 'fail', reason, ...(url ? { url } : {}) });
const cantTell = (id: RoadStep, url?: string): RoadResult => ({ id, state: 'unknown', reason: 'needs_browser', ...(url ? { url } : {}) });
const notReached = (id: RoadStep): RoadResult => ({ id, state: 'unknown' });

function fromAnswer(id: RoadStep, r: FetchResult): RoadResult | null {
  if (r.status === 0) return no(id, 'unreachable', r.url);
  if (isBotCheck(r)) return no(id, 'bot_check', r.url);
  if (r.status >= 500) return no(id, 'broken_page', r.url);
  if (r.status === 401 || r.status === 403 || r.status === 429) return no(id, 'refused', r.url);
  return null;
}

/** Where a press ends up, keeping the cart's cookies between hops. */
async function follow(fetcher: Fetcher, start: string, cookie = ''): Promise<{ last: FetchResult; cookie: string }> {
  let url = start;
  let cookies = cookie;
  for (let hop = 0; ; hop++) {
    const r = await fetcher(url, { headers: { ...HEADERS, ...(cookies ? { Cookie: cookies } : {}) }, timeoutMs: 15_000, maxBytes: 1_500_000, manual: true });
    const set = r.headers.get('set-cookie');
    if (set) cookies = [cookies, ...set.split(/,(?=\s*[^;=\s]+=)/).map((c) => c.split(';')[0]!.trim())].filter(Boolean).join('; ');
    const to = r.status >= 300 && r.status < 400 ? r.headers.get('location') : null;
    if (!to || hop >= 6) return { last: { ...r, url }, cookie: cookies };
    url = new URL(to, url).toString();
  }
}

/** Where a checkout address ended up, in words we can act on. */
export function judgeCheckout(r: FetchResult): RoadResult {
  const stopped = fromAnswer('checkout', r);
  if (stopped) return stopped;
  const u = new URL(r.url);
  if (SIGN_IN.test(u.pathname) || SIGN_IN_HOST.test(u.hostname)) return no('checkout', 'signin_wall', r.url);
  if (PAY_HOSTS.test(u.hostname) || CHECKOUT_PATH.test(u.pathname)) return r.status < 400 ? ok('checkout', r.url) : no('checkout', 'broken_page', r.url);
  if (r.status === 404) return no('checkout', 'broken_page', r.url);
  return cantTell('checkout', r.url);
}

/** Keeps pressing the next buy button, three presses at most, until it meets a checkout or a wall. */
async function reachCheckout(fetcher: Fetcher, start: string): Promise<RoadResult> {
  const pressed = new Set<string>();
  let at: string | null = start;
  let judged = cantTell('checkout', start);
  while (at && !pressed.has(at) && pressed.size < 3) {
    pressed.add(at);
    const { last } = await follow(fetcher, at);
    judged = judgeCheckout(last);
    if (judged.state !== 'unknown' || last.status !== 200) return judged;
    at = readProduct(last.text, last.url).buyLink;
  }
  return judged;
}

interface Found {
  kind: CheckoutRoad['kind'];
  url: string;
  name: string;
  price: string | null;
  currency: string | null;
  inStock: boolean | null;
  /** an address that puts this in a cart, as a guest */
  cart: string | null;
  html: string;
  /** how the product page answered, when it didn't open */
  pageStatus?: number;
}

type ShopifyProduct = { title?: string; handle?: string; variants?: Array<{ id?: number; available?: boolean; price?: string }> };

/** A busy store usually answers a moment later. */
async function askTwice(fetcher: Fetcher, url: string, opts: Parameters<Fetcher>[1]): Promise<FetchResult> {
  const first = await fetcher(url, opts);
  if (![429, 430, 500, 502, 503, 504].includes(first.status)) return first;
  await new Promise((done) => setTimeout(done, 2500));
  return fetcher(url, opts);
}

const SHOPIFY_HOME = /cdn\.shopify\.com|Shopify\.(theme|shop)\b/;

const jsonOf = <T>(text: string): T | null => {
  if (!text.trim().startsWith('{')) return null;
  try {
    return JSON.parse(text) as T;
  } catch {
    return null;
  }
};

async function shopifyProduct(origin: string, homeHtml: string, fetcher: Fetcher): Promise<Found | null> {
  const r = await askTwice(fetcher, `${origin}/products.json?limit=30`, { headers: HEADERS, timeoutMs: 12_000, maxBytes: 3_000_000 });
  let products = (r.status === 200 ? jsonOf<{ products?: ShopifyProduct[] }>(r.text)?.products : null) ?? [];
  if (!products.length) {
    // Some stores hide their list, or turn us away for a moment, but each product still answers on its own.
    const handle = SHOPIFY_HOME.test(homeHtml) ? /\/products\/([a-z0-9][\w%-]*)/i.exec(homeHtml)?.[1] : null;
    if (!handle) return null;
    const one = await askTwice(fetcher, `${origin}/products/${handle}.js`, { headers: HEADERS, timeoutMs: 12_000, maxBytes: 1_000_000 });
    const p = one.status === 200 ? jsonOf<{ title?: string; variants?: Array<{ id?: number; available?: boolean; price?: number }> }>(one.text) : null;
    if (!p) return shopifyPage(origin, handle, fetcher);
    products = [{ title: p.title, handle, variants: p.variants?.map((v) => ({ id: v.id, available: v.available, price: typeof v.price === 'number' ? (v.price / 100).toFixed(2) : undefined })) }];
  }
  // Not every store says what's in stock here, so only a plain "no" counts as sold out.
  const pick = products.find((p) => p.variants?.some((v) => v.available !== false)) ?? products[0]!;
  const variant = pick.variants?.find((v) => v.available !== false) ?? pick.variants?.[0];
  const url = `${origin}/products/${pick.handle}`;
  const page = await askTwice(fetcher, url, { headers: HEADERS, timeoutMs: 12_000, maxBytes: 2_500_000 });
  return { kind: 'shopify', url, name: pick.title ?? '', price: variant?.price ?? null, currency: null, inStock: variant?.available ?? null, cart: variant?.id && variant.available !== false ? `${origin}/cart/${variant.id}:1` : null, html: page.status === 200 ? page.text : '', pageStatus: page.status };
}

/** The product page as a person sees it: its product data, and the variant its own Add to cart form would send. */
async function shopifyPage(origin: string, handle: string, fetcher: Fetcher): Promise<Found> {
  const url = `${origin}/products/${handle}`;
  const page = await askTwice(fetcher, url, { headers: HEADERS, timeoutMs: 12_000, maxBytes: 2_500_000 });
  const html = page.status === 200 ? page.text : '';
  const facts = html ? readProduct(html, page.url || url).facts : null;
  const form = /name=["']id["'][^>]*value=["'](\d{6,})["']|value=["'](\d{6,})["'][^>]*name=["']id["']/.exec(html);
  const id = form?.[1] ?? form?.[2] ?? /[?&]variant=(\d{6,})/.exec(html)?.[1] ?? null;
  return { kind: 'shopify', url, name: facts?.name ?? '', price: facts?.price ?? null, currency: facts?.currency ?? null, inStock: facts?.inStock ?? null, cart: id && facts?.inStock !== false ? `${origin}/cart/${id}:1` : null, html, pageStatus: page.status };
}

async function wooProduct(origin: string, fetcher: Fetcher): Promise<Found | null> {
  const r = await fetcher(`${origin}/wp-json/wc/store/v1/products?per_page=30`, { headers: HEADERS, timeoutMs: 12_000, maxBytes: 2_000_000 });
  if (r.status !== 200 || !r.text.trim().startsWith('[')) return null;
  let products: Array<{ id?: number; type?: string; name?: string; permalink?: string; is_purchasable?: boolean; is_in_stock?: boolean; prices?: { price?: string; currency_code?: string; currency_minor_unit?: number } }> = [];
  try {
    products = JSON.parse(r.text) as typeof products;
  } catch {
    return null;
  }
  // A product with sizes to choose can't go in a cart from one address, so try a plain one first.
  const buyable = products.filter((p) => p.is_purchasable && p.is_in_stock);
  const pick = buyable.find((p) => p.type === 'simple') ?? buyable[0] ?? products[0];
  if (!pick?.permalink) return null;
  const page = await fetcher(pick.permalink, { headers: HEADERS, timeoutMs: 12_000, maxBytes: 2_500_000 });
  const minor = pick.prices?.currency_minor_unit ?? 2;
  const price = pick.prices?.price ? (Number(pick.prices.price) / 10 ** minor).toFixed(minor) : null;
  return { kind: 'woocommerce', url: pick.permalink, name: pick.name ?? '', price, currency: pick.prices?.currency_code ?? null, inStock: pick.is_in_stock ?? null, cart: pick.is_purchasable && pick.is_in_stock ? `${origin}/?add-to-cart=${pick.id}` : null, html: page.status === 200 ? page.text : '', pageStatus: page.status };
}

const LOOKS_LIKE_OFFER = /\/(products?|shop|store|pricing|plans?|buy|subscribe|order|collections?|catalog|courses?|tickets?|booking)(\/|$)/i;

const ONE_PRODUCT = /\/products?\/[^/]+/i;

/** Any other site: the links from its home page that look like something to buy, then the home page itself. */
async function otherProduct(origin: string, homeHtml: string, homeUrl: string, fetcher: Fetcher): Promise<Found | null> {
  const home = readPage(homeHtml, homeUrl);
  const offerLinks = [...new Set(home.links.filter((l) => l.internal && LOOKS_LIKE_OFFER.test(new URL(l.href, homeUrl).pathname)).map((l) => new URL(l.href, homeUrl).toString().split('#')[0]!))];
  // One real product tells more than a page that lists many.
  const links = [...offerLinks.filter((u) => ONE_PRODUCT.test(new URL(u).pathname)).slice(0, 2), ...offerLinks.filter((u) => !ONE_PRODUCT.test(new URL(u).pathname))].slice(0, 6);
  const tried = [...links, `${origin}/pricing`].filter((u, i, all) => all.indexOf(u) === i).slice(0, 6);
  // Without product data, the price is the first one a person reads on the page, as written there.
  const asFound = (seen: ReturnType<typeof readProduct>, url: string, html: string): Found => ({ kind: 'other', url, name: seen.facts?.name ?? '', price: seen.facts?.price ?? seen.priceText, currency: seen.facts?.currency ?? null, inStock: seen.facts?.inStock ?? null, cart: seen.buyLink, html });
  let plain: Found | null = null;
  for (const url of tried) {
    const r = await fetcher(url, { headers: HEADERS, timeoutMs: 12_000, maxBytes: 2_500_000 });
    if (r.status !== 200) continue;
    const seen = readProduct(r.text, r.url || url);
    if (seen.facts) return asFound(seen, r.url || url, r.text);
    if (!plain && (seen.visiblePrice || seen.buttons.length)) plain = asFound(seen, r.url || url, r.text);
  }
  if (plain) return plain;
  const seen = readProduct(homeHtml, homeUrl);
  // A lone "Subscribe" on a home page is usually a newsletter, not something to buy.
  return seen.facts || seen.visiblePrice || seen.buttons.some((b) => !/^subscribe\b/i.test(b)) ? asFound(seen, homeUrl, homeHtml) : null;
}

async function exists(url: string, fetcher: Fetcher, json: boolean): Promise<boolean> {
  const r = await fetcher(url, { headers: HEADERS, timeoutMs: 8_000, maxBytes: 200_000 });
  if (r.status !== 200 || /<html/i.test(r.text.slice(0, 300))) return false;
  if (!json) return r.text.trim().length > 0;
  try {
    return typeof JSON.parse(r.text) === 'object';
  } catch {
    return false;
  }
}

/**
 * Walk the road. Every step after the first failure is still looked at when it can be, because an owner wants the whole list at once.
 * For a rival's site, only look: public pages, no cart, and never asking as if we were an AI.
 */
export async function checkCheckout(start: string, fetcher: Fetcher, opts: { rival?: boolean } = {}): Promise<CheckoutRoad> {
  const steps = new Map<RoadStep, RoadResult>();
  const home = await fetcher(`${start}/`, { headers: HEADERS, timeoutMs: 15_000, maxBytes: 2_500_000 });
  // Sites often move to their www address or back. Everything after this uses where the site really lives.
  const homeUrl = home.status === 200 && home.url ? home.url : `${start}/`;
  const origin = new URL(homeUrl).origin;

  // ---- the door
  const stoppedAtDoor = fromAnswer('door', home);
  if (stoppedAtDoor) steps.set('door', stoppedAtDoor);
  else {
    const robotsRes = await fetcher(`${origin}/robots.txt`, { timeoutMs: 8_000, maxBytes: 500_000 });
    const robots = robotsRes.status === 200 && !/<html/i.test(robotsRes.text.slice(0, 500)) ? parseRobots(robotsRes.text) : null;
    const shut = robots ? AGENTS.find((a) => !allowed(robots, a.token, '/')) : undefined;
    if (shut) steps.set('door', no('door', 'robots', `${origin}/robots.txt`));
    else if (opts.rival) steps.set('door', ok('door', `${origin}/`));
    // Otherwise the door is asked last, as AI shoppers: a store that blocks them may block every visit from us for a while.
  }

  // ---- something to buy
  const homeHtml = home.status === 200 ? home.text : '';
  const found = (await shopifyProduct(origin, homeHtml, fetcher)) ?? (await wooProduct(origin, fetcher)) ?? (homeHtml ? await otherProduct(origin, homeHtml, homeUrl, fetcher) : null);
  const seen = found?.html ? readProduct(found.html, found.url) : null;
  const facts = seen?.facts ?? null;
  const refusedPage = Boolean(found && !found.html && found.pageStatus !== undefined && REFUSED.has(found.pageStatus));
  const jsOnly = Boolean(found && seen && seen.words < 40);
  if (found) steps.set('offer', ok('offer', found.url));
  else if (homeHtml) steps.set('offer', readPage(homeHtml, homeUrl).words < 40 || drawsItself(homeHtml) ? cantTell('offer', homeUrl) : no('offer', 'no_offer'));
  else steps.set('offer', steps.get('door')?.state === 'fail' ? notReached('offer') : no('offer', 'unreachable'));

  // ---- its price, as an AI reads it
  if (!found) steps.set('price', notReached('price'));
  else {
    const price = found.price ?? facts?.price ?? null;
    if (found.inStock === false && facts?.inStock !== true) steps.set('price', no('price', 'sold_out', found.url));
    else if (price || seen?.visiblePrice) steps.set('price', ok('price', found.url));
    // A page that didn't open says nothing about its price.
    else if (!found.html) steps.set('price', { id: 'price', state: 'unknown', reason: refusedPage ? 'turned_away' : 'unreachable', url: found.url });
    else if (jsOnly) steps.set('price', cantTell('price', found.url));
    else steps.set('price', no('price', 'no_price', found.url));
  }

  // ---- a cart, then the checkout
  if (!found || opts.rival) {
    steps.set('cart', notReached('cart'));
    steps.set('checkout', notReached('checkout'));
  } else if (found.kind === 'shopify' || found.kind === 'woocommerce') {
    if (!found.cart) {
      // Sold out only when the store says so. A page that turned us away says nothing. Otherwise choosing a size or colour is up to the page's scripts.
      steps.set('cart', found.inStock === false ? no('cart', 'sold_out', found.url) : refusedPage ? { id: 'cart', state: 'unknown', reason: 'turned_away', url: found.url } : cantTell('cart', found.url));
      steps.set('checkout', notReached('checkout'));
    } else {
      const added = await follow(fetcher, found.cart);
      const stopped = fromAnswer('cart', added.last);
      if (stopped) {
        steps.set('cart', stopped);
        steps.set('checkout', notReached('checkout'));
      } else if (found.kind === 'shopify') {
        // One address does both: it puts the item in a cart and goes on to the checkout.
        steps.set('cart', added.last.status < 400 ? ok('cart', found.cart) : no('cart', 'broken_page', found.cart));
        steps.set('checkout', judgeCheckout(added.last));
      } else {
        const inCart = /woocommerce_items_in_cart=1/.test(added.cookie);
        steps.set('cart', inCart ? ok('cart', found.cart) : cantTell('cart', found.cart));
        steps.set('checkout', inCart ? judgeCheckout((await follow(fetcher, `${origin}/checkout/`, added.cookie)).last) : notReached('checkout'));
      }
    }
  } else if (jsOnly) {
    steps.set('cart', cantTell('cart', found.url));
    steps.set('checkout', notReached('checkout'));
  } else if (!seen?.buttons.length) {
    // Scripts may draw the button later, so "none here" is only sure on a page that has no scripts to speak of.
    steps.set('cart', seen?.scripted || drawsItself(found.html ?? '') ? cantTell('cart', found.url) : no('cart', 'no_button', found.url));
    steps.set('checkout', notReached('checkout'));
  } else {
    steps.set('cart', ok('cart', found.url));
    steps.set('checkout', found.cart ? await reachCheckout(fetcher, found.cart) : cantTell('checkout', found.url));
  }

  // ---- the door, as AI shoppers: one at a time, and done at the first one turned away
  if (!steps.has('door')) {
    let refused: FetchResult | undefined;
    for (const a of AGENTS.filter((x) => x.ua)) {
      const r = await fetcher(`${origin}/`, { headers: { 'User-Agent': a.ua! }, timeoutMs: 10_000, maxBytes: 200_000 });
      if (isBotCheck(r) || r.status === 401 || r.status === 403 || r.status === 429) {
        refused = r;
        break;
      }
    }
    // Turned away as an AI shopper: is it AI shoppers, or anyone asking from our address right now? Ask once as a browser.
    const asPerson = refused ? await fetcher(`${origin}/`, { headers: HEADERS, timeoutMs: 10_000, maxBytes: 200_000 }) : null;
    if (!refused) steps.set('door', ok('door', `${origin}/`));
    else if (asPerson && turnedAway(asPerson)) steps.set('door', { id: 'door', state: 'unknown', reason: 'turned_away', url: `${origin}/` });
    else steps.set('door', no('door', isBotCheck(refused) ? 'bot_check' : 'refused', `${origin}/`));
  }

  const [ucp, acp, llmsTxt] = await Promise.all([exists(`${origin}/.well-known/ucp`, fetcher, true), exists(`${origin}/.well-known/acp.json`, fetcher, true), exists(`${origin}/llms.txt`, fetcher, false)]);
  return {
    kind: found?.kind ?? 'other',
    // A price read off the page already says its currency ("$9/mo").
    product: found ? { name: found.name || facts?.name || '', price: found.price ?? facts?.price ?? null, currency: found.currency ?? (found.price && /[$€£₹]/.test(found.price) ? null : (seen?.currency ?? null)), url: found.url } : null,
    steps: ORDER.map((id) => steps.get(id) ?? notReached(id)),
    signals: { productData: Boolean(facts?.price), ucp, acp, llmsTxt },
  };
}
