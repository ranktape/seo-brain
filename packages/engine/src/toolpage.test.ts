import { describe, expect, test } from 'bun:test';
import { checkTool, namesTool, WORDS_BEFORE, type ToolTestId } from './toolpage';

const words = (n: number) => Array.from({ length: n }, (_, i) => `word${i}`).join(' ');
const GOOD = `<!doctype html><html><head><title>Late Fee Calculator | Acme</title><link rel="canonical" href="https://www.acme.example/late-fee-calculator"></head><body>
<header><a href="/">Acme</a><form role="search"><input name="q"></form></header>
<main><h1>Late fee calculator</h1><p>What to add when an invoice is paid late.</p>
<label for="amount">Invoice amount</label><input id="amount" type="number" value="1200">
<label>Days late <input type="number" value="30"></label>
<select aria-label="Country"><option>${words(400)}</option></select>
<button>Calculate</button><output>$18.00</output>
<p>For example, 1,200 dollars paid 30 days late at 18% a year is 18 dollars.</p>
<h2>How it is worked out</h2><p>We multiply the amount by the yearly rate and by the days, over 365.</p>
<p><a href="/pricing">Acme adds it to the invoice for you</a></p>
<form><input type="email" placeholder="Your e-mail"><button>Subscribe</button></form></main>
<footer><a href="/terms">Terms</a></footer></body></html>`;
const at = (html: string, search: string | undefined = 'late fee calculator') => checkTool({ html, url: 'https://acme.example/late-fee-calculator', search });
const of = (html: string, id: ToolTestId, search?: string) => at(html, search).tests.find((t) => t.id === id)!;

describe('a good tool page', () => {
  const r = at(GOOD);
  test('passes every test', () => {
    expect(r.tests.filter((t) => t.verdict !== 'pass').map((t) => `${t.id}: ${t.says}`)).toEqual([]);
    expect(r.verdict).toBe('ready');
    expect(r.summary).toBe("Ready: it has what the tools on Google's first page have.");
  });
  test('only what belongs to the tool is counted: not the search box, the options of a list or the newsletter', () => {
    expect(r.facts).toMatchObject({ fields: 3, labelled: 3, fillable: 2, filled: 2, wall: null, empty: false });
    expect(r.facts.before).toBeLessThan(20);
  });
});

describe('what keeps a page from being ready', () => {
  test('a script draws it: the page arrives empty', () => {
    const r = at('<html><head><title>Late Fee Calculator</title></head><body><div id="root"></div><script src="/app.js"></script></body></html>');
    expect(r.facts.empty).toBe(true);
    expect(r.verdict).toBe('fix');
    // What can't be seen is never called good.
    expect(r.tests.filter((t) => t.verdict === 'pass').map((t) => t.id)).toEqual(['found']);
  });
  test('the tool stands under a long story', () => {
    const html = GOOD.replace('<label for="amount">', `<p>${words(WORDS_BEFORE + 1)}</p><label for="amount">`);
    expect(of(html, 'first').verdict).toBe('fix');
    expect(of(html, 'first').says).toContain('words stand before it');
  });
  test('a sign-in stands where the tool should', () => {
    const html = '<html><head><title>Late Fee Calculator</title></head><body><main><h1>Late fee calculator</h1><form><input type="email"><input type="password"></form></main></body></html>';
    expect(of(html, 'open')).toMatchObject({ verdict: 'fix', says: 'It asks for a sign-in first. Show the answer, then ask.' });
  });
  test('words about signing up are only words', () => {
    expect(of(GOOD.replace('<h2>', '<p>Do I need to sign up to use it? No. Create an account to get more tools.</p><h2>'), 'open').verdict).toBe('pass');
  });
  test('its title says something else, or nothing', () => {
    expect(of(GOOD.replace('Late Fee Calculator | Acme', 'Acme: get paid on time'), 'name').says).toContain("doesn't say that something works here");
    expect(of(GOOD.replace('Late Fee Calculator | Acme', 'Mortgage Calculator'), 'name').says).toContain('doesn\'t say what people type: "late fee calculator"');
    expect(of(GOOD.replace('<title>Late Fee Calculator | Acme</title>', ''), 'name').says).toBe('The page has no title.');
    expect(of(GOOD.replaceAll('h1>', 'h2>'), 'name').says).toContain('no main heading');
  });
  test('it tells Google to stay away, or names another address as the real one', () => {
    expect(of(GOOD.replace('<head>', '<head><meta name="robots" content="noindex, follow">'), 'found').says).toContain('noindex');
    expect(of(GOOD.replace('https://www.acme.example/late-fee-calculator', '/'), 'found').says).toBe('It says its real address is https://acme.example/.');
  });
  test('it leads nowhere', () => {
    expect(of(GOOD.replace('href="/pricing"', 'href="https://other.example/"'), 'next').verdict).toBe('fix');
  });
});

describe('where it can be better than most: said, and never in the way', () => {
  const bare = GOOD.replace(/ value="\d+"/g, '').replace(/<label for="amount">[^<]*<\/label>/, '').replace(/<p>For example.*?<\/p>/, '').replace(/<h2>.*?<\/h2><p>.*?<\/p>/, '');
  const r = at(bare);
  test('fields without a name or an example, no worked example, no method', () => {
    expect(r.tests.filter((t) => t.verdict === 'fix').map((t) => t.id)).toEqual(['labels', 'filled', 'example', 'method']);
    expect(r.verdict).toBe('ready');
    expect(r.summary).toContain('To be better than most of them:\n- Every field says what it wants: 1 of 3 fields has no label.');
  });
});

test('no search given: its name is judged by what it says it does', () => {
  const r = checkTool({ html: GOOD, url: 'https://acme.example/late-fee-calculator' });
  expect(r.verdict).toBe('ready');
});

test('half of what a search is about is enough: people type more words than a title holds', () => {
  expect(namesTool('free late fee calculator online', 'Late Fee Calculator')).toEqual({ does: true, about: true });
  expect(namesTool('gas mileage calculator by make and model', 'Gas Mileage Calculator')).toEqual({ does: true, about: true });
  expect(namesTool('late fee calculator', 'About us')).toEqual({ does: false, about: false });
});
