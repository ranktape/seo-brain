import { describe, expect, test } from 'bun:test';
import { checkCheckout, isBotCheck, judgeCheckout, readProduct } from './checkout';
import type { Fetcher, FetchResult } from './http';
import { putBack } from './plaincopy';

type Page = { status?: number; text?: string; location?: string; headers?: Record<string, string> };
const ORIGIN = 'https://shop.example';

function site(pages: Record<string, Page>): { fetcher: Fetcher; asked: string[] } {
  const asked: string[] = [];
  const fetcher: Fetcher = async (url, opts) => {
    asked.push(url);
    const p = pages[url.replace(ORIGIN, '')] ?? pages[url] ?? { status: 404, text: 'not found' };
    const headers = new Headers(p.headers ?? {});
    if (p.location) headers.set('location', p.location);
    const r: FetchResult = { status: p.status ?? (p.location ? 302 : 200), url, headers, text: p.text ?? '', ms: 1, redirected: false };
    if (p.location && !opts?.manual) return fetcher(new URL(p.location, url).toString(), opts);
    return r;
  };
  return { fetcher, asked };
}

const words = 'Good honest words about the thing we sell here, written for people who want to know what it does and who it is for. '.repeat(6);
const PRODUCT_HTML = `<html><head><title>Boots</title><script type="application/ld+json">{"@type":"Product","name":"Boots","offers":{"@type":"Offer","price":"49.00","priceCurrency":"USD","availability":"https://schema.org/InStock"}}</script></head><body><h1>Boots</h1><p>${words}</p><button>Add to cart</button></body></html>`;
const state = (road: Awaited<ReturnType<typeof checkCheckout>>) => Object.fromEntries(road.steps.map((s) => [s.id, s.reason ? `${s.state}:${s.reason}` : s.state]));

