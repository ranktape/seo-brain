/**
 * Builds the map behind `ranktape gaps` from Common Crawl, on one computer: about 30 GB are read over the network and never
 * kept, the tables take 4 GB, and it needs no key. On a laptop it takes an evening.
 *
 *   clickhouse server -- --http_port=8129 --path=<an empty folder>/        (clickhouse.com, free)
 *   bun studies/gaps/build.ts words|read|count|write [--crawl CC-MAIN-2026-51] [--files 3] [--out web.map]
 *
 * words   which words are words: seen on 12 websites or more in twelve files taken evenly from the crawl
 * read    the last part of every English page's address, as roots ("/blog/best-crm-for-dentists" is "crm dentist"), and how many
 *         websites have it. Stops and goes on where it was
 * count   every wording of one page brought together, and the websites added up
 * write   the file. Then: RANKTAPE_MAP=web.map ranktape gaps "what you sell"
 */
import { gunzipSync } from 'node:zlib';
import { LEAST, placeOf, readMap, stepOf, websitesWith, wordKey, writeMap } from '../../packages/engine/src/gapmap';
import { KEY_WORDS as K, rootOf } from '../../packages/engine/src/gapwords';

const CH = process.env.CLICKHOUSE_URL ?? 'http://127.0.0.1:8129';
const flag = (name: string, or: string) => process.argv[process.argv.indexOf(`--${name}`) + 1 || Infinity] ?? or;
const crawl = flag('crawl', 'CC-MAIN-2026-51');
const HOST = 'https://data.commoncrawl.org';
const ROOM = { max_threads: 4, max_memory_usage: 3_000_000_000, max_bytes_before_external_group_by: 1_200_000_000, max_bytes_before_external_sort: 1_200_000_000 };

async function ch(sql: string, settings: Record<string, string | number> = {}, body?: string): Promise<string> {
  const u = new URL(CH);
  for (const [k, v] of Object.entries(settings)) u.searchParams.set(k, String(v));
  if (body !== undefined) u.searchParams.set('query', sql);
  const r = await fetch(u, { method: 'POST', body: body ?? sql, timeout: false } as RequestInit);
  const t = await r.text();
  if (!r.ok) throw new Error(t.slice(0, 1500));
  return t;
}
const rows = async (sql: string) => (await ch(`${sql} FORMAT TSV`)).split('\n').filter(Boolean).map((l) => l.split('\t'));
const list = (words: readonly string[]) => `[${words.map((w) => `'${w}'`).join(',')}]`;

async function files(): Promise<string[]> {
  const r = await fetch(`${HOST}/crawl-data/${crawl}/cc-index-table.paths.gz`);
  if (!r.ok) throw new Error(`Common Crawl answered ${r.status} for ${crawl}`);
  return gunzipSync(new Uint8Array(await r.arrayBuffer())).toString().split('\n').filter((l) => l.includes('subset=warc/'));
}

/** The last part of an address that says something, as words, and what the part before it adds ("/templates/invoice"). */
const SAID = `CREATE OR REPLACE FUNCTION said AS (p) -> trimBoth(replaceRegexpAll(replaceRegexpOne(replaceRegexpOne(
  arrayFilter(x -> x != '' AND NOT match(x, '^(index|default|home|page|amp|feed|comments?|embed|reviews?|\\\\d+|[a-z]{2}(-[a-z]{2})?)(\\\\.(html?|php|aspx?))?$'), splitByChar('/', lower(decodeURLComponent(p))))[-1],
  '\\\\.(html?|php|aspx?|jsp|cfm|shtml)$', ''), '[-_](\\\\d{3,}|[a-f0-9]*\\\\d[a-z0-9]{6,}|[a-z]?\\\\d{4,}[a-z]?)$', ''), '[-_+.~ ]+', ' '))`;
const BEFORE = `CREATE OR REPLACE FUNCTION before AS (p) -> transform(arrayFilter(x -> x != '', splitByChar('/', lower(p)))[-2],
  ['alternatives','alternative','alternative-to','alternatives-to','templates','template','integrations','integration','calculators','examples','generators','converters'],
  ['alternative','alternative','alternative','alternative','template','template','integration','integration','calculator','examples','generator','converter'], '')`;
const COLS = 'url_host_registered_domain String, url_path String, content_languages String, fetch_status Int16';
const from = (f: string, more = '') => `(SELECT url_host_registered_domain, said(url_path) s0, before(url_path) b FROM url('${HOST}/${f}', Parquet, '${COLS}') WHERE content_languages LIKE 'eng%' AND fetch_status = 200 AND url_path != '/'${more})`;
const NET = { http_max_tries: 5, http_retry_initial_backoff_ms: 2000 };

