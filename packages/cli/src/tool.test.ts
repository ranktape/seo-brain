import { afterEach, expect, test } from 'bun:test';
import { mkdtempSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import type { Fetcher } from '@ranktape/engine';
import { toolCommand } from './commands/tool';
import { parseArgs } from './ui';

const GOOD = `<!doctype html><html><head><title>Late Fee Calculator | Acme</title></head><body><main><h1>Late fee calculator</h1>
<label for="a">Amount</label><input id="a" type="number" value="1200"><button>Work it out</button>
<h2>How it is worked out</h2><p>The fee is the amount times the rate. For example, $1,200 at 1.5% is $18.</p><a href="/pricing">See what Acme does with late invoices</a></main></body></html>`;
const fetcher: Fetcher = async (url) => ({ status: url.endsWith('/late-fee-calculator') ? 200 : 404, url, headers: new Headers({ 'content-type': 'text/html' }), text: GOOD, ms: 1, redirected: false });

async function run(argv: string[]): Promise<{ out: string; code: number }> {
  const write = process.stdout.write.bind(process.stdout);
  let out = '';
  process.stdout.write = ((s: string) => ((out += s), true)) as typeof process.stdout.write;
  process.exitCode = 0;
  try {
    await toolCommand(parseArgs(argv), fetcher);
  } finally {
    process.stdout.write = write;
  }
  const code = Number(process.exitCode ?? 0);
  process.exitCode = 0;
  return { out, code };
}
afterEach(() => { process.exitCode = 0; });

test('a page that has what page one has is ready, and says where it can be better', async () => {
  const { out, code } = await run(['https://acme.example/late-fee-calculator', '--for', 'late fee calculator']);
  expect(code).toBe(0);
  expect(out).toContain("What the tools on Google's first page have");
  expect(out).toContain('It works on the page');
  expect(out).toContain("Ready: it has what the tools on Google's first page have.");
});

test('a page before it goes live, from its file; what is missing ends with code 1, and --json says why', async () => {
  const file = join(mkdtempSync(join(tmpdir(), 'rt-tool-')), 'late-fee.html');
  writeFileSync(file, '<html><head><title>Late fees</title></head><body><h1>Late fees</h1><p>Our calculator is coming.</p></body></html>');
  const { out, code } = await run([file, '--for', 'late fee calculator', '--json']);
  const r = JSON.parse(out) as { page: string; verdict: string; tests: Array<{ id: string; kind: string; verdict: string; why: string }> };
  expect([code, r.page, r.verdict]).toEqual([1, file, 'fix']);
  const works = r.tests.find((t) => t.id === 'works')!;
  expect([works.kind, works.verdict, works.why.length > 40]).toEqual(['must', 'fix', true]);
});

test('no page, a page that is not there, and no file are each said plainly', async () => {
  await expect(run([])).rejects.toThrow('Which page?');
  await expect(run(['https://acme.example/nope'])).rejects.toThrow("Couldn't open https://acme.example/nope: it answered 404.");
  await expect(run(['nope.html'])).rejects.toThrow('No page at nope.html.');
});