describe('the road to a purchase', () => {
  test('a healthy Shopify store passes every step, with a guest cart', async () => {
    const { fetcher, asked } = site({
      '/': { text: `<html><body><p>${words}</p></body></html>` },
      '/products.json?limit=30': { text: JSON.stringify({ products: [{ title: 'Boots', handle: 'boots', variants: [{ id: 42, available: true, price: '49.00' }] }] }) },
      '/products/boots': { text: PRODUCT_HTML },
      '/cart/42:1': { location: '/checkouts/cn/abc' },
      '/checkouts/cn/abc': { text: '<html><body>Contact information. Shipping address.</body></html>' },
      '/llms.txt': { text: '# Shop' },
      '/.well-known/ucp': { text: '{"ucp":{}}' },
    });
    const road = await checkCheckout(ORIGIN, fetcher);
    expect(state(road)).toEqual({ door: 'pass', offer: 'pass', price: 'pass', cart: 'pass', checkout: 'pass' });
    expect(road.kind).toBe('shopify');
    expect(road.product).toMatchObject({ name: 'Boots', price: '49.00' });
    expect(road.signals).toEqual({ productData: true, ucp: true, acp: false, llmsTxt: true });
    expect(asked).toContain(`${ORIGIN}/cart/42:1`);
  });

  test('a sign-in wall at checkout is named', async () => {
    const { fetcher } = site({
      '/': { text: `<html><body><p>${words}</p></body></html>` },
      '/products.json?limit=30': { text: JSON.stringify({ products: [{ title: 'Boots', handle: 'boots', variants: [{ id: 42, available: true, price: '49.00' }] }] }) },
      '/products/boots': { text: PRODUCT_HTML },
      '/cart/42:1': { location: '/account/login?checkout=1' },
      '/account/login?checkout=1': { text: '<html><body>Sign in</body></html>' },
    });
    expect(state(await checkCheckout(ORIGIN, fetcher)).checkout).toBe('fail:signin_wall');
  });

  test('a robot check at the door says so, and nothing later pretends to know', async () => {
    const { fetcher } = site({ '/': { status: 403, text: '<title>Just a moment...</title><div class="cf-chl">x</div>' } });
    const s = state(await checkCheckout(ORIGIN, fetcher));
    expect(s.door).toBe('fail:bot_check');
    expect(s.offer).toBe('unknown');
    expect(s.cart).toBe('unknown');
  });

  test('robots.txt that shuts out AI shoppers fails the door', async () => {
    const { fetcher } = site({ '/': { text: `<html><body><p>${words}</p></body></html>` }, '/robots.txt': { text: 'User-agent: ChatGPT-User\nDisallow: /' } });
    expect(state(await checkCheckout(ORIGIN, fetcher)).door).toBe('fail:robots');
  });

  test('software with a pricing page: a sign-up wall is what stops an AI, and that gets said', async () => {
    const { fetcher } = site({
      '/': { text: `<html><body><a href="/pricing">Pricing</a><p>${words}</p></body></html>` },
      '/pricing': { text: `<html><body><h1>Plans</h1><p>Pro is $19 a month. ${words}</p><a href="/signup">Get started</a></body></html>` },
      '/signup': { text: '<html><body>Create your account</body></html>' },
    });
    const road = await checkCheckout(ORIGIN, fetcher);
    expect(state(road)).toEqual({ door: 'pass', offer: 'pass', price: 'pass', cart: 'pass', checkout: 'fail:signin_wall' });
    expect(road.signals.productData).toBe(false);
  });

  test('a link straight to a payment page passes', async () => {
    const { fetcher } = site({
      '/': { text: `<html><body><a href="/pricing">Pricing</a><p>${words}</p></body></html>` },
      '/pricing': { text: `<html><body><h1>Plans</h1><p>$19 a month. ${words}</p><a href="https://buy.stripe.com/abc">Buy now</a></body></html>` },
      'https://buy.stripe.com/abc': { text: '<html><body>Pay</body></html>' },
    });
    expect(state(await checkCheckout(ORIGIN, fetcher)).checkout).toBe('pass');
  });

  test("a page that's empty until scripts run is \"can't tell\", never a failure", async () => {
    const { fetcher } = site({
      '/': { text: '<html><body><a href="/pricing">Pricing</a><div id="root"></div></body></html>' },
      '/pricing': { text: '<html><body><a href="/signup">Get started</a><div id="root"></div></body></html>' },
    });
    const s = state(await checkCheckout(ORIGIN, fetcher));
    expect(s.price).toBe('unknown:needs_browser');
    expect(s.cart).toBe('unknown:needs_browser');
  });

  test('sold out everywhere is named', async () => {
    const { fetcher } = site({
      '/': { text: `<html><body><p>${words}</p></body></html>` },
      '/products.json?limit=30': { text: JSON.stringify({ products: [{ title: 'Boots', handle: 'boots', variants: [{ id: 42, available: false, price: '49.00' }] }] }) },
      '/products/boots': { text: PRODUCT_HTML.replace('InStock', 'OutOfStock') },
    });
    const s = state(await checkCheckout(ORIGIN, fetcher));
    expect(s.price).toBe('fail:sold_out');
    expect(s.cart).toBe('fail:sold_out');
  });
});

