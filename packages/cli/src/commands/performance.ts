import { createReadStream, existsSync } from 'node:fs';
import { createInterface } from 'node:readline';
import { createGunzip } from 'node:zlib';
import { dpOf, grown, inWords, LogCount, nextMark, WAY_NAMES, WAYS, type Performance } from '@ranktape/engine';
import { call, trackUrl } from '../api';
import { bareDomain, cliLine, currentLink, readProject } from '../project';
import { bar, bold, CliError, dim, flag, green, has, list, onOneLine, plainPath, red, say, type Args } from '../ui';

const WIDE = 60;
const n = (x: number) => x.toLocaleString('en-US');
const signed = (p: number) => (p > 0 ? green(`+${p.toFixed(1)}`) : p < 0 ? red(`−${Math.abs(p).toFixed(1)}`) : '');

/** 10, 100, 1k … under the bar, each where that many people would end. */
function marks(): string {
  let line = '';
  for (const [dp, word] of [[10, '10'], [20, '100'], [30, '1k'], [40, '10k'], [50, '100k'], [60, '1M'], [70, '10M'], [80, '100M'], [90, '1B']] as const) line = `${line.padEnd(Math.round((dp / 100) * WIDE))}╵${word}`;
  return line;
}

export function performanceLines(p: Performance, o: { site?: string; byWay?: boolean; note?: string } = {}): string[] {
  // What chance alone makes with so few people is no move: then no point of it is shown.
  const g = p.grown?.sure ? p.grown : null;
  const moved = g && g.points !== 0 ? `${g.points > 0 ? green('▲') : red('▼')} ${signed(g.points)}   ` : '';
  const out = ['', `  ${bold(p.dp.toFixed(1))}  Domain Performance${o.site ? dim(`  ${onOneLine(o.site)}`) : ''}`, `  ${moved}${inWords(p)}`, '', `  ${bar(p.dp, WIDE)}`, dim(`  ${marks()}`)];
  if (o.byWay !== false && p.people > 0) {
    out.push('');
    const wide = Math.max(...WAYS.map((w) => WAY_NAMES[w].length));
    const nums = Math.max(...WAYS.map((w) => n(p.ways[w]).length));
    for (const w of WAYS) out.push(`  ${WAY_NAMES[w].padEnd(wide)}  ${n(p.ways[w]).padStart(nums)}  ${signed(g?.parts.find((x) => x.way === w)?.points ?? 0)}`.trimEnd());
  }
  out.push('', dim('  10 people in 28 days are DP 10, 100 are 20, 1,000 are 30. Three points more is twice as many. Ads are left out.'));
  if (o.note) out.push(dim(`  ${o.note}`));
  out.push('');
  return out;
}

const number = (a: Args, name: string): number | null => {
  const v = flag(a, name);
  if (v === undefined) {
    if (has(a, name)) throw new CliError(`--${name} needs a number, like --${name} 1200.`);
    return null;
  }
  const x = Number(v.replace(/[,_ ]/g, ''));
  if (!Number.isFinite(x) || x < 0) throw new CliError(`--${name} needs a number, like --${name} 1200. Got "${onOneLine(v)}".`);
  return Math.round(x);
};

/** From two numbers you already have, from any tool: the people of the last 28 days, and of the 28 before. */
function fromNumbers(people: number, before: number | null): Performance {
  const only = (x: number) => ({ search: 0, ai: 0, links: 0, name: x });
  return { dp: dpOf(people), people, ways: only(people), days: 28, next: nextMark(people), grown: before ? { ...grown(only(before), only(people)), days: 28, from: dpOf(before), before } : null, week: null, line: [] };
}

async function fromLogs(files: string[], own: string): Promise<{ p: Performance; count: LogCount }> {
  const count = new LogCount(own);
  for (const f of files) {
    const path = plainPath(f);
    if (!existsSync(path)) throw new CliError(`There is no file ${path}.`);
    const raw = createReadStream(path);
    const zip = path.endsWith('.gz') ? raw.pipe(createGunzip()) : null;
    // A pipe doesn't hand its reader the error of the file behind it.
    await new Promise<void>((done, fail) => {
      raw.on('error', fail);
      zip?.on('error', fail);
      createInterface({ input: zip ?? raw, crlfDelay: Infinity }).on('line', (l) => count.add(l)).on('close', done);
    }).catch((e: Error) => {
      throw new CliError(`${path} could not be read: ${e.message}`);
    });
  }
  if (!count.lines) throw new CliError('That log is empty.');
  if (count.read < count.lines / 2) throw new CliError(`Only ${n(count.read)} of ${n(count.lines)} lines could be read. It reads the usual log of nginx, Apache and Caddy, and logs with one JSON object a line.`);
  return { p: count.result(), count };
}

/**
 * ranktape dp [site] [--log access.log,access.log.1.gz] [--people 1200 --before 800] [--json]
 * Domain Performance: how many people a domain brings by itself. From the dashboard this folder is connected to, from a
 * server's log (read here, sent nowhere), or from numbers you have.
 */
export async function performanceCommand(a: Args): Promise<void> {
  const site = a._[0] ? bareDomain(a._[0]) : bareDomain(readProject().url ?? '');
  const people = number(a, 'people');
  const before = number(a, 'before');
  const logs = list(a, 'log');
  if (has(a, 'log') && !logs?.length) throw new CliError('Which file? Like --log /var/log/nginx/access.log');
  if (before !== null && people === null) throw new CliError('--before goes with --people: the last 28 days, and the 28 before them.');

  let p: Performance;
  let o: Parameters<typeof performanceLines>[1] = { site };
  if (people !== null) {
    p = fromNumbers(people, before);
    o = { site, byWay: false };
  } else if (logs) {
    const read = await fromLogs(logs, site);
    p = read.p;
    o = { site, note: `From ${n(read.count.read)} lines of your log, read on this computer. A person there is an address with a browser, so somebody on two networks counts twice.${site ? '' : ' Name your site (ranktape dp yoursite.com --log …), or going from page to page looks like a link.'}` };
  } else {
    const link = currentLink(site || undefined);
    if (!link) {
      throw new CliError(
        [`Nobody here counts ${site || 'your site'} yet, and DP is counted, never guessed. Three ways:`, '', `  ranktape dp ${site || 'yoursite.com'} --log /var/log/nginx/access.log   from your server's log, nothing is sent`, '  ranktape dp --people 1200 --before 800                  from numbers you have: 28 days, and the 28 before', `  ${cliLine()} setup   counted every day on your dashboard`].join('\n'),
      );
    }
    p = await call<Performance>(link, 'GET', '/grow/performance');
    o = { site: link.domain, note: trackUrl(link, '&tab=domain') };
  }
  if (has(a, 'json')) return void say(JSON.stringify({ ...(site ? { site } : {}), dp: p.dp, people: p.people, days: p.days, ...(o?.byWay === false ? {} : { ways: p.ways }), next: p.next, grown: p.grown, ...(p.line.length ? { line: p.line } : {}) }));
  for (const line of performanceLines(p, o)) say(line);
}
