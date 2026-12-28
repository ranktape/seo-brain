import { SECTIONS, SECTION_ORDER, claimOf, scoreOf, type Check, type Comparison, type Report } from '@ranktape/engine';

const MARK: Record<Check['status'], string> = { pass: 'PASS', warn: 'WARN', fail: 'FAIL', info: 'INFO', unknown: 'NOT MEASURED' };

function evidence(c: Check): string {
  if (!c.evidence?.length) return '';
  return `${c.evidence.map((e) => `  - ${e.url ? `${e.url}: ` : ''}${(e.saw ?? '').replace(/\n/g, ' / ')}`).join('\n')}\n`;
}

/**
 * The report as Markdown. This is the version your AI agent reads, so it has everything the PDF has,
 * plus all of the evidence.
 */
export function renderMarkdown(r: Report): string {
  const host = r.host.replace(/^www\./, '');
  const out: string[] = [];
  out.push(`# ${host}: ${scoreOf(r) === null ? 'no score, the home page did not open' : `${r.score}/100`}`);
  out.push(`Tested ${r.finishedAt.slice(0, 10)} with ranktape ${r.tool.version}${r.local ? ' on a local build' : ''}. ${r.pages.length} pages read, ${r.checks.length} checks.`);
  out.push(`Built with: ${r.stack.name} (${r.stack.confidence}). Name: ${r.brand.name}. Category: ${r.context.category || 'unknown'}.`);
  out.push('');
  out.push('Everything here was measured. "NOT MEASURED" means we had no way to check, and it does not change the score.');
  out.push('');
  out.push('## Scores');
  out.push('| Section | Question | Score |');
  out.push('|---|---|---|');
  for (const s of r.sections) out.push(`| ${s.title} | ${s.question} | ${s.score ?? 'not measured'} |`);
  out.push('');
  out.push('## Fix these first');
  for (const [i, f] of r.fixes.entries()) {
    out.push(`### ${i + 1}. ${f.what}`);
    out.push(`Why: ${f.title}. [${SECTIONS[f.section].title}, check \`${f.id}\`]`);
    out.push(`How: ${f.how}`);
    out.push(`Effort: ${f.effort}. Works in: ${f.speed}. Who: ${f.who === 'agent' ? 'an AI agent can do this' : 'needs the owner'}.`);
    if (f.code) out.push(`${f.code.file ? `In ${f.code.file}:\n` : ''}\`\`\`${f.code.lang}\n${f.code.text}\n\`\`\``);
    out.push('');
  }
  out.push('## The plan');
  for (const p of r.plan) out.push(`- **${p.when}**: ${p.what} (${p.who === 'agent' ? 'agent' : 'owner'}). How you'll know: ${p.measure}`);
  out.push('');
  out.push('## What a stranger sees');
  out.push(`Heading: "${r.human.headline}"`);
  if (r.human.subhead) out.push(`Then: "${r.human.subhead}"`);
  out.push(`Main button: ${r.human.mainButton || 'none'}. Price: ${r.human.price}. Proof: ${r.human.proof.join(', ') || 'none'}.`);
  out.push('');
  for (const p of r.human.review) out.push(`${p}\n`);
  out.push('Tagline starting points (blanks left on purpose; only the owner knows what makes them different):');
  for (const t of r.human.taglines) out.push(`- ${t}`);
  out.push('');
  out.push('Pages a site like this needs:');
  for (const route of r.human.routes) out.push(`- [${route.have ? 'x' : ' '}] ${route.path}${route.page ? ` (${route.page})` : ''}: ${route.why}`);
  out.push('');
  out.push(`## Your name: ${r.brand.name}`);
  out.push(`Written on the site as: ${r.brand.writtenAs.join(', ')}. Hard to spell: ${r.brand.spellRisk}/100. ${r.brand.spellNotes.join(' ')}`);
  if (r.brand.exact) {
    out.push(`Exact name in search boxes: ${r.brand.exact.reachesYou ? 'known' : `not known${r.brand.exact.leadsTo ? `, leads to "${r.brand.exact.leadsTo}"` : ''}`}.`);
    for (const [e, list] of Object.entries(r.brand.exact.suggested)) out.push(`- ${e}: ${(list ?? []).join(', ') || 'nothing'}`);
  }
  if (r.brand.rankSource && r.brand.exact) out.push(`Rank for your exact name (${r.brand.rankSource}): ${r.brand.exact.rank ?? 'not in the top results'}${r.brand.exact.topResult ? `, first is ${r.brand.exact.topResult}` : ''}.`);
  out.push('');
  if (r.brand.variants.length) {
    out.push('| They type | How it happens | Search box says |');
    out.push('|---|---|---|');
    for (const v of r.brand.variants) out.push(`| ${v.typed} | ${v.how} | ${v.reachesYou ? 'reaches you' : v.leadsTo === v.typed ? 'someone else\'s name' : v.leadsTo || 'nothing useful'} |`);
    out.push('');
  }
  out.push(`Other names to declare: ${r.brand.alternateNames.join(', ') || 'none'}.`);
  out.push(`Searches with your name: ${r.brand.intents.map((i) => `${i.query} ${i.covered ? `(page: ${i.page ?? 'yes'})` : '(no page)'}`).join('; ')}.`);
  out.push('');
  if (r.keywords.keywords.length) {
    out.push('## What people really search');
    out.push(`Source: ${r.keywords.source}. Demand compares phrases with each other. It isn't search volume.`);
    out.push('');
    out.push('| Phrase | Demand | Fit | Intent | Reach | Page |');
    out.push('|---|---|---|---|---|---|');
    for (const k of r.keywords.keywords) out.push(`| ${k.text} | ${k.demand} | ${k.fit} | ${k.intent} | ${k.reach} | ${k.page || `build ${k.suggestPage}`} |`);
    out.push('');
    if (r.keywords.questions.length) out.push(`Questions nobody answers yet on your site: ${r.keywords.questions.join('; ')}.\n`);
  }
  out.push('## Competitors');
  const reached = r.rivals.rivals.filter((x) => x.reached);
  if (reached.length) {
    out.push('| Name | Site | Found by | Heading | Price seen | Comparison pages |');
    out.push('|---|---|---|---|---|---|');
    for (const x of reached) out.push(`| ${x.name} | ${x.url} | ${x.from} | ${x.h1 || x.title} | ${x.priceSeen || '-'} | ${x.comparePages.join(', ') || '-'} |`);
    out.push('');
  } else {
    out.push('None confirmed from public data.');
  }
  if (r.rivals.namesSeen.length) out.push(`Names seen near yours (not confirmed): ${r.rivals.namesSeen.join(', ')}.`);
  if (r.rivals.onlyYou.length) out.push(`Only you say: ${r.rivals.onlyYou.join(', ')}.`);
  if (r.rivals.theyAllSay.length) out.push(`They all say, and you don't: ${r.rivals.theyAllSay.join(', ')}.`);
  if (r.rivals.everyoneSays.length) out.push(`Everyone says: ${r.rivals.everyoneSays.join(', ')}.`);
  if (r.rivals.positioning) out.push(`\nA first draft of your position: ${r.rivals.positioning}`);
  out.push('');
  out.push('## All checks');
  for (const id of SECTION_ORDER) {
    out.push(`### ${SECTIONS[id].title}: ${SECTIONS[id].question}`);
    for (const c of r.checks.filter((x) => x.section === id)) {
      // No source, no sentence: the reason links to the page it comes from (the graded rulebook).
      const src = (c.sources ?? []).map(claimOf).filter((x) => x && x.grade !== 'D').map((x) => `[${x!.source.publisher}](${x!.source.url})`);
      out.push(`- **${MARK[c.status]}** ${c.title} (\`${c.id}\`). ${c.why}${src.length ? ` Source: ${[...new Set(src)].join(', ')}.` : ''}`);
      const e = evidence(c);
      if (e) out.push(e.trimEnd());
    }
    out.push('');
  }
  out.push('## What we could not measure');
  for (const l of r.limits) out.push(`- ${l}`);
  out.push('');
  if (r.agentTasks.length) {
    out.push('## Tasks for your AI agent');
    out.push('These need a real web search, which this tool can\'t do on its own. If you have web search, do them and run the test again.');
    for (const t of r.agentTasks) out.push(`- Search "${t.query}". ${t.then}`);
    out.push('');
  }
  return out.join('\n');
}

