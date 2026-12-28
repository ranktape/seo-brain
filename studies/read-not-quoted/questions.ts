// The questions: ones where the AI had pages in front of it that it quoted and pages that it left out.
//
//   bun questions.ts <folder>            reads answers.jsonl, writes questions.json: the 600 of this study (drawn.txt)
//   bun questions.ts <folder> 600        draws others
//
import { fileOf, hostOf, NO_ENTRY, type Question } from './kit';

const [folder, many] = process.argv.slice(2);
if (!folder) throw new Error('Say the folder that holds answers.jsonl');
interface Row { q: string; answer: string; model: string; at: string; trace: string[][][] | null }

const rows = (await Bun.file(`${folder}/answers.jsonl`).text()).split('\n').filter(Boolean).map((l) => JSON.parse(l) as Row);
const mark = (r: Row) => fileOf(`${r.q}|${r.model}|${r.at}|${r.answer}`);
const ours = many ? null : new Map((await Bun.file(`${import.meta.dir}/drawn.txt`).text()).trim().split('\n').map((m, i) => [m, i] as const));
const drawn = (ours ? rows.filter((r) => ours.has(mark(r))) : rows).map((r) => [ours?.get(mark(r)) ?? Math.random(), r] as const).sort((a, b) => a[0] - b[0]);

const seen = new Set<string>();
const out: Question[] = [];
for (const [, r] of drawn) {
  const q = r.q.trim();
  const words = q.split(/\s+/).length;
  if (words < 3 || words > 30 || /\n|https?:|```/.test(q) || seen.has(q.toLowerCase())) continue;
  // Asked to write something, not to find something out.
  if (/^(?:hi|hello|write|create|translate|generate|make me)\b/i.test(q)) continue;
  const quoted = new Map<string, number>();
  for (const m of r.answer.matchAll(/\[(\d+)\]/g)) quoted.set(m[1]!, (quoted.get(m[1]!) ?? 0) + 1);
  const pages = (r.trace?.[0] ?? []).flatMap(([n, url], i) => (url && URL.canParse(url) ? [{ url: new URL(url).href.replace(/#.*$/, ''), place: i + 1, quoted: quoted.get(n!.replace(/\D/g, '')) ?? 0 }] : []));
  const readable = pages.filter((p) => !NO_ENTRY.test(hostOf(p.url)) && !/\.(?:pdf|docx?|xlsx?)$/i.test(p.url));
  const used = readable.filter((p) => p.quoted).length;
  if (readable.length < 6 || used < 2 || readable.length - used < 2) continue;
  seen.add(q.toLowerCase());
  out.push({ q, model: r.model, at: r.at.slice(0, 10), pages: readable });
  if (out.length >= Number(many ?? 600)) break;
}
await Bun.write(`${folder}/questions.json`, JSON.stringify(out));
console.log(`${out.length} questions, ${new Set(out.flatMap((x) => x.pages.map((p) => p.url))).size} pages`);
