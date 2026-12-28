#!/usr/bin/env bun
/**
 * Marks the saved answers again and counts them, so a marker that was wrong once is put right for both sides at the same time.
 *
 *   bun studies/with-and-without/count.ts /tmp/study [/tmp/another] [--first | --second]      # each with its results beside it: /tmp/study.json
 */
import { readFileSync } from 'node:fs';
import { join } from 'node:path';
import { read } from './files';
import { chosen } from './sets';

type Run = { task: string; how: 'without' | 'with'; n: number; ok: boolean; secs: number; cost?: number; said?: string };
const { tasks: TASKS } = chosen(process.argv);
const runs = process.argv.slice(2).filter((a) => !a.startsWith('--')).flatMap((work) =>
  (JSON.parse(readFileSync(`${work}.json`, 'utf8')) as Run[]).map((r) => {
    const files = read(join(work, `${r.task}-${r.how}-${r.n}`));
    const not = TASKS[r.task]!.must.filter(([, holds]) => !holds(files, r.said ?? '')).map(([what]) => what);
    if (r.ok !== !not.length) console.error(`marked again: ${work}/${r.task}-${r.how}-${r.n} is ${not.length ? `WRONG, not: ${not.join('; ')}` : 'right'}`);
    return { ...r, ok: !not.length };
  }),
);
const of = (how: string, task?: string) => runs.filter((r) => r.how === how && (!task || r.task === task));
const right = (rs: Run[]) => `${rs.filter((r) => r.ok).length} of ${rs.length}`;
const mean = (rs: Run[], what: (r: Run) => number) => rs.reduce((n, r) => n + what(r), 0) / rs.length;

console.log('| What the owner asked | The AI alone | With the brain |\n| --- | --- | --- |');
for (const [task, t] of Object.entries(TASKS)) console.log(`| ${t.says} | ${right(of('without', task))} | ${right(of('with', task))} |`);
console.log(`| **All of them** | **${right(of('without'))}** | **${right(of('with'))}** |`);
for (const how of ['without', 'with']) console.log(`${how}: ${mean(of(how), (r) => r.secs).toFixed(1)}s and $${mean(of(how), (r) => r.cost ?? 0).toFixed(4)} each`);
