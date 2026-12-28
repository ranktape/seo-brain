import { describe, expect, test } from 'bun:test';
import { priceInWords, priceOn, type PricePlace } from './price';

const said = (text: string, place: PricePlace = 'home') => priceInWords(text, place)?.text ?? null;
const page = (text: string, ...data: Array<Record<string, unknown>>) => ({ text, jsonLd: data.map((d) => ({ type: String(d['@type']), data: d })) }) as never;

describe('what a page costs', () => {
  test("clipten.com, 28 December 2026: a drawing of a receipt isn't the price of a free app", () => {
    const text = 'Copy and paste multiple things at once. Every feature, free. Order A-2207 2 × Desk lamp 1 × Chair Total $1,280.00 Lake day. Is ClipTen free? ClipTen is free for everyone.';
    expect(priceOn(page(text, { '@type': 'SoftwareApplication', offers: { price: '0', priceCurrency: 'USD' } }), 'home')).toEqual({ text: 'Free', free: true, from: 'data' });
    // Without the data, its own words say the same.
    expect(said(text)).toBe('Free');
  });

  test('money that is not a price is never called one', () => {
    for (const t of [
      '$100 off for the first 3821 customers', 'Trusted by teams that raised $2M', 'We saved $4,200 last year', 'Total $49.00', 'MRR $12,400 up 8%',
      'Revenue $9,120 this week', '$5k+ in rewards', 'Invoice INV-22 for Acme $300', 'How she made $10,000 with a newsletter', 'Budget: $900', 'over $50 billion moved',
      'Send $20 to Maya', 'Refunded $30',
    ])
      expect([t, said(t)]).toEqual([t, null]);
  });

  test('real prices are read as they are written', () => {
    for (const [t, want] of [
      ['Simple plans from $9/mo, cancel any time', '$9/mo'], ['Pro $24 per month', '$24/month'], ['Only $19 / year', '$19/year'], ['Pay €230 once', '€230'],
      ['Get lifetime access for $49', '$49'], ['Starting at $ 4', '$4'], ['$12 per user', '$12 per user'], ['Buy it for ₹499', '₹499'],
    ] as const)
      expect([t, said(t)]).toEqual([t, want]);
  });

  test('a price page and a product page are believed without selling words, a receipt on them still is not', () => {
    expect(said('Compare. Hobby $0 Growth $29 Scale $99', 'pricing')).toBe('$29');
    expect(said('Oak chair $120 In stock', 'product')).toBe('$120');
    expect(said('Your order. Total $120', 'product')).toBeNull();
    expect(said('Oak chair $120 In stock')).toBeNull();
  });

  test('free is said only when the page says it outright', () => {
    for (const t of ['It is and will always be free.', 'Free forever', 'Free and open source', '100% free', 'The app is free.', 'free for everyone'])
      expect([t, said(t)]).toEqual([t, 'Free']);
    for (const t of ['Start your free trial', 'Feel free to write', 'Create a free account', 'Free shipping', 'ad-free and distraction-free'])
      expect([t, said(t)]).toEqual([t, null]);
  });

  test("a shop's data is taken before its words, the lowest paid offer first, and a free plan never hides a paid one", () => {
    expect(priceOn(page('Was $80, now $60', { '@type': 'Product', offers: [{ price: 60, priceCurrency: 'USD' }, { price: 75, priceCurrency: 'USD' }] }), 'product')?.text).toBe('$60');
    expect(priceOn(page('Free $0 Pro $12/mo', { '@type': 'SoftwareApplication', offers: { price: '0' } }), 'pricing')?.text).toBe('$12/mo');
    expect(priceOn(page('', { '@type': 'Product', offers: { '@type': 'AggregateOffer', lowPrice: '5', priceCurrency: 'EUR' } }), 'home')?.text).toBe('€5');
  });

  test('a page with no price says nothing', () => {
    expect(priceOn(page('Move and resize windows in macOS using keyboard shortcuts.'), 'home')).toBeNull();
  });
});

test('a price page: what a part costs on top is not where people start', () => {
  const page = 'Pro $20 / mo 50,000 emails Scale $90 / mo 100,000 emails Additional inboxes – $1 / inbox Each additional inbox is billed at $1 per month. Dedicated IPs - $30 / mo';
  expect(priceInWords(page, 'pricing')?.text).toBe('$20/mo');
});

test('a price page: what is paid for each thing used, a machine by the hour, and what is bought on top are not the price', () => {
  // As the real pages wrote it on 28 December 2026.
  expect(priceInWords('Essential Intercom helpdesk $29$19per seat/mo New customers save 35% Fin AI Agent $0.99per outcome', 'pricing')?.text).toBe('$19 per seat');
  expect(priceOn({ jsonLd: [{ type: 'Offer', data: { '@type': 'Offer', price: '0.99', priceCurrency: 'USD' } }] as never, text: 'Helpdesk $19per seat/mo Fin AI Agent $0.99per outcome' }, 'pricing')?.text).toBe('$19 per seat');
  expect(priceInWords('Team US$ 19agent/month paid yearly. AI agents £1.30 per automated resolution', 'pricing')?.text).toBe('US$19 agent/month');
  expect(priceInWords('Starter $33 /mo. Billed annually Growth $63 /mo. Customize your plan with flexible add-ons. Flows $24/mo. Inbox AI From $8/mo.', 'pricing')?.text).toBe('$33/mo');
  expect(priceInWords('Essentials Save 50% ₹ 845 00 /mo for 12 months Premium ₹ 25,300 00 /mo', 'pricing')?.text).toBe('₹845/mo');
  expect(priceInWords('Essentials $5 /month 1 channel · $60 billed yearly', 'pricing')?.text).toBe('$5/month');
  expect(priceInWords('Pay for what you use. An onboarding call with an expert for $80', 'pricing')).toBeNull();
});

test('a rate card: the first plan on it, never the smallest machine', () => {
  const machines = Array.from({ length: 70 }, (_, i) => `IS${i} ${i} GB $${6 + i}.05/mo $0.0104/hr`).join(' ');
  expect(priceInWords(`Hobby Free Pro $20/mo Everything in Hobby. ${machines} Extra seat $1/mo`, 'pricing')?.text).toBe('$20/mo');
  expect(priceInWords(`${machines} An address costs $2.50/month`, 'pricing')).toBeNull();
});
