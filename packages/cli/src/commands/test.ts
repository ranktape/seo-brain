import { resolve as dnsResolve } from 'node:dns/promises';
import { writeFileSync } from 'node:fs';
import { join } from 'node:path';
import { runTest, scoreOf, SECTIONS, type Report, type SiteContext } from '@ranktape/engine';
import { renderMarkdown, renderPdf } from '@ranktape/report';
import { call, trackUrl } from '../api';
import { findBrowser, renderPage, screenshotPage } from '../browser';
import { bareDomain, connectLine, currentLink, ensureState, readFed, readProject, reportsDir, type SiteLink } from '../project';
import { bar, bold, CliError, dim, flag, has, list, note, progress, say, yellow, type Args } from '../ui';

const effort = { minutes: 'minutes', hours: 'hours', days: 'days' } as const;
const when = { today: 'works today', days: 'works in days', weeks: 'works in weeks' } as const;

async function resolves(domain: string): Promise<boolean | null> {
  try {
    await dnsResolve(domain);
    return true;
  } catch (e) {
    const code = (e as NodeJS.ErrnoException).code;
    return code === 'ENOTFOUND' || code === 'ENODATA' ? false : null;
  }
}

function stamp(d = new Date()): string {
  const p = (n: number) => String(n).padStart(2, '0');
  return `${d.getFullYear()}${p(d.getMonth() + 1)}${p(d.getDate())}-${p(d.getHours())}${p(d.getMinutes())}${p(d.getSeconds())}`;
}

export function printSummary(r: Report, paths: { pdf?: string; md: string; json: string }): void {
  const host = r.host.replace(/^www\./, '');
  say();
  say(`  ${bold(host)}   ${scoreOf(r) === null ? dim('no score: your home page did not open') : bold(`${r.score}/100`)}${r.unread ? dim('  from what we could see: your page arrived empty') : ''}`);
  say();
  for (const s of r.sections) say(`  ${SECTIONS[s.id].title.padEnd(8)} ${bar(s.score)}  ${s.score ?? dim('not measured')}`);
  say();
  if (r.fixes.length) {
    say(`  ${bold('Fix these first')}`);
    for (const [i, f] of r.fixes.slice(0, 5).entries()) {
      say(`  ${i + 1}. ${f.what}`);
      say(`     ${dim(`${effort[f.effort]} · ${when[f.speed]} · ${f.who === 'agent' ? 'your AI can do it' : 'needs you'}`)}`);
    }
    if (r.fixes.length > 5) say(`  ${dim(`and ${r.fixes.length - 5} more`)}`);
    say();
  }
  const unknown = r.checks.filter((c) => c.status === 'unknown').length;
  if (unknown) say(`  ${yellow(`${unknown} checks not measured`)} ${dim('(no key, or no data). They do not change your score. Run `ranktape doctor`.')}`);
  if (paths.pdf) say(`  PDF      ${paths.pdf}`);
  say(`  For AI   ${paths.md}`);
  say();
}

export async function testCommand(a: Args): Promise<void> {
  const project = readProject();
  const target = a._[0] ?? (has(a, 'local') ? project.localUrl : undefined) ?? project.url;
  if (!target) throw new CliError('Which site? Run: npx ranktape test your-site.com');
  const local = has(a, 'local') || /^(https?:\/\/)?(localhost|127\.0\.0\.1|\[::1\])([:/]|$)/.test(target);
  const json = has(a, 'json');

  const context: SiteContext = { ...project };
  delete (context as { url?: string }).url;
  delete (context as { localUrl?: string }).localUrl;
  const brand = flag(a, 'brand');
  if (brand) context.brand = brand;
  const category = flag(a, 'category');
  if (category) context.category = category;
  const audience = flag(a, 'audience');
  if (audience) context.audience = audience;
  const unique = list(a, 'unique');
  if (unique) context.unique = unique;
  const rivals = list(a, 'rivals') ?? list(a, 'competitors');
  if (rivals) context.rivals = rivals;
  const keywords = list(a, 'keywords');
  if (keywords) context.keywords = keywords;

  const browser = has(a, 'no-browser') ? null : findBrowser();
  const bar_ = progress();
  const report = await runTest({
    url: target,
    context,
    maxPages: Number(flag(a, 'pages')) || 30,
    local,
    noSearch: has(a, 'no-search'),
    search: { serper: process.env.SERPER_API_KEY, brave: process.env.BRAVE_API_KEY, fed: readFed() },
    pagespeedKey: process.env.PAGESPEED_API_KEY,
    render: browser ? (url) => renderPage(browser, url) : undefined,
    resolve: resolves,
    onProgress: (e) => (e.note ? bar_.found(e.note) : bar_.step(e.step, e.detail)),
  });
  bar_.done();

  ensureState();
  const host = report.host.replace(/^www\./, '').replace(/[^\w.-]/g, '_');
  const base = join(flag(a, 'out') ?? reportsDir(), `${host}-${stamp()}`);
  const jsonPath = `${base}.json`;
  const mdPath = `${base}.md`;
  writeFileSync(jsonPath, JSON.stringify(report, null, 2));
  writeFileSync(mdPath, renderMarkdown(report));

  let pdfPath: string | undefined;
  if (!has(a, 'no-pdf')) {
    let shot: string | undefined;
    if (browser && report.pages.length) {
      const p = `${base}.png`;
      if (await screenshotPage(browser, report.url, p)) shot = p;
    }
    pdfPath = `${base}.pdf`;
    await renderPdf(report, pdfPath, { screenshot: shot });
  }

  if (json) process.stdout.write(`${JSON.stringify(report)}\n`);
  else printSummary(report, { pdf: pdfPath, md: mdPath, json: jsonPath });

  // Sent only when you ask, or when you've connected this site and left publishing on.
  const link = currentLink(bareDomain(report.host));
  if (link && !local && !has(a, 'no-publish')) {
    await publishReport(link, report, json);
  } else if (!json && !link) {
    say(`  ${bold('Track what changes')}`);
    say(`  ${connectLine()}   ${dim('your dashboard shows the before and after, and your agent\'s work, live')}`);
    say();
  }
  if (!json && report.agentTasks.length) {
    say(`  ${dim(`Tasks for an AI agent with web search: ${report.agentTasks.length}. Run \`ranktape tasks\`.`)}`);
    say();
  }
}

export async function publishReport(link: SiteLink, report: Report, quiet = false): Promise<string | null> {
  try {
    const res = await call<{ id: string; scoreDelta: number | null }>(link, 'POST', '/grow/tests', report);
    const url = trackUrl(link, `&test=${res.id}`);
    if (!quiet) {
      say(`  ${bold('Track it here')}  ${url}`);
      if (res.scoreDelta !== null) say(`  ${dim(`Since your last test: ${res.scoreDelta >= 0 ? '+' : ''}${res.scoreDelta}`)}`);
      say();
    } else {
      note(`Track it here: ${url}`);
    }
    return url;
  } catch (e) {
    note(`Saved locally, but could not send it to your dashboard: ${(e as Error).message}`);
    return null;
  }
}