export function renderCompareMarkdown(c: Comparison, host: string): string {
  const out: string[] = [];
  out.push(`# ${host.replace(/^www\./, '')}: before and after`);
  out.push(`${c.from.at.slice(0, 10)} to ${c.to.at.slice(0, 10)} (${c.days} days). Score ${c.from.score} → ${c.to.score} (${c.scoreDelta >= 0 ? '+' : ''}${c.scoreDelta}).`);
  out.push('');
  out.push(c.note);
  out.push('');
  out.push('| Section | Before | After | Change |');
  out.push('|---|---|---|---|');
  for (const s of c.sections) out.push(`| ${SECTIONS[s.id].title} | ${s.from ?? '-'} | ${s.to ?? '-'} | ${s.delta === null ? '-' : s.delta > 0 ? `+${s.delta}` : s.delta} |`);
  out.push('');
  const list = (title: string, items: string[]) => {
    if (!items.length) return;
    out.push(`## ${title}`);
    for (const i of items) out.push(`- ${i}`);
    out.push('');
  };
  list('Fixed', c.fixed.map((x) => x.title));
  list('Got worse', c.worse.map((x) => x.title));
  list('Now measured', c.newlyMeasured.map((x) => x.title));
  list('New pages for real searches', c.pagesAdded.map((p) => `${p.keyword} → ${p.page}`));
  list('Spellings that now reach you', c.spellingsWon);
  list('Spellings you lost', c.spellingsLost);
  list('Rankings that moved', c.rankChanges.map((r) => `${r.query}: ${r.from ?? 'not listed'} → ${r.to ?? 'not listed'}`));
  return out.join('\n');
}
