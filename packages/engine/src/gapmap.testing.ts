import { placeOf, stepOf, wordKey, writeMap } from './gapmap';
import { pageKey, rootsOf } from './gapwords';

/** A web of a dozen pages, so every number can be counted by hand: a page, and how many websites have made it. */
export const MADE: Record<string, number> = {
  'invoicing app': 900,
  'invoicing app for freelancers': 130,
  'invoicing app for contractors': 44,
  'invoicing app for vets': 3,
  'crm for dentists': 40,
  'meal planner': 2000,
};
/** Words it met on pages that fewer than three websites made. */
const MET = 'dentist dental practice without couple teen roofer watermark subscription client tax sole trader two dog groomer plumber';

/** The file as it is downloaded. */
export function tinyMap(): Uint8Array {
  const bits = 30;
  const all = new Map<number, number>();
  const put = (key: string, n: number) => all.set(placeOf(key, bits), stepOf(n));
  for (const [search, n] of Object.entries(MADE)) put(pageKey(search).join(' '), n);
  for (const w of rootsOf(`${Object.keys(MADE).join(' ')} ${MET}`)) put(wordKey(w), 3);
  const rows = [...all].sort((a, b) => a[0] - b[0]);
  return writeMap({ crawl: 'CC-MAIN-2026-51', read: 2_362_232_526, bits, places: rows.map((r) => r[0]), steps: rows.map((r) => r[1]) });
}

/** Google's box, as far as the tests need it. */
export const BOX: Record<string, string[]> = {
  'invoicing app for': ['invoicing app for freelancers', 'invoicing app for couples', 'invoicing app for iphone', 'invoicing app for contractors free'],
  'invoicing app for c': ['invoicing app for contractors', 'invoicing app for couples', 'crm for contractors'],
  'invoicing app for d': ['invoicing software for dental practices', 'invoicing app for dentists', 'invoicing app download'],
  'invoicing app for v': ['best invoice app for vets'],
  'invoicing app for x': ['invoicing app xero'],
  'invoicing app without': ['free.invoicing app.without watermark'],
  'invoicing app for r': ['invoicing app for reddit', 'zoho invoicing app for roofers'],
};
