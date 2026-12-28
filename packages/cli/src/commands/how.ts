import { call } from '../api';
import { connectLine, currentLink, knownApp } from '../project';
import { bold, CliError, dim, flag, has, note, say, type Args } from '../ui';
import { canOpenBrowser, openBrowser } from './connect';

/** `ranktape how "connect razorpay"`: the exact presses in the dashboard, and a link that shows them on your own screen. */

interface How {
  guide?: string;
  how_to: string;
  you_get: string;
  where: string;
  steps: Array<{ step: number; do: string }>;
  it_worked_when: string;
  show_on_my_screen: string;
  pictures: string;
  who_may?: string;
  note?: string;
  also?: Array<{ guide: string; how_to: string }>;
}
interface Every {
  nothing_fits?: string;
  guides: Record<string, string[]>;
  pictures: string;
}

export async function howCommand(a: Args): Promise<void> {
  const link = currentLink(flag(a, 'site'));
  // The guides with their pictures are open to anyone, so somebody who isn't connected yet still gets there.
  if (!link) throw new CliError(`This computer is not connected to RankTape yet. Run: ${connectLine()}\nEvery guide, with pictures: ${knownApp()}/how`);
  const asked = a._.join(' ').trim();
  const r = await call<How | Every>(link, 'GET', `/how?q=${encodeURIComponent(asked)}`);
  if (has(a, 'json')) return void say(JSON.stringify(r, null, 2));
  if (!('steps' in r)) {
    if (r.nothing_fits) note(`Nothing fits "${r.nothing_fits}". These are all of them:`);
    for (const [area, list] of Object.entries(r.guides)) {
      say(`\n${bold(area)}`);
      const wide = Math.max(...list.map((x) => x.indexOf(':')));
      for (const x of list) say(`  ${x.slice(0, x.indexOf(':')).padEnd(wide)}  ${dim(x.slice(x.indexOf(':') + 1).trim())}`);
    }
    say(`\nranktape how "connect razorpay"   ${dim('one of them, step by step')}`);
    return void say(`${r.pictures}   ${dim('all of them, with pictures')}`);
  }
  say(`${bold(r.how_to)}\n${dim(r.you_get)}\n`);
  if (r.note) say(`${r.note}\n`);
  if (r.who_may) say(`${r.who_may}\n`);
  say(`  ${dim(r.where)}`);
  for (const s of r.steps) say(`  ${bold(s.step)}  ${s.do}`);
  say(`\n  ${r.it_worked_when}\n`);
  say(`On your own screen   ${r.show_on_my_screen}`);
  say(`With pictures        ${r.pictures}`);
  if (r.also?.length) say(dim(`\nAlso: ${r.also.map((x) => x.guide).join(', ')}`));
  if (has(a, 'open') && canOpenBrowser()) openBrowser(r.show_on_my_screen);
}