async function words(): Promise<void> {
  await ch(SAID);
  await ch(BEFORE);
  await ch('CREATE TABLE IF NOT EXISTS seen (w String, d UInt64) ENGINE=MergeTree ORDER BY w');
  await ch('TRUNCATE TABLE seen');
  const all = await files();
  for (const i of [7, 40, 73, 100, 133, 160, 190, 215, 240, 262, 280, 293]) {
    await ch(`INSERT INTO seen SELECT DISTINCT arrayJoin(splitByChar(' ', s0)) w, cityHash64(url_host_registered_domain) FROM ${from(all[Math.floor((i * all.length) / 300)]!)} WHERE match(s0, '^[a-z0-9]+( [a-z0-9]+){1,9}$') AND match(w, '^[a-z0-9]{1,24}$')`, { ...ROOM, ...NET });
    console.log('words of file', i);
  }
  const got = await rows('SELECT w, uniqExact(d) n FROM seen GROUP BY w HAVING n >= 12');
  await ch('DROP DICTIONARY IF EXISTS words');
  await ch('CREATE OR REPLACE TABLE vocab (w String, r String) ENGINE=MergeTree ORDER BY w');
  await ch('INSERT INTO vocab FORMAT TSV', {}, got.map(([w]) => `${w}\t${rootOf(w!)}`).join('\n'));
  await ch("CREATE DICTIONARY words (w String, r String) PRIMARY KEY w SOURCE(CLICKHOUSE(TABLE 'vocab')) LAYOUT(COMPLEX_KEY_HASHED()) LIFETIME(0)");
  console.log(got.length, 'words');
}

async function read(): Promise<void> {
  await ch(SAID);
  await ch(BEFORE);
  await ch('CREATE TABLE IF NOT EXISTS pages (q String CODEC(ZSTD(9)), n UInt32 CODEC(ZSTD(3))) ENGINE=MergeTree ORDER BY q');
  await ch('CREATE TABLE IF NOT EXISTS done (crawl String, f UInt32) ENGINE=MergeTree ORDER BY (crawl, f)');
  const all = await files();
  const had = new Set((await rows(`SELECT f FROM done WHERE crawl = '${crawl}'`)).map(([f]) => Number(f)));
  const todo = all.map((f, i) => ({ f, i })).filter(({ i }) => !had.has(i)).slice(0, Number(flag('files', '9999')));
  for (const { f, i } of todo) {
    await ch('CREATE OR REPLACE TABLE one (d UInt64, s String) ENGINE=MergeTree ORDER BY s');
    await ch(`INSERT INTO one SELECT DISTINCT cityHash64(url_host_registered_domain), if(b = '' OR s0 = '' OR position(s0, substring(b, 1, 6)) > 0, s0, concat(s0, ' ', b)) s FROM ${from(f)} WHERE match(s, '^[a-z0-9]+( [a-z0-9]+){0,8}$') AND match(s, '[a-z]{3}')`, { ...ROOM, ...NET });
    // Up to four roots, or up to eight when it says what is sold and for whom ("crm for plastic surgery clinics in texas").
    await ch(`INSERT INTO pages SELECT q, uniqExact(d) FROM one INNER JOIN (
        SELECT s, arrayStringConcat(rs, ' ') q FROM (SELECT s, arrayMap(w -> dictGetOrDefault('words', 'r', w, '?'), splitByChar(' ', s)) r0, arraySort(arrayDistinct(arrayFilter(x -> x != '', r0))) rs FROM (SELECT DISTINCT s FROM one))
        WHERE NOT has(r0, '?') AND (length(rs) BETWEEN 1 AND 4 OR (s LIKE '% for %' AND length(rs) BETWEEN 5 AND 8))) j USING s GROUP BY q`, ROOM);
    await ch(`INSERT INTO done VALUES ('${crawl}', ${i})`);
    console.log(`file ${i} of ${all.length}`);
  }
  await ch('DROP TABLE IF EXISTS one');
}

