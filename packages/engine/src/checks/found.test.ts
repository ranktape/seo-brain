import { describe, expect, test } from 'bun:test';
import type { Ctx } from './ctx';
import { foundChecks } from './found';

/** A site whose first page did not open. Nothing else was read. */
const closed = (homeError: string, homeStatus = 0) =>
  foundChecks({ crawl: { requested: 'https://shop.example/', origin: 'https://shop.example', challenged: false, home: null, homeStatus, homeError }, stack: {}, places: {}, local: false } as unknown as Ctx);

describe('a first page that does not open', () => {
  test('says what to do by the reason, in words a beginner can act on', () => {
    const what = (error: string, status?: number) => closed(error, status)[0]!.fix!.what;
    expect(what('shop.example has a problem with its security certificate (HTTPS), so browsers warn people away.')).toBe("Repair your site's secure address (https)");
    expect(what('unable to verify the first certificate')).toBe("Repair your site's secure address (https)");
    expect(what("We couldn't find shop.example. Check the spelling and its DNS settings.")).toBe('Point your domain at your website');
    expect(what('getaddrinfo ENOTFOUND shop.example')).toBe('Point your domain at your website');
    for (const [error, status] of [['Timed out', 0], ['', 503], ['', 404], ["shop.example didn't answer. The site may be offline, or it turns away automatic visitors like ours.", 0]] as const) expect(what(error, status)).toBe('Make your home page open');
  });

  test('nothing else is claimed about a site nobody could read', () => {
    expect(closed('Timed out').map((c) => [c.id, c.status])).toEqual([['reachable', 'fail']]);
  });
});
