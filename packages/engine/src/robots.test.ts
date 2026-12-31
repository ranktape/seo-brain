import { describe, expect, test } from 'bun:test';
import { allowed, byCloudflare, geminiDoor, parseRobots, ruleMatches, trainingWish } from './robots';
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

describe('AI training, and the Gemini app', () => {
  const wish = (text: string, path?: string) => trainingWish(parseRobots(text), path);
  const door = (text: string) => geminiDoor(parseRobots(text));

  test('the shared line is matched whole, whatever its case, and a rule for everybody says nothing about it', () => {
    expect(wish('User-agent: __usage_ai-training\nDisallow: /')).toBe('no');
    expect(wish('User-Agent: __USAGE_AI-Training\nAllow: /')).toBe('yes');
    expect(wish('User-agent: *\nDisallow: /')).toBeNull();
    expect(wish('User-agent: usage_ai-training\nDisallow: /')).toBeNull();
    expect(wish('User-agent: __usage_ai-training-more\nDisallow: /')).toBeNull();
    expect(wish('User-agent: GPTBot\nDisallow: /')).toBeNull();
    // The example in the draft itself: no, but for one folder.
    const draft = 'User-Agent: __usage_ai-training\nDisallow: /\nAllow: /press-kit/';
    expect([wish(draft), wish(draft, '/press-kit/logo')]).toEqual(['no', 'yes']);
    // One group may name it beside a crawler.
    expect(wish('User-agent: GPTBot\nUser-agent: __usage_ai-training\nDisallow: /')).toBe('no');
  });

  test('it never keeps a crawler out', () => {
    const robots = parseRobots('User-agent: __usage_ai-training\nDisallow: /');
    for (const bot of ['Googlebot', 'GPTBot', 'Google-Extended', 'OAI-SearchBot']) expect([bot, allowed(robots, bot, '/')]).toEqual([bot, true]);
  });

  test('Google-Extended decides the Gemini app; the shared line closes it only where Google-Extended is not named', () => {
    expect(geminiDoor(null)).toEqual({ door: 'open', named: false });
    expect(door('User-agent: *\nDisallow: /admin')).toEqual({ door: 'open', named: false });
    expect(door('User-agent: Google-Extended\nDisallow: /')).toEqual({ door: 'shut', named: true });
    expect(door('User-agent: *\nDisallow: /')).toEqual({ door: 'shut', named: false });
    const no = 'User-agent: __usage_ai-training\nDisallow: /\n';
    expect(door(no)).toEqual({ door: 'closing', named: false });
    expect(door(`${no}\nUser-agent: Google-Extended\nAllow: /`)).toEqual({ door: 'open', named: true });
  });

  test("two lines in the owner's own file win over the ones Cloudflare puts above it", () => {
    const theirs = '# BEGIN Cloudflare Managed content\n\nUser-Agent: *\nContent-signal: search=yes, ai-train=no, use=reference\nAllow: /\n\nUser-agent: Google-Extended\nDisallow: /\n\nUser-agent: GPTBot\nDisallow: /\n\n# END Cloudflare Managed Content\n\n';
    expect(byCloudflare(parseRobots(theirs))).toBe(true);
    expect(byCloudflare(parseRobots('User-agent: *\nAllow: /'))).toBe(false);
    expect(door(theirs)).toEqual({ door: 'shut', named: true });
    expect(door(`${theirs}User-agent: Google-Extended\nAllow: /`)).toEqual({ door: 'open', named: true });
  });
});
