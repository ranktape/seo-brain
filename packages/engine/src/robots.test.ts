import { describe, expect, test } from 'bun:test';
import { allowed, parseRobots, ruleMatches } from './robots';
import { stopwatch } from './broken.testing';

/** How the rule used to be matched: turned into a regular expression. Kept here only to compare answers. */
const old = (rule: string, path: string) => new RegExp('^' + rule.replace(/[.+?^${}()|[\]\\]/g, '\\$&').replace(/\*/g, '.*').replace(/\\\$$/, '$')).test(path);

describe('robots.txt rules', () => {
  test('everyday rules', () => {
    expect(ruleMatches('/', '/anything')).toBe(true);
    expect(ruleMatches('/admin', '/admin/users')).toBe(true);
    expect(ruleMatches('/admin', '/blog/admin')).toBe(false);
    expect(ruleMatches('/*.pdf$', '/files/a.pdf')).toBe(true);
    expect(ruleMatches('/*.pdf$', '/files/a.pdf?x=1')).toBe(false);
    expect(ruleMatches('/*.pdf', '/files/a.pdf?x=1')).toBe(true);
    expect(ruleMatches('/shop/*/reviews', '/shop/red-shoe/reviews/2')).toBe(true);
    expect(ruleMatches('/shop/*/reviews', '/shop/reviews')).toBe(false);
    expect(ruleMatches('/a$', '/a')).toBe(true);
    expect(ruleMatches('/a$', '/ab')).toBe(false);
    expect(ruleMatches('/price$list', '/price$list/x')).toBe(true); // a $ in the middle is just a character
    expect(ruleMatches('/*$', '/')).toBe(true);
    expect(ruleMatches('*', '/')).toBe(true);
    expect(ruleMatches('$', '/')).toBe(false);
    expect(ruleMatches('/a*a$', '/a')).toBe(false); // the two ends may not share a letter
    expect(ruleMatches('/a*a$', '/aa')).toBe(true);
  });

  test('gives the same answer as the old way, on thousands of made-up rules', () => {
    const letters = ['a', 'b', '/', '*', '*', '$', '.', '?'];
    let seed = 7;
    const rnd = (n: number) => (seed = (seed * 1103515245 + 12345) & 0x7fffffff) % n;
    const make = (pool: string[], max: number) => Array.from({ length: rnd(max) }, () => pool[rnd(pool.length)]!).join('');
    let checked = 0;
    for (let i = 0; i < 8000; i++) {
      const rule = '/' + make(letters, 7);
      const path = '/' + make(['a', 'b', '/', '.', '?', '$'], 9);
      expect([rule, path, ruleMatches(rule, path)]).toEqual([rule, path, old(rule, path)]);
      checked++;
    }
    expect(checked).toBe(8000);
  });

  test('a rule written to waste our time is answered at once', () => {
    // As a regular expression, ten stars took six seconds on this address, and every two more took thirty times longer.
    const rule = '/' + '*a'.repeat(40) + '*b$';
    const path = '/' + 'a'.repeat(400) + 'c';
    const robots = parseRobots(`User-agent: *\nDisallow: ${rule}\n`);
    const took = stopwatch();
    for (let i = 0; i < 200; i++) expect(allowed(robots, 'Googlebot', path)).toBe(true);
    expect(took()).toBeLessThan(200);
  });

  test('the longest rule wins, and Allow wins a tie', () => {
    const robots = parseRobots('User-agent: *\nDisallow: /blog\nAllow: /blog/open\n\nUser-agent: GPTBot\nDisallow: /\n');
    expect(allowed(robots, 'Googlebot', '/blog/closed')).toBe(false);
    expect(allowed(robots, 'Googlebot', '/blog/open/post')).toBe(true);
    expect(allowed(robots, 'Googlebot', '/pricing')).toBe(true);
    expect(allowed(robots, 'GPTBot', '/pricing')).toBe(false);
  });
});
