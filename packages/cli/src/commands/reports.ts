import { writeFileSync } from 'node:fs';
import { compareReports, SECTIONS, type Report } from '@ranktape/engine';
import { renderComparePdf, renderCompareMarkdown } from '@ranktape/report';
import { needLink, trackUrl } from '../api';
import { allLinks, bareDomain, connectLine, currentLink, latestReport, readFed, readReport, removeLink, reportFiles, writeFed } from '../project';
import { bold, CliError, dim, flag, green, has, red, say, yellow, type Args } from '../ui';
import { publishReport } from './test';

function pick(a: Args): Report {
  return a._[0] && a._[0].endsWith('.json') ? readReport(a._[0]) : latestReport();
}

export function fixesCommand(a: Args): void {
  const r = pick(a);
  const section = flag(a, 'section');
  const list = section ? r.fixes.filter((f) => f.section === section) : r.fixes;
  if (has(a, 'json')) return void say(JSON.stringify(list));
  if (!list.length) return void say('Nothing to fix here.');
  for (const [i, f] of list.entries()) {
    say(`${bold(`${i + 1}. ${f.what}`)}  ${dim(f.id)}`);
    say(`   ${dim(`${SECTIONS[f.section].title}: ${f.title}`)}`);
    say(`   ${f.how}`);
    say(`   ${dim(`${f.effort} · ${f.speed === 'today' ? 'works today' : `works in ${f.speed}`} · ${f.who === 'agent' ? 'your AI can do it' : 'needs you'}`)}`);
    if (f.code) {
      say(`   ${dim(f.code.file ? `In ${f.code.file}:` : 'Code:')}`);
      for (const l of f.code.text.split('\n')) say(`     ${l}`);
    }
    const evidence = r.checks.find((c) => c.id === f.id)?.evidence ?? [];
    if (evidence.length) {
      say(`   ${dim('What we saw:')}`);
      for (const e of evidence.slice(0, 6)) say(`     ${dim('·')} ${(e.saw ?? e.url ?? '').replace(/\n/g, ' / ')}`);
    }
    say();
  }
}

export function brandCommand(a: Args): void {
  const r = pick(a);
  const b = r.brand;
  if (has(a, 'json')) return void say(JSON.stringify(b));
  say(`${bold(b.name)}  ${dim(`written as ${b.writtenAs.join(', ')}`)}`);
  if (b.spellNotes.length) say(dim(b.spellNotes.join(' ')));
  say();
  if (b.exact) {
    say(`Type "${b.exact.typed}": ${b.exact.reachesYou ? green('search boxes know you') : yellow(b.exact.leadsTo ? `search boxes offer "${b.exact.leadsTo}"` : 'search boxes do not know it yet')}`);
    for (const [e, l] of Object.entries(b.exact.suggested)) say(`  ${dim(e.padEnd(11))} ${(l ?? []).slice(0, 5).join(', ') || dim('nothing')}`);
    say();
  }
  for (const v of b.variants) {
    const dest = v.reachesYou ? green('reaches you') : v.leadsTo === v.typed ? red("someone else's name") : v.leadsTo ? red(`→ ${v.leadsTo}`) : yellow('nothing useful');
    say(`  ${v.typed.padEnd(16)} ${dest.padEnd(30)} ${dim(v.how)}${v.rank ? dim(`  · rank ${v.rank}`) : ''}`);
  }
  say();
  if (b.alternateNames.length) say(`Other names to declare: ${b.alternateNames.join(', ')}`);
}

export function keywordsCommand(a: Args): void {
  const r = pick(a);
  if (has(a, 'json')) return void say(JSON.stringify(r.keywords));
  say(dim(`Source: ${r.keywords.source || 'none in this run'}. Demand compares phrases with each other. It is not search volume.`));
  say();
  for (const reach of ['specialty', 'wide'] as const) {
    const list = r.keywords.keywords.filter((k) => k.reach === reach && k.intent !== 'brand');
    if (!list.length) continue;
    say(bold(reach === 'specialty' ? 'Own these first' : 'Then widen to'));
    for (const k of list.slice(0, 25)) say(`  ${String(k.demand).padStart(3)}  ${k.text.padEnd(44)} ${k.page ? dim(`on ${k.page}`) : yellow(`build ${k.suggestPage}`)}`);
    say();
  }
  if (r.keywords.questions.length) {
    say(bold('Questions you do not answer yet'));
    for (const q of r.keywords.questions) say(`  ${q}`);
  }
}

export function rivalsCommand(a: Args): void {
  const r = pick(a);
  if (has(a, 'json')) return void say(JSON.stringify(r.rivals));
  const reached = r.rivals.rivals.filter((x) => x.reached);
  if (reached.length) {
    say(bold('Compared with'));
    for (const x of reached) say(`  ${x.name.padEnd(18)} ${dim(x.url)}  ${x.priceSeen || dim('no price seen')}  ${x.comparePages.length ? `${x.comparePages.length} comparison pages` : ''}`);
    say();
  } else {
    say('No competitors confirmed yet. List them in ranktape.json under "rivals", or run `ranktape tasks`.');
  }
  if (r.rivals.namesSeen.length) say(`Names seen near yours: ${r.rivals.namesSeen.join(', ')}`);
  if (r.rivals.onlyYou.length) say(`Only you say: ${r.rivals.onlyYou.join(', ')}`);
  if (r.rivals.theyAllSay.length) say(`They all say: ${r.rivals.theyAllSay.join(', ')}`);
  if (r.rivals.positioning) say(`\nA first draft: ${r.rivals.positioning}`);
}

