import { afterAll, beforeAll, describe, expect, test } from 'bun:test';
import { mkdirSync, mkdtempSync, rmSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { opener } from './commands/connect';
import { forShell } from './ui';

/** `ranktape how "…"`, run as people run it, against a stand-in for the server. */
let home = '';
let server: ReturnType<typeof Bun.serve>;
const asked: string[] = [];
const ONE = {
  guide: 'connect-razorpay',
  how_to: 'How do I connect Razorpay?',
  you_get: 'Every Razorpay sale shows here by itself.',
  where: 'Your picture (top right) → Site settings → Connections → Payments',
  steps: [{ step: 1, do: 'Press “Razorpay”.', picture: true }, { step: 2, do: 'Press “Connect Razorpay”.', picture: true }],
  it_worked_when: 'Pay once on your site.',
  show_on_my_screen: 'https://app.ranktape.com/?site=a.example&view=settings&tab=payments&guide=connect-razorpay',
  pictures: 'https://app.ranktape.com/how/connect-razorpay',
  also: [{ guide: 'connect-payment', how_to: 'How do I connect my payments?' }],
};
beforeAll(() => {
  home = mkdtempSync(join(tmpdir(), 'ranktape-how-'));
  server = Bun.serve({
    port: 0,
    fetch(req) {
      const u = new URL(req.url);
      if (u.pathname === '/api/health') return Response.json({ ok: true });
      if (req.headers.get('authorization') !== 'Bearer omh_test') return Response.json({ error: 'Sign in first.' }, { status: 401 });
      asked.push(u.pathname + u.search);
      const q = u.searchParams.get('q');
      if (q === 'ended') return Response.json({ error: 'Your free trial has ended.' }, { status: 402 });
      if (q?.includes('razorpay')) return Response.json(ONE);
      return Response.json({ ...(q ? { nothing_fits: q } : {}), guides: { Money: ['connect-razorpay: How do I connect Razorpay?', 'goal: How do I count sign-ups?'] }, pictures: 'https://app.ranktape.com/how' });
    },
  });
  mkdirSync(join(home, 'linked'), { recursive: true });
  writeFileSync(join(home, 'linked', 'config.json'), JSON.stringify({ sites: { 'a.example': { id: 's1', domain: 'a.example', token: 'omh_test', app: server.url.origin } } }));
});
afterAll(() => {
  void server.stop(true);
  rmSync(home, { recursive: true, force: true });
});

const run = async (as: 'linked' | 'nobody', ...args: string[]) => {
  const p = Bun.spawn([process.execPath, join(import.meta.dir, 'main.ts'), 'how', ...args], { cwd: home, env: { ...process.env, RANKTAPE_HOME: join(home, as), NO_COLOR: '1', CI: '1' }, stdout: 'pipe', stderr: 'pipe' });
  const [out, err, code] = await Promise.all([new Response(p.stdout).text(), new Response(p.stderr).text(), p.exited]);
  return { out, err, code };
};

describe('ranktape how', () => {
  test('a question, with or without quotes: the steps, and both links', async () => {
    for (const words of [['connect razorpay'], ['connect', 'razorpay']]) {
      const r = await run('linked', ...words);
      expect([r.code, r.err]).toEqual([0, '']);
      expect(r.out).toContain('  1  Press “Razorpay”.\n  2  Press “Connect Razorpay”.');
      expect(r.out).toContain(ONE.where);
      expect(r.out).toContain(ONE.show_on_my_screen);
      expect(r.out).toContain(ONE.pictures);
      expect(asked.at(-1)).toBe('/api/sites/s1/how?q=connect%20razorpay');
    }
  });
  test('--json is the answer and nothing else', async () => {
    expect(JSON.parse((await run('linked', 'connect razorpay', '--json')).out)).toEqual(ONE);
  });
  test('nothing asked, or nothing that fits: the list', async () => {
    const all = await run('linked');
    expect(all.out).toContain('connect-razorpay  How do I connect Razorpay?');
    expect(all.err).toBe('');
    expect((await run('linked', 'the weather')).err).toContain('Nothing fits "the weather"');
  });
  test('no account linked: how to link it, and the pictures anyone can open', async () => {
    const r = await run('nobody', 'connect razorpay');
    expect([r.code, r.out]).toEqual([1, '']);
    expect(r.err).toContain('connect');
    expect(r.err).toContain('/how');
  });
  test('the link opens whole on every system: Windows would end it at the first &', () => {
    const url = 'https://app.ranktape.com/?site=a.example&view=settings&guide=goal';
    expect(opener(url, 'darwin')).toEqual(['open', [url]]);
    expect(opener(url, 'linux')).toEqual(['xdg-open', [url]]);
    expect(opener(url, 'win32')[1].at(-1)).toBe('https://app.ranktape.com/?site=a.example^&view=settings^&guide=goal');
  });
  test('handing over to a newer copy keeps the words together on Windows', () => {
    const typed = ['how', 'connect razorpay', '--site', 'a.example', '--query', 'late fees & "terms"'];
    expect(forShell(typed, 'darwin')).toEqual(typed);
    expect(forShell(typed, 'win32')).toEqual(['how', '"connect razorpay"', '--site', 'a.example', '--query', '"late fees & \\"terms\\""']);
  });
  test('a plan that ended is said in the server’s words', async () => {
    const r = await run('linked', 'ended');
    expect([r.code, r.err.trim()]).toEqual([1, 'Your free trial has ended.']);
  });
});
