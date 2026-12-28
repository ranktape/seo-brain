// Opens each page once. robots.txt first, one page at a time from a website, and never again after a refusal.
//
//   bun read.ts <folder> [seconds] [websites at once]      reads questions.json, fills pages/ and read.log
//
// It writes as it goes: stop it and start it again as you like.
import { appendFileSync, existsSync, mkdirSync, readFileSync } from 'node:fs';
import { allowed, parseRobots, type Robots } from '../../packages/engine/src/robots';
import { fileOf, type Question } from './kit';

const [folder, seconds = '240', lanes = '24'] = process.argv.slice(2);
if (!folder) throw new Error('Say the folder that holds questions.json');
mkdirSync(`${folder}/pages`, { recursive: true });
const log = `${folder}/read.log`;
const done = new Set(existsSync(log) ? readFileSync(log, 'utf8').split('\n').map((l) => l.split('\t')[0]) : []);
const note = (url: string, what: string | number) => appendFileSync(log, `${fileOf(url)}\t${what}\t${url}\n`);
const NAME = 'Mozilla/5.0 (compatible; PageReader/1.0)';

async function get(url: string, ms: number): Promise<{ status: number; type: string; bytes: Uint8Array<ArrayBuffer> }> {
  const r = await fetch(url, { headers: { 'user-agent': NAME, accept: 'text/html', 'accept-language': 'en', 'accept-encoding': 'gzip' }, signal: AbortSignal.timeout(ms) });
  return { status: r.status, type: r.headers.get('content-type') ?? '', bytes: new Uint8Array(await r.arrayBuffer()).slice(0, 3_000_000) };
}

const sites = new Map<string, string[]>();
for (const url of new Set(((await Bun.file(`${folder}/questions.json`).json()) as Question[]).flatMap((x) => x.pages.map((p) => p.url)))) {
  if (done.has(fileOf(url))) continue;
  const host = new URL(url).hostname;
  sites.set(host, [...(sites.get(host) ?? []), url]);
}
const line = [...sites.values()].sort((a, b) => b.length - a.length);
const end = Date.now() + Number(seconds) * 1000;
let opened = 0;

async function visit(urls: string[]): Promise<void> {
  let rules: Robots | null = null;
  try {
    const r = await get(`${new URL(urls[0]!).origin}/robots.txt`, 7000);
    if (r.status === 200 && !/html/.test(r.type)) rules = parseRobots(new TextDecoder().decode(r.bytes));
  } catch {
    // No robots.txt says nothing against it.
  }
  for (const [i, url] of urls.entries()) {
    if (Date.now() > end) return;
    const u = new URL(url);
    if (rules && !allowed(rules, 'PageReader', u.pathname + u.search)) {
      note(url, 'robots');
      continue;
    }
    try {
      const r = await get(url, 14_000);
      note(url, r.status);
      if (r.status === 200 && /html/.test(r.type)) {
        await Bun.write(`${folder}/pages/${fileOf(url)}.gz`, Bun.gzipSync(r.bytes));
        opened++;
      }
      if ([401, 403, 429, 503].includes(r.status)) {
        for (const left of urls.slice(i + 1)) note(left, 'refused before');
        return;
      }
    } catch (e) {
      note(url, (e as Error).name);
    }
    await Bun.sleep(900);
  }
}
await Promise.all(Array.from({ length: Number(lanes) }, async () => {
  for (let urls = line.shift(); urls && Date.now() < end; urls = line.shift()) await visit(urls);
}));
console.log(`${opened} opened, ${line.length} websites left`);
