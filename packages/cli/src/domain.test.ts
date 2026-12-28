import { afterEach, describe, expect, test } from 'bun:test';
import { pause } from './api';
import { domainCommand, domainLines, type Domain } from './commands/domain';
import { parseArgs } from './ui';

const real = { fetch: globalThis.fetch, wait: pause.wait, write: process.stdout.write };
afterEach(() => {
  globalThis.fetch = real.fetch;
  pause.wait = real.wait;
  process.stdout.write = real.write;
});

// What the map of October to December 2026 says about a real young site.
const D: Domain = {
  host: 'seoskill.dev', place: 4_457_746, strength: 17.9, of: 126_131_366, links: 22, map: 'October to December 2026', usual: 22,
  from: [{ host: 'github.com', part: 86.2 }, { host: 'ian.is', part: 5.4 }, { host: 'mcp.market', part: 0.5 }],
  rest: { part: 7.9, many: 19 },
};
const text = (d: Partial<Domain>) => domainLines({ ...D, ...d }).join('\n');

describe('ranktape domain', () => {
  test('the place, the tape, and everybody who makes it strong', () => {
    const t = text({});
    expect(t).toContain('#4,457,746 of 126 million websites');
    expect(t).toContain('22 websites link to it. Half of the websites that stand about there have 22 or more.');
    expect(t).toMatch(/github\.com +86% +█{24}\n/);
    expect(t).toMatch(/mcp\.market +<1% +█\n/);
    expect(t).toMatch(/19 more +8%/);
    // 17.9 of 100 on a tape of 64, and 10M where a website with that place would end.
    const [bar, marks] = t.split('\n').filter((l) => /[█░]{30}|╵10M/.test(l));
    expect(bar!.trim().replace(/░/g, '')).toHaveLength(11);
    expect(marks!.indexOf('╵10M') - 2).toBe(9);
  });

  test('one more link: where it would bring it, what it brings already, and where nobody can say', () => {
    expect(text({ link: { host: 'dev.to', is: 'new', then: { place: 4_100_000 } } })).toContain('With one link from dev.to: #4,100,000');
    expect(text({ link: { host: 'github.com', is: 'there', part: 86.2, then: { place: 18_158_301 } } })).toContain('github.com links to it already: 86% of its strength. Without it: #18,158,301');
    expect(text({ link: { host: 'reddit.com', is: 'hides' } })).toContain('hides its links from the map');
    expect(text({ link: { host: 'x.example', is: 'unknown' } })).toContain("hasn't met x.example");
  });

  test('no place yet, and a free address, are said as they are', () => {
    const none = { place: null, strength: null, links: 0, from: [], rest: { part: 0, many: 0 }, usual: null };
    expect(text({ ...none, host: 'ranktape.com' })).toContain('Nobody links to it');
    expect(text({ ...none, host: 'my.vercel.app', on: 'vercel.app' })).toContain('links to it count for vercel.app');
    expect(text(none)).not.toMatch(/undefined|NaN|null/);
  });

  test('asks our free address with bare names, and an answer that is no answer is an error', async () => {
    const asked: string[] = [];
    let out = '';
    process.stdout.write = ((s: string) => ((out += s), true)) as never;
    globalThis.fetch = (async (url: string) => (asked.push(url), Response.json(D))) as unknown as typeof fetch;
    await domainCommand(parseArgs(['https://www.seoskill.dev/blog', '--from', 'https://github.com/x', '--json']));
    expect(new URL(asked[0]!).search).toBe('?site=seoskill.dev&from=github.com');
    expect(JSON.parse(out)).toEqual(D);
    pause.wait = async () => undefined;
    globalThis.fetch = (async () => Response.json({ error: 'That’s a lot of websites. Try again in a minute.' }, { status: 429 })) as unknown as typeof fetch;
    expect(domainCommand(parseArgs(['a.com']))).rejects.toThrow('a lot of websites');
  });
});