export function tasksCommand(a: Args): void {
  const r = pick(a);
  if (has(a, 'json')) return void say(JSON.stringify(r.agentTasks));
  if (!r.agentTasks.length) return void say('No tasks. This run already had real search results.');
  say(bold('Tasks for an AI agent with web search'));
  say(dim('Google does not let scripts read its results. An agent with its own web search can fill this in.'));
  say();
  for (const t of r.agentTasks) {
    say(`  Search: ${bold(t.query)}`);
    say(`  ${dim(t.then)}`);
    say();
  }
}

/** An agent's own search results, kept for the next test. */
export function feedCommand(a: Args): void {
  const q = a._[0];
  const raw = flag(a, 'results');
  if (!q || !raw) throw new CliError('Usage: ranktape feed "your query" --results \'[{"url":"https://…","title":"…"}]\'');
  let parsed: unknown;
  try {
    parsed = JSON.parse(raw);
  } catch {
    throw new CliError('--results must be JSON: [{"url":"https://…","title":"…"}]');
  }
  if (!Array.isArray(parsed) || parsed.some((x) => typeof (x as { url?: unknown }).url !== 'string')) throw new CliError('--results must be a list of {"url","title"}, top result first.');
  const fed = readFed();
  fed[q.toLowerCase()] = (parsed as Array<{ url: string; title?: string }>).slice(0, 10).map((x) => ({ url: x.url, title: x.title ?? '' }));
  writeFed(fed);
  say(`Saved ${fed[q.toLowerCase()]!.length} results for "${q}". The next \`ranktape test\` will use them.`);
}

export async function compareCommand(a: Args): Promise<void> {
  let from: Report;
  let to: Report;
  if (a._[0] && a._[1]) {
    from = readReport(a._[0]);
    to = readReport(a._[1]);
  } else {
    const latest = latestReport();
    const host = latest.host.replace(/^www\./, '').replace(/[^\w.-]/g, '_');
    const files = reportFiles(host);
    if (files.length < 2) throw new CliError('You need two tests to compare. Make your changes, then run the test again.');
    from = readReport(files[files.length - 2]!);
    to = readReport(files[files.length - 1]!);
  }
  const c = compareReports(from, to);
  if (has(a, 'json')) return void say(JSON.stringify(c));
  const host = to.host.replace(/^www\./, '');
  say();
  say(`  ${bold(host)}   ${c.from.score} → ${bold(c.to.score)}   ${c.scoreDelta > 0 ? green(`+${c.scoreDelta}`) : c.scoreDelta < 0 ? red(c.scoreDelta) : dim('no change')}`);
  say();
  for (const s of c.sections) say(`  ${SECTIONS[s.id].title.padEnd(8)} ${String(s.from ?? '-').padStart(3)} → ${String(s.to ?? '-').padStart(3)}   ${s.delta ? (s.delta > 0 ? green(`+${s.delta}`) : red(s.delta)) : dim('=')}`);
  say();
  for (const x of c.fixed) say(`  ${green('✓')} ${x.title}`);
  for (const x of c.worse) say(`  ${red('✗')} ${x.title}`);
  for (const x of c.pagesAdded) say(`  ${green('+')} ${x.keyword} ${dim(`→ ${x.page}`)}`);
  for (const x of c.spellingsWon) say(`  ${green('✓')} "${x}" now reaches you`);
  say();
  say(`  ${dim(c.note)}`);
  say();
  if (!has(a, 'no-pdf')) {
    const stem = reportFiles(host.replace(/[^\w.-]/g, '_')).at(-1)?.replace(/\.json$/, '') ?? `./${host}`;
    const pdf = `${stem}-compare.pdf`;
    await renderComparePdf(c, from, to, pdf);
    writeFileSync(`${stem}-compare.md`, renderCompareMarkdown(c, to.host));
    say(`  PDF   ${pdf}`);
    say();
  }
  const link = currentLink(bareDomain(to.host));
  if (link) {
    say(`  ${bold('See it live')}  ${trackUrl(link)}`);
    say();
  }
}

export async function publishCommand(a: Args): Promise<void> {
  const r = pick(a);
  const link = needLink(flag(a, 'site') ?? bareDomain(r.host));
  const url = await publishReport(link, r, has(a, 'json'));
  if (has(a, 'json')) say(JSON.stringify({ url }));
}

export function sitesCommand(a: Args): void {
  const links = allLinks();
  if (has(a, 'json')) return void say(JSON.stringify(links.map((l) => ({ id: l.id, domain: l.domain, app: l.app }))));
  if (!links.length) return void say(`Nothing connected yet. Run: ${connectLine()}`);
  for (const l of links) say(`  ${l.domain}  ${dim(l.app)}`);
}

export function disconnectCommand(a: Args): void {
  const d = a._[0];
  if (!d) throw new CliError('Usage: ranktape disconnect your-site.com');
  say(removeLink(bareDomain(d)) ? `Removed ${d} from this computer. To cancel its key as well, go to Settings → API keys.` : `${d} wasn't connected.`);
}
