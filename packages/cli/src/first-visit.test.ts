import { afterAll, beforeAll, describe, expect, test } from 'bun:test';
import { mkdtempSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { approvalWait } from './commands/connect';
import { sendTestVisit } from './commands/site-setup';
import { parseArgs } from './ui';

describe('waiting for the owner to approve', () => {
  test('someone at a terminal waits as long as the code lasts', () => {
    expect(approvalWait({ interactive: true, opened: true, expiresIn: 600 })).toBe(600);
  });

  test("an AI's command waits while the owner approves in the tab we opened", () => {
    expect(approvalWait({ interactive: false, opened: true, expiresIn: 600 })).toBe(100);
  });

  test("with no browser to open, it stops soon, so the AI can hand the link over: the owner can't approve what they haven't seen", () => {
    expect(approvalWait({ interactive: false, opened: false, expiresIn: 600 })).toBe(15);
  });

  test('--wait always wins', () => {
    expect(approvalWait({ asked: 40, interactive: false, opened: false, expiresIn: 600 })).toBe(40);
  });
});

describe('the first visit, from the owner\'s own browser', () => {
  const was = { home: process.env.RANKTAPE_HOME, ci: process.env.CI };
  const home = mkdtempSync(join(tmpdir(), 'omh-tv-'));
  beforeAll(() => {
    process.env.RANKTAPE_HOME = home;
    // Never a real browser in a test.
    process.env.CI = '1';
  });
  afterAll(() => {
    process.env.RANKTAPE_HOME = was.home;
    if (was.ci === undefined) delete process.env.CI;
    else process.env.CI = was.ci;
  });
  const status = (over: Record<string, unknown> = {}) =>
    ({
      site: { id: 'site123abc', domain: 'clipfen.com' },
      tracking: { receiving: false, ever: false, online: 0, events_24h: 0, last_event_at: null },
      page: { online: true, has_tag: true, payments_seen: [], blocked_by_security_header: null },
      test_visit: { url: 'https://clipfen.com/#omh-check=site123abc.x.0123456789abcdef', last: null },
      ...over,
    }) as never;

  test('the tag is live and no visit yet: the link to open, for the owner (no browser here)', () => {
    expect(sendTestVisit(parseArgs([]), status())).toEqual({ url: 'https://clipfen.com/#omh-check=site123abc.x.0123456789abcdef', opened: false });
    expect(sendTestVisit(parseArgs(['--no-open']), status())).toEqual({ url: 'https://clipfen.com/#omh-check=site123abc.x.0123456789abcdef', opened: false });
  });

  test('nothing to do before the tag is live, after the first visit, or with an older server', () => {
    expect(sendTestVisit(parseArgs([]), status({ page: { online: true, has_tag: false, payments_seen: [], blocked_by_security_header: null } }))).toBeNull();
    expect(sendTestVisit(parseArgs([]), status({ tracking: { receiving: false, ever: true, online: 0, events_24h: 0, last_event_at: null } }))).toBeNull();
    expect(sendTestVisit(parseArgs([]), status({ test_visit: undefined }))).toBeNull();
  });

  test('opened a minute ago: not again', () => {
    const now = Date.now();
    writeFileSync(join(home, 'test-visits.json'), JSON.stringify({ site123abc: now - 60_000 }));
    expect(sendTestVisit(parseArgs([]), status(), now)).toEqual({ url: 'https://clipfen.com/#omh-check=site123abc.x.0123456789abcdef', opened: true });
    // Eleven minutes later it may open again.
    expect(sendTestVisit(parseArgs([]), status(), now + 11 * 60_000)!.opened).toBe(false);
  });
});
