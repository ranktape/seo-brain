import { afterAll, beforeAll, describe, expect, test } from 'bun:test';
import { mkdtempSync, rmSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { gzipSync } from 'node:zlib';
import { grown } from '@ranktape/engine';
import { performanceLines } from './commands/performance';

/** `ranktape dp`, run as people run it. */
let home = '';
beforeAll(() => {
  home = mkdtempSync(join(tmpdir(), 'ranktape-dp-'));
});
afterAll(() => rmSync(home, { recursive: true, force: true }));

const run = async (...args: string[]) => {
  const p = Bun.spawn([process.execPath, join(import.meta.dir, 'main.ts'), 'dp', ...args], { cwd: home, env: { ...process.env, RANKTAPE_HOME: join(home, 'none'), RANKTAPE_URL: 'http://127.0.0.1:9', NO_COLOR: '1' }, stdout: 'pipe', stderr: 'pipe' });
  const [out, err, code] = await Promise.all([new Response(p.stdout).text(), new Response(p.stderr).text(), p.exited]);
  return { out, err, code };
};
const line = (ip: string, day: number, path: string, from = '-') => `${ip} - - [${String(day).padStart(2, '0')}/Dec/2026:10:00:00 +0000] "GET ${path} HTTP/1.1" 200 1 "${from}" "Mozilla/5.0 (X11; Linux x86_64) Chrome/143.0"`;

describe('ranktape dp', () => {
  test('from numbers somebody has', async () => {
    const r = await run('--people', '1,600', '--before', '800');
    expect(r.code).toBe(0);
    expect(r.out).toContain('32.0  Domain Performance');
    expect(r.out).toContain('▲ +3.0   1,600 people in 28 days, twice as many');
    // Where they came from isn't known, so it isn't said.
    expect(r.out).not.toContain('Search');
  });

  test('a move that chance alone could make shows no points anywhere', () => {
    const now = { search: 41, ai: 1, links: 23, name: 201 };
    const lines = performanceLines({ dp: 24.2, people: 266, ways: now, days: 28, next: { dp: 30, people: 1_000 }, grown: { ...grown({ search: 41, ai: 1, links: 23, name: 230 }, now), days: 28, from: 24.7, before: 295 }, week: null, line: [] }).join('\n');
    expect(lines).toContain('266 people in 28 days. No clear change yet.');
    expect(lines).toContain('By name');
    expect(lines).not.toMatch(/[+−]\d/);
  });

  test('from a log and the packed one before it, without the network', async () => {
    writeFileSync(join(home, 'access.log'), Array.from({ length: 40 }, (_, i) => `${line(`10.0.0.${i}`, 25, '/', 'https://www.google.com/')}\n${line(`10.0.0.${i}`, 25, '/a.css')}`).join('\n'));
    writeFileSync(join(home, 'access.log.1.gz'), gzipSync(Array.from({ length: 10 }, (_, i) => `${line(`10.1.0.${i}`, 4, '/')}\n${line(`10.1.0.${i}`, 4, '/a.css')}`).join('\n')));
    const r = await run('mine.example', '--log', 'access.log,access.log.1.gz', '--json');
    expect(r.code).toBe(0);
    expect(JSON.parse(r.out)).toMatchObject({ site: 'mine.example', dp: 17, people: 50, days: 21, ways: { search: 40, ai: 0, links: 0, name: 10 } });
  });

  test('says what is wrong in one breath', async () => {
    expect((await run('--log', 'nowhere.log')).err).toContain('There is no file');
    writeFileSync(join(home, 'other.log'), 'started\nlistening\n');
    expect((await run('--log', 'other.log')).err).toContain('Only 0 of 2 lines could be read');
    expect((await run('--people', 'many')).err).toContain('needs a number');
    expect((await run('--before', '10')).err).toContain('--before goes with --people');
  });

  test('never guesses for a website nobody counts', async () => {
    const r = await run('stripe.com');
    expect(r.code).not.toBe(0);
    expect(r.err).toContain('Nobody here counts stripe.com yet, and DP is counted, never guessed.');
  });
});
