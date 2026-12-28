// Counts what stands on Google's first page, and what the tools there have in common, with the engine's own rules, and
// writes the numbers the engine carries (packages/engine/src/pageone-counts.ts).
//
//   bun studies/page-one/count.ts <folder>
//
// The folder holds what was read and stays out of the repo, because the results belong to who sold them and the pages
// to who wrote them:
//   pages.json         { "<search>": { "sign": "calculator", "items": [{ "url", "title" }] } }, the first ten of each
//   tools.json         [{ "k": 0, "q": "<search>", "url", "final", "status" }], one row for each page that reads as a tool
//   html/<k>.html.gz   that page as it arrived, before any script ran
import { addCounts, countPageOne, kindsOf, SIGN_IDS, signOf, type PageOneCount, type Sign } from '../../packages/engine/src/pageone';
import { checkTool, type ToolReport, type ToolTestId } from '../../packages/engine/src/toolpage';
import { wishOf } from '../../packages/engine/src/tools';

const [folder, day] = process.argv.slice(2);
if (!folder || !/^\d{4}-\d\d-\d\d$/.test(day ?? '')) throw new Error('Say the folder with what was read, and the day: count.ts <folder> 2026-12-26');

// ---- the first pages -------------------------------------------------------------------------------------------------

type Page = { sign: Sign; items: Array<{ url: string; title: string }> };
const pages = (await Bun.file(`${folder}/pages.json`).json()) as Record<string, Page>;
const by = {} as Record<Sign, PageOneCount>;
for (const s of SIGN_IDS) by[s] = { searches: 0, tools3: 0, templates3: 0, kinds: {} };
let results = 0;
for (const [q, p] of Object.entries(pages)) {
  if (signOf(q) !== p.sign) throw new Error(`"${q}" was picked as ${p.sign} and reads as ${signOf(q)} now: pick the searches again, or say why the rule changed`);
  const kinds = kindsOf(p.items);
  results += kinds.length;
  by[p.sign] = addCounts(by[p.sign], countPageOne(kinds));
}

// ---- the tools among them --------------------------------------------------------------------------------------------

const list = (await Bun.file(`${folder}/tools.json`).json()) as Array<{ k: number; q: string; final: string; status: number }>;
const read: Array<{ q: string; report: ToolReport }> = [];
for (const r of list) {
  const file = Bun.file(`${folder}/html/${String(r.k).padStart(3, '0')}.html.gz`);
  if (r.status !== 200 || !(await file.exists())) continue;
  const html = new TextDecoder().decode(Bun.gunzipSync(new Uint8Array(await file.arrayBuffer())));
  read.push({ q: r.q, report: checkTool({ html, url: r.final, search: r.q }) });
}
const part = (id: ToolTestId) => {
  const seen = read.map((r) => r.report.tests.find((t) => t.id === id)!).filter((t) => t.verdict !== 'unmeasured');
  return `{ pass: ${seen.filter((t) => t.verdict === 'pass').length}, of: ${seen.length} }`;
};
const before = read.map((r) => r.report.facts.before).filter((n): n is number => n !== null).sort((a, b) => a - b);
const at = (share: number) => before[Math.ceil(before.length * share) - 1]!;
// Only where the search itself says what the tool is about.
const titled = read.filter((r) => wishOf(r.q) !== null).map((r) => r.report.facts.title);

const count = (c: PageOneCount) =>
  `{ searches: ${c.searches}, tools3: ${c.tools3}, templates3: ${c.templates3}, kinds: { ${Object.entries(c.kinds).sort((a, b) => b[1]! - a[1]!).map(([k, n]) => `${k}: ${n}`).join(', ')} } }`;
const written = `import type { PageOneCount, Sign } from './pageone';

/**
 * What stood on Google's first page on ${day}: ${Object.keys(pages).length} searches people type, ${Object.keys(pages).length / SIGN_IDS.length} for each sign, read from Google's Web tab in US
 * English and sorted by pageone.ts. Written by studies/page-one/count.ts, never by hand.
 */
export const STUDY: { read: string; searches: number; results: number; by: Record<Sign, PageOneCount> } = {
  read: '${day}',
  searches: ${Object.keys(pages).length},
  results: ${results},
  by: {
${SIGN_IDS.map((s) => `    ${/^[a-z]+$/.test(s) ? s : `'${s}'`}: ${count(by[s])},`).join('\n')}
  },
};

/**
 * What the tools among them have in common, read from the HTML of each page as it arrives and tested by toolpage.ts.
 * \`before\`: words in front of the tool on half of them, and on three in four.
 */
export const TOOL_PAGES = {
  read: ${read.length},
  inHtml: ${before.length},
  before: { half: ${at(0.5)}, most: ${at(0.75)} },
  open: ${part('open')},
  named: { what: ${titled.filter((t) => t.does).length}, both: ${titled.filter((t) => t.does && t.about).length}, of: ${titled.length} },
  next: ${part('next')},
  labels: ${part('labels')},
  filled: ${part('filled')},
  example: ${part('example')},
  method: ${part('method')},
};
`;
await Bun.write(`${import.meta.dir}/../../packages/engine/src/pageone-counts.ts`, written);
console.log(written.slice(written.indexOf('export const TOOL_PAGES')));
