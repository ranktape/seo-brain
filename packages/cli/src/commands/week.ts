import { gatherWeek, googleLine, dayName, defaultFetcher, weekPage, type BrainWeek, type Fetcher } from '@ranktape/engine';
import { bold, dim, green, has, note, onOneLine, say, yellow, type Args } from '../ui';

/** Lines no wider than a terminal, each starting under the first. */
function folded(text: string, indent: string, width = 96): string {
  const lines: string[] = [];
  let line = '';
  for (const w of onOneLine(text).split(' ')) {
    if (line && line.length + 1 + w.length > width - indent.length) {
      lines.push(line);
      line = w;
    } else line = line ? `${line} ${w}` : w;
  }
  lines.push(line);
  return lines.map((l) => `${indent}${l}`).join('\n');
}

function print(w: BrainWeek): void {
  const c = w.google.coming;
  say();
  say(`  ${bold(`Week ${Number(w.week.slice(6))} of ${w.week.slice(0, 4)}`)}`);
  say();
  say(`  ${w.google.state === 'quiet' ? green('●') : yellow('●')} ${folded(googleLine(w.google), '    ').trimStart()}`);
  if (c) say(folded(`Coming: the ${c.name}${c.about ? `, about ${c.about}` : ''}.`, '    '));
  say();
  say(`  ${bold('Look at these on your site')}`);
  for (const [i, l] of w.looks.entries()) {
    say(`  ${i + 1}. ${l.asks}`);
    if (l.now) say(folded(l.now, '     '));
    say(dim(folded(l.free.replace(/`/g, ''), '     ')));
  }
  const news = w.news.length ? w.news : w.before ? [w.before] : [];
  if (news.length) {
    say();
    say(`  ${bold(w.news.length ? 'Google and Bing wrote this week' : 'The last thing Google or Bing wrote that touches most sites')}`);
    for (const n of news) {
      say(folded(`${dayName(n.date)}, ${n.from}: ${n.title}`, '  '));
      say(dim(`  ${n.url}`));
    }
  }
  if (w.rules.read) {
    say();
    say(`  ${w.rules.gone.length ? yellow('●') : green('●')} ${w.rules.found} of ${w.rules.read} rules still say so on their own page.${w.rules.unreachable ? ` ${w.rules.unreachable} couldn't be opened today.` : ''}`);
    for (const g of w.rules.gone) say(folded(`Switched off: ${g.says}`, '    '));
  }
  say();
}

/**
 * ranktape week [--rules] [--md] [--json]
 * What Google is doing this week, and the eight things to look at on your site. Read live from Google and Bing.
 * --rules also opens the page behind every rule again and looks for its words (about a minute).
 */
export async function weekCommand(a: Args, fetcher: Fetcher = defaultFetcher, now = Date.now()): Promise<void> {
  const rules = has(a, 'rules');
  if (rules) note(dim('  Opening the page behind every rule, slowly. About a minute.'));
  const { week, missed } = await gatherWeek(
    async (url) => {
      const r = await fetcher(url, { timeoutMs: 20_000, maxBytes: 3_000_000, asIs: true });
      if (r.error) throw new Error(r.error);
      return { status: r.status, text: r.text, url: r.url };
    },
    { now, rules },
  );
  if (has(a, 'json')) say(JSON.stringify({ ...week, missed }));
  else if (has(a, 'md')) say(weekPage(week));
  else print(week);
  for (const m of missed) note(yellow(`  Not read this time: ${m}.`));
}
