import { describe, expect, test } from 'bun:test';
import { agedPages, type AgedInput } from './aged';
import { stopwatch } from './broken.testing';

const DEC = Date.parse('2026-12-25T10:00:00Z');
const JAN = Date.parse('2027-01-10T10:00:00Z');
const FEB = Date.parse('2027-02-02T10:00:00Z');
const page = (p: Partial<AgedInput>): AgedInput => ({ url: 'https://acme.example/blog/a', title: '', h1: [], text: '', dates: [], ...p });
const said = (p: Partial<AgedInput>, now = DEC) => agedPages([page(p)], now).pages.map((x) => `${x.where}: ${x.says}`);

describe('a page that still sells an old year as now', () => {
  test('the title says so', () => {
    for (const title of ['Best invoice apps 2025', '10 best invoice apps in 2025 | Acme', 'Invoice software compared (2025)', 'GST rates for 2024', 'Freelance rates 2025: how to price', 'Acme review 2025']) expect(said({ title })).toEqual([`title: ${/20\d\d/.exec(title)![0]}`]);
  });

  test('this year, no year, and a newer year beside the old one are fine', () => {
    for (const title of ['Best invoice apps 2026', 'Best invoice apps', 'Best invoice apps 2025–2026', 'Best invoice apps, 2025 and 2026 compared']) expect(said({ title })).toEqual([]);
  });

  test('a year that is the subject is left alone', () => {
    for (const title of ['Annual report 2024', 'State of invoicing survey 2025', 'Year in review 2025', 'Fly In 2020 - A year in features', 'Changelog 2025', 'Product news, March 2025', 'Acme at the 2024 fintech summit', 'What the Data Act 2023 means', 'Founded in 2019, and still two people', 'Wrapped: our 2025', 'Winners of the 2025 awards']) expect(said({ title })).toEqual([]);
  });

  test('numbers that only look like a year are no year', () => {
    for (const title of ['Best plans under $2025', 'Top 2,025 invoice ideas', 'Compare the 12.2024 build tools', 'How to get 2024% more']) expect(said({ title })).toEqual([]);
  });

  test('in January last year still passes, from February it does not', () => {
    expect(said({ title: 'Best invoice apps 2026' }, JAN)).toEqual([]);
    expect(said({ title: 'Best invoice apps 2025' }, JAN)).toEqual(['title: 2025']);
    expect(said({ title: 'Best invoice apps 2026' }, FEB)).toEqual(['title: 2026']);
  });

  test('the main heading and the end of the address count too', () => {
    expect(said({ title: 'Invoice apps we like', h1: ['The best invoice apps of 2024'] })).toEqual(['heading: 2024']);
    expect(said({ title: 'Invoice apps we like', url: 'https://acme.example/blog/best-invoice-apps-2024' })).toEqual(['address: 2024']);
    // The address kept its old year and the page was brought up to date: nothing to do.
    expect(said({ title: 'Best invoice apps 2026', url: 'https://acme.example/blog/best-invoice-apps-2024' })).toEqual([]);
    // Filed under a year.
    expect(said({ title: 'Best way to send an invoice', url: 'https://acme.example/blog/2024/03/best-way' })).toEqual([]);
    expect(said({ title: 'Everything we wrote', url: 'https://acme.example/blog/2024' })).toEqual([]);
  });

  test('"as of 2024" in the text', () => {
    expect(said({ title: 'What an invoice needs', text: 'As of March 2024 the limit is 5 crore.' })).toEqual(['text: as of march 2024']);
    expect(said({ title: 'What an invoice needs', text: 'As of 2023 it was 10, and as of 2026 it is 5.' })).toEqual([]);
  });
});

describe('a page whose newest date is over a year old', () => {
  test('from what it tells search engines, and from what it shows', () => {
    expect(said({ dates: ['2025-03-03T08:00:00Z', '2024-01-01'] })).toEqual(['date: 2025-03-03']);
    expect(said({ text: 'Last updated: March 3, 2025. An invoice is…' })).toEqual(['date: 2025-03-03']);
    expect(said({ text: 'Updated on 3rd Mar 2025' })).toEqual(['date: 2025-03-03']);
    expect(said({ text: 'Last modified 2025-11-30' })).toEqual(['date: 2025-11-30']);
    expect(said({ text: 'Reviewed June 2025' })).toEqual(['date: 2025-06-01']);
  });

  test('the newest one decides, and a date that has not come yet is no date', () => {
    expect(said({ dates: ['2024-01-01', '2026-10-01'] })).toEqual([]);
    expect(said({ dates: ['2024-01-01'], text: 'Last updated 2026-11-02' })).toEqual([]);
    expect(said({ dates: ['2024-01-01', '2031-01-01'] })).toEqual(['date: 2024-01-01']);
    expect(said({ dates: ['not a date', ''] })).toEqual([]);
  });

  test('a privacy policy, a changelog and a tag page may be as old as they like', () => {
    for (const path of ['privacy', 'terms-of-service', 'changelog', 'blog/tag/gst', 'press/launch', 'about']) expect(said({ url: `https://acme.example/${path}`, dates: ['2022-01-01'], title: 'Best guide 2022' })).toEqual([]);
  });
});

test('a page counts once, and the same page twice is one page', () => {
  const r = agedPages([page({ title: 'Best apps 2024', dates: ['2023-01-01'] }), page({ title: 'Best apps 2024' }), page({ url: 'https://acme.example/', title: 'Acme' })], DEC);
  expect(r.read).toBe(2);
  expect(r.pages).toEqual([{ url: 'https://acme.example/blog/a', title: 'Best apps 2024', why: 'year', says: '2024', where: 'title' }]);
});

test('a page made to keep us busy is answered at once', () => {
  const took = stopwatch();
  agedPages([page({ title: '2024 '.repeat(20_000), text: 'updated '.repeat(50_000) + 'as of '.repeat(50_000) })], DEC);
  expect(took()).toBeLessThan(1_000);
});
