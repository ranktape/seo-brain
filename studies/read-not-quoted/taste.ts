// Does the blind test pick what the real AI quoted? The same questions and the pages it had in front of it, but only
// their lines, names off, shuffled, and another AI doing the picking.
//
//   bun taste.ts <folder> [questions] [round]      needs Claude Code; adds to tasted.jsonl, about 4,000 small-model tokens a line
//   bun taste.ts <folder> --count                  writes the result into counts.json
//
import { appendFileSync, existsSync, readFileSync } from 'node:fs';
import { claude } from '../../packages/cli/src/taster';
import { countUp, pour, readRound, roundsOf, TASTER, type Said } from '../../packages/engine/src/blind';
import { passagesOf } from '../../packages/engine/src/passages';
import { middle, pageOf, pairs, percent, type Question } from './kit';

const [folder, many = '80', round = '1'] = process.argv.slice(2);
if (!folder) throw new Error('Say the folder that holds questions.json');
const file = `${folder}/tasted.jsonl`;
interface Tasted { n: number; round: number; quoted: number[]; place: number[]; said: Said[] | null }
const tasted = existsSync(file) ? readFileSync(file, 'utf8').split('\n').filter(Boolean).map((l) => JSON.parse(l) as Tasted) : [];

if (many !== '--count') {
  const had = new Set(tasted.map((t) => `${t.n}.${t.round}`));
  const todo: Array<() => Promise<void>> = [];
  const ai = claude();
  let taken = 0;
  for (const [n, { q, pages }] of ((await Bun.file(`${folder}/questions.json`).json()) as Question[]).entries()) {
    if (taken >= Number(many)) break;
    if (q.length > 160 || !/^[\x20-\x7e]+$/.test(q)) continue;
    const read = [];
    for (const p of pages) {
      const page = await pageOf(folder, p.url);
      if (!page || !inEnglish(page.markdown)) continue;
      const passages = passagesOf(page.markdown);
      if (passages.reduce((k, x) => k + x.words, 0) >= 80 && passages.length <= 600) read.push({ ...p, markdown: page.markdown });
    }
    const quoted = read.filter((p) => p.quoted).length;
    if (read.length < 5 || quoted < 2 || read.length - quoted < 2) continue;
    taken++;
    if (had.has(`${n}.${round}`)) continue;
    const ten = read.slice(0, 10);
    const dealt = roundsOf(q, pour(q, ten), 1, n + 1000 * (Number(round) - 1) + 1)[0]!;
    todo.push(async () => {
      const said = readRound(await ai.ask(TASTER, dealt.prompt), dealt.order);
      appendFileSync(file, `${JSON.stringify({ n, round: Number(round), quoted: ten.map((p) => p.quoted), place: ten.map((p) => p.place), said } satisfies Tasted)}\n`);
    });
  }
  await Promise.all(Array.from({ length: 6 }, async () => { for (let next = todo.shift(); next; next = todo.shift()) await next(); }));
  process.exit(0);
}
function inEnglish(t: string): boolean {
  const w = t.slice(0, 6000).toLowerCase().split(/\W+/);
  return w.filter((x) => /^(?:the|and|of|to|in|is|for|a)$/.test(x)).length / w.length > 0.08;
}

const byQuestion = new Map<number, Tasted[]>();
for (const t of tasted) byQuestion.set(t.n, [...(byQuestion.get(t.n) ?? []), t]);
const all: number[] = [];
const most: number[] = [];
const place: number[] = [];
let [won, chance] = [0, 0];
for (const rounds of byQuestion.values()) {
  const { quoted, place: places } = rounds[0]!;
  const nobody = quoted.map((_, i) => ({ url: `${i}`, markdown: '' }));
  const part = quoted.map(() => 0);
  for (const p of countUp('', nobody, pour('', nobody), rounds.map((r) => r.said)).pages) part[p.page] = p.share;
  const yes = quoted.map((k) => k > 0);
  const no = yes.map((x) => !x);
  all.push(pairs(part, yes, no)!);
  most.push(pairs(part, quoted.map((k) => k === Math.max(...quoted)), no)!);
  place.push(pairs(places.map((x) => -x), yes, no)!);
  // Two pages that share the first place share the point too.
  const first = part.flatMap((v, i) => (v === Math.max(...part) ? [i] : []));
  won += first.filter((i) => yes[i]).length / first.length;
  chance += yes.filter(Boolean).length / yes.length;
}
const say = (v: number[]) => ({ percent: percent(middle(v).mean), off: percent(middle(v).off) });
const blind = {
  questions: byQuestion.size, rounds: tasted.length, unread: tasted.filter((t) => !t.said).length,
  quoted_over_left_out: say(all), most_quoted_over_left_out: say(most), place_alone: say(place),
  winner_was_quoted: Math.round(won), by_chance: Math.round(chance),
};
const out = `${import.meta.dir}/counts.json`;
await Bun.write(out, `${JSON.stringify({ ...JSON.parse(readFileSync(out, 'utf8')), blind }, null, 2)}\n`);
console.log(blind);
