import { afterEach, describe, expect, test } from 'bun:test';
import { ApiFailure, call, patientFetch, pause } from './api';

const real = { fetch: globalThis.fetch, wait: pause.wait };
afterEach(() => {
  globalThis.fetch = real.fetch;
  pause.wait = real.wait;
});

/** Answers in turn, and remembers how many times it was asked. */
function answers(...list: Array<() => Response>) {
  const seen = { calls: 0 };
  globalThis.fetch = (async () => list[Math.min(seen.calls++, list.length - 1)]!()) as unknown as typeof fetch;
  return seen;
}
const challenge = () => new Response('<html>checkpoint</html>', { status: 403, headers: { 'x-vercel-mitigated': 'challenge', 'retry-after': '30' } });
const ok = () => new Response('{"saved":1}', { status: 200, headers: { 'Content-Type': 'application/json' } });

describe('when the server is busy', () => {
  test('a checkpoint in front of the server: wait as asked, then try again', async () => {
    const seen = answers(challenge, challenge, ok);
    const waits: number[] = [];
    const res = await patientFetch('https://omh.example/api/x', {}, async (ms) => void waits.push(ms));
    expect(res.status).toBe(200);
    expect(seen.calls).toBe(3);
    expect(waits).toEqual([30_000, 30_000]);
  });

  test('a restart: try again soon', async () => {
    answers(() => new Response('', { status: 503 }), ok);
    const waits: number[] = [];
    expect((await patientFetch('https://omh.example/api/x', {}, async (ms) => void waits.push(ms))).status).toBe(200);
    expect(waits).toEqual([5_000]);
  });

  test("a real refusal is never sent again", async () => {
    for (const status of [400, 401, 403, 404, 500]) {
      const seen = answers(() => new Response('{"error":"no"}', { status }));
      expect((await patientFetch('https://omh.example/api/x', {}, async () => {})).status).toBe(status);
      expect(seen.calls).toBe(1);
    }
  });

  test('a dropped connection: a read asks again, a change never does', async () => {
    let calls = 0;
    globalThis.fetch = (async () => {
      if (++calls === 1) throw new TypeError('fetch failed');
      return ok();
    }) as unknown as typeof fetch;
    const waits: number[] = [];
    expect((await patientFetch('https://omh.example/api/x', { method: 'GET' }, async (ms) => void waits.push(ms))).status).toBe(200);
    expect(waits).toEqual([2_000]);

    calls = 0;
    const sent = await patientFetch('https://omh.example/api/x', { method: 'POST', body: '{}' }, async () => {}).catch((e: unknown) => e);
    expect(sent).toBeInstanceOf(TypeError);
    expect(calls).toBe(1);
  });

  test('a wait too long to sit through goes straight back', async () => {
    const seen = answers(() => new Response('', { status: 429, headers: { 'retry-after': '600' } }));
    expect((await patientFetch('https://omh.example/api/x', {}, async () => {})).status).toBe(429);
    expect(seen.calls).toBe(1);
  });

  test('it gives up after about a minute, with words that say what to do', async () => {
    const seen = answers(challenge);
    pause.wait = async () => {};
    const link = { id: 's1', domain: 'shop.example', token: 't', app: 'https://omh.example' };
    const err = await call(link, 'GET', '/grow/traffic').catch((e: unknown) => e);
    expect(err).toBeInstanceOf(ApiFailure);
    expect((err as Error).message).toContain('run the same command again');
    expect((err as Error).message).not.toContain('<html>');
    expect(seen.calls).toBe(3);
  });
});

describe('when RankTape no longer accepts this computer', () => {
  test('the dead link is cleared and the AI is told why and how to connect again', async () => {
    const { mkdtempSync, rmSync } = await import('node:fs');
    const { join } = await import('node:path');
    const { tmpdir } = await import('node:os');
    const { allLinks, saveLink } = await import('./project');
    const home = mkdtempSync(join(tmpdir(), 'omh-refused-'));
    const before = process.env.RANKTAPE_HOME;
    process.env.RANKTAPE_HOME = home;
    try {
      const link = { id: 'site123', domain: 'gone.example', token: 'omh_old', app: 'https://omh.example' };
      saveLink(link);
      expect(allLinks().map((l) => l.domain)).toEqual(['gone.example']);
      answers(() => new Response('{"error":"This API key is not valid (it may have been revoked)."}', { status: 401, headers: { 'Content-Type': 'application/json' } }));
      const err = (await call(link, 'GET', '/setup').catch((e: unknown) => e)) as ApiFailure;
      expect(err).toBeInstanceOf(ApiFailure);
      expect(err.status).toBe(401);
      expect(err.message).toContain('no longer accepts');
      expect(err.message).toContain('cleared from this computer');
      expect(err.message).toContain('connect');
      expect(allLinks()).toEqual([]);
    } finally {
      if (before === undefined) delete process.env.RANKTAPE_HOME;
      else process.env.RANKTAPE_HOME = before;
      rmSync(home, { recursive: true, force: true });
    }
  });
});
