import { afterEach, describe, expect, test } from 'bun:test';
import { mkdtempSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import type { Fetcher } from '@ranktape/engine';
import { writeCommand } from './commands/write';
import { parseArgs } from './ui';

const RIVAL = '<html><head><title>CRM guide</title></head><body><main><h1>CRM guide</h1><p>A CRM helps you manage customer relationships. It stores contacts and tracks deals. Most CRMs offer a free trial so you can test them first.</p></main></body></html>';

/** Pages answer from this list; anything else is a 404. Every address asked is written down. */
function stand(pages: Record<string, string>): { fetcher: Fetcher; asked: string[] } {
  const asked: string[] = [];
  const fetcher: Fetcher = async (url) => {
    asked.push(url);
    const text = pages[url];
    return { status: text ? 200 : 404, url, headers: new Headers({ 'content-type': 'text/html' }), text: text ?? '', ms: 1, redirected: false };
  };
  return { fetcher, asked };
}

async function run(argv: string[], fetcher: Fetcher): Promise<{ out: string; code: number }> {
  const write = process.stdout.write.bind(process.stdout);
  let out = '';
  process.stdout.write = ((s: string) => ((out += s), true)) as typeof process.stdout.write;
  process.exitCode = 0;
  try {
    await writeCommand(parseArgs(argv), fetcher);
  } finally {
    process.stdout.write = write;
  }
  const code = Number(process.exitCode ?? 0);
  process.exitCode = 0;
  return { out, code };
}

const draft = (text: string) => {
  const file = join(mkdtempSync(join(tmpdir(), 'omh-write-')), 'draft.md');
  writeFileSync(file, text);
  return file;
};

afterEach(() => {
  process.exitCode = 0;
});

describe('ranktape write', () => {
  test('a draft that repeats the page that ranks fails, with exit code 1, and names the page it compared', async () => {
    const file = draft('A CRM helps you manage customer relationships. It stores contacts and tracks deals. Most CRMs offer a free trial so you can test them first.');
    const s = stand({ 'https://rival.example/crm': RIVAL });
    const { out, code } = await run([file, '--rivals', 'https://rival.example/crm,https://gone.example/x', '--json'], s.fetcher);
    const r = JSON.parse(out);
    expect(code).toBe(1);
    expect(r.verdict).toBe('fix');
    expect(r.tests.find((t: { id: string }) => t.id === 'gain').verdict).toBe('fix');
    expect(r.rivals_read).toBe(1);
    expect(r.rivals_missed).toEqual(['https://gone.example/x (answered 404)']);
    expect(s.asked.sort()).toEqual(['https://gone.example/x', 'https://rival.example/crm']);
  });

  test('a ready draft exits 0 and says so in words', async () => {
    const file = draft(
      [
        '# What a website costs in 2026',
        'A basic website costs $500 to $3,000 in 2026, and a shop with payments starts near $5,000 ([Clutch survey](https://clutch.co/web-designers/pricing)).',
        '## Where the money goes',
        'Design takes half. We billed 40 hours for our last bakery site, and 22 went to photos and layout. Hosting is cheap: $5 a month on Netlify for that one.',
      ].join('\n\n'),
    );
    const { out, code } = await run([file, '--query', 'how much does a website cost'], stand({}).fetcher);
    expect(code).toBe(0);
    expect(out).toContain('Ready:');
    expect(out).not.toContain('✗');
  });

  test('the earlier version can be a file: a year-only change is caught', async () => {
    const before = draft('# Best CRMs for 2026\n\nOur 2026 pick is Folk for small teams. HubSpot suits sales teams.');
    const now = draft('# Best CRMs for 2027\n\nOur 2027 pick is Folk for small teams. HubSpot suits sales teams.');
    const { out, code } = await run([now, '--before', before], stand({}).fetcher);
    expect(code).toBe(1);
    expect(out).toContain('same as the live page');
  });

  test('no file: a plain error that shows how to call it', async () => {
    await expect(run([], stand({}).fetcher)).rejects.toThrow(/ranktape write <file or address>/);
    await expect(run(['/no/such/draft.md'], stand({}).fetcher)).rejects.toThrow(/No draft at/);
  });
});