describe('what real sites do', () => {
  test('a site that sells from its home page is still walked', async () => {
    const { fetcher } = site({
      '/': { text: `<html><body><p>Pro is $19 a month. ${words}</p><a href="https://buy.stripe.com/abc">Get lifetime access</a></body></html>` },
      'https://buy.stripe.com/abc': { text: '<html><body>Pay</body></html>' },
    });
    expect(state(await checkCheckout(ORIGIN, fetcher))).toEqual({ door: 'pass', offer: 'pass', price: 'pass', cart: 'pass', checkout: 'pass' });
  });

  test('an app that draws itself is not said to sell nothing: its buttons are not in what we were given', async () => {
    // The words are its host's plain copy (plaincopy.ts). A button that is no link is left out of such a copy.
    const filled = putBack('<html><body><div id="root"></div><script src="/a.js"></script></body></html>', `# Boots\n\n${words}\n\nAdd to cart`);
    const { fetcher } = site({ '/': { text: filled } });
    expect(state(await checkCheckout(ORIGIN, fetcher)).offer).toBe('unknown:needs_browser');
  });

  test('a lone Subscribe on a blog is not something to buy, and what comes after is not reached', async () => {
    const { fetcher } = site({ '/': { text: `<html><body><p>${words}</p><button>Subscribe</button></body></html>` } });
    expect(state(await checkCheckout(ORIGIN, fetcher))).toEqual({ door: 'pass', offer: 'fail:no_offer', price: 'unknown', cart: 'unknown', checkout: 'unknown' });
  });

  test('a site that moves to its www address keeps its links', async () => {
    const www = 'https://www.shop.example';
    const { fetcher, asked } = site({
      '/': { location: `${www}/` },
      [`${www}/`]: { text: `<html><body><a href="/pricing">Pricing</a><p>${words}</p></body></html>` },
      [`${www}/pricing`]: { text: `<html><body><p>$19 a month. ${words}</p><a href="${www}/signup">Get started</a></body></html>` },
      [`${www}/signup`]: { text: '<html><body>Create your account</body></html>' },
    });
    const road = await checkCheckout(ORIGIN, fetcher);
    expect(asked).toContain(`${www}/pricing`);
    expect(road.product?.url).toBe(`${www}/pricing`);
    expect(state(road).checkout).toBe('fail:signin_wall');
  });

  test('a button that scripts may draw later is "can\'t tell", on a plain page it is a failure', async () => {
    const page = (scripts: string) => ({
      '/': { text: `<html><body><a href="/products/boots">Boots</a><p>${words}</p></body></html>` },
      '/products/boots': { text: `<html><head>${scripts}</head><body><p>$49. ${words}</p></body></html>` },
    });
    const scripted = '<script src="/a.js"></script><script src="/b.js"></script><script src="/c.js"></script>';
    expect(state(await checkCheckout(ORIGIN, site(page(scripted)).fetcher)).cart).toBe('unknown:needs_browser');
    expect(state(await checkCheckout(ORIGIN, site(page('')).fetcher)).cart).toBe('fail:no_button');
  });

  test('presses on through a page in between, and spots a sign-in on its own address', async () => {
    const { fetcher } = site({
      '/': { text: `<html><body><a href="/pricing">Pricing</a><p>${words}</p></body></html>` },
      '/pricing': { text: `<html><body><p>$19. ${words}</p><a href="/get">Get started</a></body></html>` },
      '/get': { text: '<html><body><a href="https://accounts.google.com/o/oauth2">Get started with Google</a></body></html>' },
      'https://accounts.google.com/o/oauth2': { text: 'Sign in' },
    });
    expect(state(await checkCheckout(ORIGIN, fetcher)).checkout).toBe('fail:signin_wall');
  });

  test('two buy buttons that point at each other do not walk forever', async () => {
    const { fetcher, asked } = site({
      '/': { text: `<html><body><a href="/pricing">Pricing</a><p>${words}</p></body></html>` },
      '/pricing': { text: `<html><body><p>$19. ${words}</p><a href="/a">Get started</a></body></html>` },
      '/a': { text: '<html><body><a href="/b">Get started</a></body></html>' },
      '/b': { text: '<html><body><a href="/a">Get started</a></body></html>' },
    });
    expect(state(await checkCheckout(ORIGIN, fetcher)).checkout).toBe('unknown:needs_browser');
    expect(asked.filter((u) => u === `${ORIGIN}/a`).length).toBe(1);
  });

  test('a Shopify store that hides its list still gets walked, one product at a time', async () => {
    const { fetcher } = site({
      '/': { text: `<html><head><script src="https://cdn.shopify.com/x.js"></script></head><body><a href="/products/boots">Boots</a><p>${words}</p></body></html>` },
      '/products.json?limit=30': { status: 403, text: 'no' },
      '/products/boots.js': { text: JSON.stringify({ title: 'Boots', variants: [{ id: 42, available: true, price: 4900 }] }) },
      '/products/boots': { text: PRODUCT_HTML },
      '/cart/42:1': { location: '/checkouts/cn/abc' },
      '/checkouts/cn/abc': { text: '<html><body>Contact</body></html>' },
    });
    const road = await checkCheckout(ORIGIN, fetcher);
    expect(road.kind).toBe('shopify');
    expect(road.product).toMatchObject({ name: 'Boots', price: '49.00' });
    expect(state(road).checkout).toBe('pass');
  });

  test('a Shopify store that turns us away for a moment is still a store: its product page tells the rest', async () => {
    const page = PRODUCT_HTML.replace('<button>Add to cart</button>', '<form action="/cart/add"><input type="hidden" name="id" value="4242424242"><button>Add to cart</button></form>');
    const { fetcher, asked } = site({
      '/': { text: `<html><head><script src="https://cdn.shopify.com/x.js"></script></head><body><a href="/products/boots">Boots</a><p>${words}</p></body></html>` },
      '/products.json?limit=30': { status: 403, text: 'no' },
      '/products/boots.js': { status: 403, text: 'no' },
      '/products/boots': { text: page },
      '/cart/4242424242:1': { location: '/checkouts/cn/abc' },
      '/checkouts/cn/abc': { text: '<html><body>Contact</body></html>' },
    });
    const road = await checkCheckout(ORIGIN, fetcher);
    expect(road.kind).toBe('shopify');
    expect(road.product).toMatchObject({ name: 'Boots', price: '49.00', url: `${ORIGIN}/products/boots` });
    expect(state(road)).toEqual({ door: 'pass', offer: 'pass', price: 'pass', cart: 'pass', checkout: 'pass' });
    expect(asked).not.toContain(`${ORIGIN}/pricing`);
  });

  test("a product page that turns us away says nothing about its price or stock", async () => {
    const { fetcher } = site({
      '/': { text: `<html><head><script src="https://cdn.shopify.com/x.js"></script></head><body><a href="/products/boots">Boots</a><p>${words}</p></body></html>` },
      '/products.json?limit=30': { status: 403, text: 'no' },
      '/products/boots.js': { status: 403, text: 'no' },
      '/products/boots': { status: 403, text: 'no' },
    });
    const road = await checkCheckout(ORIGIN, fetcher);
    expect(road.kind).toBe('shopify');
    expect(state(road)).toMatchObject({ offer: 'pass', price: 'unknown:turned_away', cart: 'unknown:turned_away', checkout: 'unknown' });
    // A page that is simply missing is a different thing.
    const gone = await checkCheckout(ORIGIN, site({ '/': { text: `<html><head><script src="https://cdn.shopify.com/x.js"></script></head><body><a href="/products/boots">Boots</a><p>${words}</p></body></html>` } }).fetcher);
    expect(state(gone).price).toBe('unknown:unreachable');
  });

  test('a site that turns everyone away from our address is "turned away", not a robot check on AI shoppers', async () => {
    let browserAllowed = true;
    const page = `<html><body><p>$19 ${words}</p><a href="/buy">Buy now</a></body></html>`;
    const fetcher: Fetcher = async (url, o) => {
      const ai = /ChatGPT|Claude|Perplexity/.test(o?.headers?.['User-Agent'] ?? '');
      const blocked = ai || (!browserAllowed && url === `${ORIGIN}/`);
      const text = blocked ? '<title>Just a moment...</title>' : url === `${ORIGIN}/` ? page : '';
      return { status: blocked ? 403 : url === `${ORIGIN}/` ? 200 : 404, url, headers: new Headers(), text, ms: 1, redirected: false };
    };
    // Only AI shoppers are turned away: that's a fact about the site.
    expect(state(await checkCheckout(ORIGIN, fetcher)).door).toBe('fail:bot_check');
    // A browser is turned away as well: it says nothing about AI shoppers.
    const first = fetcher;
    let homeAsked = 0;
    const later: Fetcher = async (url, o) => {
      if (url === `${ORIGIN}/` && !/ChatGPT|Claude|Perplexity/.test(o?.headers?.['User-Agent'] ?? '') && ++homeAsked > 1) browserAllowed = false;
      return first(url, o);
    };
    expect(state(await checkCheckout(ORIGIN, later)).door).toBe('unknown:turned_away');
  });

  test("AI shoppers are asked last, so a store that blocks them can't spoil the rest of the walk", async () => {
    const order: string[] = [];
    const { fetcher: base } = site({
      '/': { text: `<html><body><p>${words}</p></body></html>` },
      '/products.json?limit=30': { text: JSON.stringify({ products: [{ title: 'Boots', handle: 'boots', variants: [{ id: 42, available: true, price: '49.00' }] }] }) },
      '/products/boots': { text: PRODUCT_HTML },
      '/cart/42:1': { location: '/checkouts/cn/abc' },
      '/checkouts/cn/abc': { text: '<html><body>Contact</body></html>' },
    });
    const fetcher: Fetcher = async (url, o) => {
      order.push(/ChatGPT|Claude|Perplexity/.test(o?.headers?.['User-Agent'] ?? '') ? 'ai' : url.replace(ORIGIN, ''));
      return base(url, o);
    };
    const road = await checkCheckout(ORIGIN, fetcher);
    expect(order.indexOf('ai')).toBeGreaterThan(order.indexOf('/checkouts/cn/abc'));
    expect(state(road).door).toBe('pass');
  });

  test('without product data, the price is the one a person reads, as written', async () => {
    const { fetcher } = site({
      '/': { text: `<html><body><a href="/pricing">Pricing</a><p>${words}</p></body></html>` },
      '/pricing': { text: `<html><head><meta property="og:price:currency" content="USD"></head><body><h1>Plans</h1><p>Starter $9/mo. Business $19/mo. ${words}</p><a href="https://buy.stripe.com/x">Start free trial</a></body></html>` },
    });
    const road = await checkCheckout(ORIGIN, fetcher);
    expect(road.product).toMatchObject({ price: '$9/mo', currency: null, url: `${ORIGIN}/pricing` });
    expect(road.signals.productData).toBe(false);
  });

  test('a busy store gets asked again', async () => {
    let tries = 0;
    const list = JSON.stringify({ products: [{ title: 'Boots', handle: 'boots', variants: [{ id: 42, available: true, price: '49.00' }] }] });
    const { fetcher: base } = site({
      '/': { text: `<html><body><p>${words}</p></body></html>` },
      '/products.json?limit=30': { text: list },
      '/products/boots': { text: PRODUCT_HTML },
    });
    const fetcher: Fetcher = async (url, o) => {
      if (url.includes('products.json') && ++tries === 1) return { status: 429, url, headers: new Headers(), text: '', ms: 1, redirected: false };
      return base(url, o);
    };
    const road = await checkCheckout(ORIGIN, fetcher);
    expect(tries).toBe(2);
    expect(road.kind).toBe('shopify');
  });

  test('one real product comes before a page that lists many', async () => {
    const { fetcher, asked } = site({
      '/': { text: `<html><body><a href="/collections/all">All</a><a href="/products/boots">Boots</a><p>${words}</p></body></html>` },
      '/collections/all': { text: `<html><body><p>$10 $20 ${words}</p></body></html>` },
      '/products/boots': { text: PRODUCT_HTML },
    });
    const road = await checkCheckout(ORIGIN, fetcher);
    expect(road.product).toMatchObject({ name: 'Boots', price: '49.00' });
    expect(asked).not.toContain(`${ORIGIN}/collections/all`);
  });

  test('WooCommerce picks a product that can go in a cart from one address', async () => {
    const { fetcher, asked } = site({
      '/': { text: `<html><body><p>${words}</p></body></html>` },
      '/wp-json/wc/store/v1/products?per_page=30': {
        text: JSON.stringify([
          { id: 1, type: 'variable', name: 'Sizes', permalink: `${ORIGIN}/p/1`, is_purchasable: true, is_in_stock: true },
          { id: 2, type: 'simple', name: 'Plain', permalink: `${ORIGIN}/p/2`, is_purchasable: true, is_in_stock: true, prices: { price: '1899', currency_code: 'USD', currency_minor_unit: 2 } },
        ]),
      },
      '/p/2': { text: PRODUCT_HTML },
      '/?add-to-cart=2': { text: `<html><body>${words}</body></html>`, headers: { 'set-cookie': 'woocommerce_items_in_cart=1; path=/' } },
      '/checkout/': { text: '<html><body>Billing details</body></html>' },
    });
    const road = await checkCheckout(ORIGIN, fetcher);
    expect(asked).toContain(`${ORIGIN}/?add-to-cart=2`);
    expect(road.product).toMatchObject({ name: 'Plain', price: '18.99', currency: 'USD' });
    expect(state(road)).toEqual({ door: 'pass', offer: 'pass', price: 'pass', cart: 'pass', checkout: 'pass' });
  });
});