/** `pageKey` of the engine, in SQL: TEST holds one against the other on a hundred thousand pages. */
async function count(): Promise<void> {
  await ch('DROP DICTIONARY IF EXISTS samed');
  await ch('CREATE OR REPLACE TABLE same (w String, k String) ENGINE=MergeTree ORDER BY w');
  await ch('INSERT INTO same FORMAT TSV', {}, Object.entries(K.same).filter(([a, b]) => a !== b).map((x) => x.join('\t')).join('\n'));
  await ch("CREATE DICTIONARY samed (w String, k String) PRIMARY KEY w SOURCE(CLICKHOUSE(TABLE 'same')) LAYOUT(COMPLEX_KEY_HASHED()) LIFETIME(0)");
  const [org, small, trades] = [K.org, K.small, K.trades].map(list) as [string, string, string];
  await ch('CREATE OR REPLACE FUNCTION pair AS (w, a, b, k) -> if(hasAll(w, [a, b]), arrayDistinct(arrayPushBack(arrayFilter(y -> y != a AND y != b, w), k)), w)');
  await ch(`CREATE OR REPLACE FUNCTION said_same AS (s) -> arrayDistinct(arrayMap(y -> dictGetOrDefault('samed', 'k', y, y), arrayFilter(y -> y NOT IN ('app', '', ${list(K.nothing).slice(1, -1)}) AND position(y, '>') = 0 AND NOT match(y, '^[0-9]+$'), splitByChar(' ', s))))`);
  await ch("CREATE OR REPLACE FUNCTION one_agent AS (w) -> if(has(w, 'realtor'), arrayFilter(y -> y NOT IN ('agent', 'broker'), w), w)");
  await ch(`CREATE OR REPLACE FUNCTION no_office AS (w) -> arrayStringConcat(arraySort(arrayDistinct(if(hasAny(w, ${trades}), arrayFilter(y -> NOT has(${org}, y), w), if(hasAny(w, ${small}) AND hasAny(w, ${org}), arrayPushBack(arrayFilter(y -> NOT has(${org}, y) AND NOT has(${small}, y), w), 'smb'), w)))), ' ')`);
  const key = `no_office(one_agent(${K.pairs.reduce((e, [a, b, k]) => `pair(${e}, '${a}', '${b}', '${k}')`, 'said_same(q)')}))`;
  // A hash for each, in sixteen parts, so adding up never needs more than one part in memory.
  const PART = 2 ** 60;
  await ch(`CREATE OR REPLACE TABLE hashed (h UInt64 CODEC(NONE), n UInt32) ENGINE=MergeTree PARTITION BY intDiv(h, ${PART}) ORDER BY tuple()`);
  await ch(`INSERT INTO hashed SELECT reinterpretAsUInt64(reverse(substring(MD5(k), 1, 8))), n FROM (SELECT ${key} k, n FROM pages) WHERE k != ''`, ROOM);
  await ch('CREATE OR REPLACE TABLE counted (h UInt64, c UInt32) ENGINE=MergeTree ORDER BY h');
  for (let i = 0; i < 16; i++) await ch(`INSERT INTO counted SELECT h, toUInt32(least(sum(n), 4000000000)) c FROM hashed WHERE intDiv(h, ${PART}) = ${i} GROUP BY h HAVING c >= ${LEAST}`, ROOM);
  await ch('DROP TABLE hashed');
  console.log((await rows('SELECT count(), sum(c) FROM counted'))[0]!.join(' pages, made '), 'times');
}

async function write(): Promise<void> {
  const known = (await rows("SELECT DISTINCT r FROM vocab WHERE r != ''")).map(([r]) => r!);
  const n = Number((await rows('SELECT count() FROM counted'))[0]![0]);
  const bits = Math.ceil(Math.log2(n + known.length)) + 9;
  const place = new Float64Array(n + known.length);
  const step = new Uint8Array(n + known.length);
  const res = await fetch(CH, { method: 'POST', body: `SELECT bitShiftRight(h, ${64 - bits}), c FROM counted ORDER BY h FORMAT RowBinary` });
  let rest = new Uint8Array(0);
  let k = 0;
  for await (const part of res.body as unknown as AsyncIterable<Uint8Array>) {
    const all = new Uint8Array(rest.length + part.length);
    all.set(rest);
    all.set(part, rest.length);
    const v = new DataView(all.buffer);
    const whole = all.length - (all.length % 12);
    for (let p = 0; p < whole; p += 12) {
      place[k] = v.getUint32(p + 4, true) * 2 ** 32 + v.getUint32(p, true);
      step[k++] = stepOf(v.getUint32(p + 8, true));
    }
    rest = all.slice(whole);
  }
  for (const w of known) {
    place[k] = placeOf(wordKey(w), bits);
    step[k++] = 0;
  }
  // Two pages with one hash are one page with the bigger number.
  const order = new Uint32Array(k).map((_, i) => i).sort((a, b) => place[a]! - place[b]! || step[b]! - step[a]!).filter((i, at, all) => !at || place[all[at - 1]!] !== place[i]);
  const file = writeMap({ crawl, read: Number(flag('addresses', '0')), bits, places: Float64Array.from(order, (i) => place[i]!), steps: Uint8Array.from(order, (i) => step[i]!) });
  await Bun.write(flag('out', 'web.map'), file);
  const map = readMap(file);
  console.log(`${n} pages, ${known.length} words, ${(file.length / 1e6).toFixed(1)} MB, sha256 ${new Bun.CryptoHasher('sha256').update(file).digest('hex')}, ${file.length} bytes`);
  for (const s of ['crm', 'crm for dentists', 'crm for dog trainers']) console.log(s, websitesWith(map, s));
}

const step = { words, read, count, write }[process.argv[2] ?? ''];
if (!step) throw new Error('Which step? words, read, count or write.');
await step();
