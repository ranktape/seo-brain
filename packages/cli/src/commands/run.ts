import type { RunSheet } from '@ranktape/engine';
import { call, needLink } from '../api';
import { fromEnv } from '../project';
import { bold, dim, flag, has, say, type Args } from '../ui';

/**
 * A run: everything about the site looked at again. RankTape reads the pages and the competitors' lists itself. This
 * prints what only an AI can do (the searches to look up, the questions to ask) and how to send each result. Every
 * result counts on the owner's dashboard the moment it is sent, so there is nothing to report at the end.
 */

/** The sheet as lines for a terminal. What is left is listed; a job with nothing left says so in one line. */
export function runLines(sheet: RunSheet): string[] {
  const out: string[] = [bold(`Run for ${sheet.site}`), dim(sheet.owner), ''];
  for (const j of sheet.jobs) {
    const count = j.job === 'google' ? '' : `  ${dim(`${j.done} of ${j.of} sent`)}`;
    out.push(`${bold(j.title)}${count}`);
    if (j.job !== 'google' && !j.left.length) {
      // Nothing left to send: all of it arrived, or the run was closed before the rest did.
      out.push(j.done >= j.of ? '  All sent.' : '  The run was closed before the rest came back.', '');
      continue;
    }
    out.push(`  ${j.how}`);
    for (const x of j.left) out.push(`    - ${x}`);
    out.push('');
  }
  if (sheet.came_back?.length) {
    out.push(bold('What came back'));
    for (const line of sheet.came_back) out.push(`  ${line}`);
    out.push('');
  }
  if (sheet.jobs.some((j) => j.left.length || j.job === 'google')) {
    out.push(bold('Rules'));
    for (const r of sheet.rules) out.push(`  - ${r}`);
    out.push('');
  }
  out.push(sheet.then);
  return out;
}

export async function runCommand(a: Args): Promise<void> {
  const link = needLink(flag(a, 'site'));
  const cannot = flag(a, 'cannot');
  const sheet = await call<RunSheet>(link, 'POST', '/grow/run/jobs', {
    agent: flag(a, 'agent') ?? fromEnv('AGENT'),
    ...(cannot ? { cannot: cannot.split(',').map((x) => x.trim()) } : {}),
    ...(has(a, 'again') ? { again: true } : {}),
  });
  if (has(a, 'json')) return void say(JSON.stringify(sheet));
  for (const line of runLines(sheet)) say(line);
}