describe("a rival's site", () => {
  test('is only looked at: no cart, and never asking as if we were an AI', async () => {
    const agents: string[] = [];
    const { fetcher: base, asked } = site({
      '/': { text: `<html><body><p>${words}</p></body></html>` },
      '/products.json?limit=30': { text: JSON.stringify({ products: [{ title: 'Boots', handle: 'boots', variants: [{ id: 42, available: true, price: '49.00' }] }] }) },
      '/products/boots': { text: PRODUCT_HTML },
      '/cart/42:1': { location: '/checkouts/cn/abc' },
    });
    const fetcher: Fetcher = (url, o) => {
      agents.push(String((o?.headers as Record<string, string> | undefined)?.['User-Agent'] ?? ''));
      return base(url, o);
    };
    const road = await checkCheckout(ORIGIN, fetcher, { rival: true });
    expect(state(road)).toEqual({ door: 'pass', offer: 'pass', price: 'pass', cart: 'unknown', checkout: 'unknown' });
    expect(road.product).toMatchObject({ name: 'Boots', price: '49.00' });
    expect(asked.some((u) => u.includes('/cart/'))).toBe(false);
    expect(agents.some((a) => /ChatGPT|Claude|Perplexity/i.test(a))).toBe(false);
  });

  test('robots.txt that shuts out AI shoppers still shows', async () => {
    const { fetcher } = site({ '/': { text: `<html><body><p>${words}</p></body></html>` }, '/robots.txt': { text: 'User-agent: ChatGPT-User\nDisallow: /' } });
    expect(state(await checkCheckout(ORIGIN, fetcher, { rival: true })).door).toBe('fail:robots');
  });
});

describe('reading', () => {
  test('a product that comes in sizes: the price may be on the group or on each size', () => {
    const on = (data: unknown) => readProduct(`<html><head><script type="application/ld+json">${JSON.stringify(data)}</script></head><body>x</body></html>`, `${ORIGIN}/x`).facts;
    expect(on({ '@type': 'ProductGroup', name: 'A', offers: { price: 120, priceCurrency: 'USD', availability: 'https://schema.org/InStock' } })).toMatchObject({ name: 'A', price: '120', currency: 'USD', inStock: true });
    expect(on({ '@type': 'ProductGroup', name: 'B', hasVariant: [{ '@type': 'Product' }, { '@type': 'Product', offers: { price: '30', priceCurrency: 'GBP' } }] })).toMatchObject({ name: 'B', price: '30', currency: 'GBP' });
    expect(on({ '@type': 'SoftwareApplication', name: 'C', offers: { '@type': 'Offer', priceSpecification: { price: 9, priceCurrency: 'EUR' } } })).toMatchObject({ name: 'C', price: '9', currency: 'EUR' });
    expect(on({ '@type': 'WebSite', name: 'D' })).toBeNull();
  });
  test('product data that quotes things in its description is still read', () => {
    const html = `<html><head><script type="application/ld+json">{"@type":"Product","name":"Shorts","description":"The &quot;best&quot; shorts","offers":{"price":48,"priceCurrency":"USD"}}</script></head><body>x</body></html>`;
    expect(readProduct(html, `${ORIGIN}/x`).facts).toMatchObject({ name: 'Shorts', price: '48', currency: 'USD' });
  });
  test('the currency can come from the page\'s price tags', () => {
    expect(readProduct(`<html><head><meta property='og:price:currency' content='USD'></head><body>x</body></html>`, `${ORIGIN}/x`).currency).toBe('USD');
  });
  test('a link to a payment page counts as a button whatever it says', () => {
    const r = readProduct(`<html><body><a href="https://buy.stripe.com/x">Lifetime access</a></body></html>`, `${ORIGIN}/x`);
    expect(r.buttons).toEqual(['Lifetime access']);
    expect(r.buyLink).toBe('https://buy.stripe.com/x');
  });
  test('finds the offer inside @graph, and only real buttons with names', () => {
    const html = `<html><head><script type="application/ld+json">{"@graph":[{"@type":"WebSite"},{"@type":["Product"],"name":"X","offers":[{"lowPrice":"5","priceCurrency":"EUR"}]}]}</script></head><body><div onclick="buy()">Add to cart</div><a href="/buy">Buy now</a></body></html>`;
    const r = readProduct(html, `${ORIGIN}/x`);
    expect(r.facts).toMatchObject({ name: 'X', price: '5', currency: 'EUR' });
    expect(r.buttons).toEqual(['Buy now']);
    expect(r.buyLink).toBe(`${ORIGIN}/buy`);
  });
  test('robot checks are told from broken pages', () => {
    expect(isBotCheck({ status: 403, headers: new Headers(), text: 'please complete the captcha' })).toBe(true);
    expect(isBotCheck({ status: 200, headers: new Headers({ 'cf-mitigated': 'challenge' }), text: '' })).toBe(true);
    expect(isBotCheck({ status: 500, headers: new Headers(), text: 'error' })).toBe(false);
  });
  test('a 404 checkout is a broken page', () => {
    expect(judgeCheckout({ status: 404, url: `${ORIGIN}/pay`, headers: new Headers(), text: '', ms: 1, redirected: false })).toMatchObject({ state: 'fail', reason: 'broken_page' });
  });
});
