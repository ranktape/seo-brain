// The same question, the pages the AI quoted against the pages it had in front of it and left out: what do the quoted ones
// have more of?
//
//   bun count.ts <folder>      reads questions.json, pages/ and read.log, writes counts.json next to this file
//
import { existsSync, readFileSync } from 'node:fs';
import { closeness } from '../../packages/engine/src/blind';
import { passagesOf } from '../../packages/engine/src/passages';
import { STOP, words } from '../../packages/engine/src/text';
import { fileOf, middle, pageOf, pairs, percent, type Question } from './kit';

const folder = process.argv[2];
if (!folder) throw new Error('Say the folder that holds questions.json');
const questions = (await Bun.file(`${folder}/questions.json`).json()) as Question[];
const log = existsSync(`${folder}/read.log`) ? readFileSync(`${folder}/read.log`, 'utf8').split('\n').filter(Boolean) : [];
const answered = new Map(log.map((l) => l.split('\t').slice(0, 2) as [string, string]));

const stem = (w: string) => (w.length > 4 ? w.replace(/(?:ing|ed|es|s|ly)$/, '') : w);
const has = (t: string, keys: string[]): number => {
  const said = new Set(words(t).map(stem));
  return keys.length ? keys.filter((k) => said.has(k)).length / keys.length : 0;
};
const times = (t: string, re: RegExp): number => (t.match(re) ?? []).length;

const SOCIAL = /(?:^|\.)(?:facebook|twitter|x|instagram|linkedin|pinterest|youtube|youtu|tiktok|threads|whatsapp|wa|t|reddit|telegram|flipboard|addtoany|sharethis)\.(?:com|net|be|me|co)$/;
const main = (host: string): string => host.split('.').slice(/\.(?:co|com|org|net|gov|ac|edu)\.[a-z]{2}$/.test(host) ? -3 : -2).join('.');
/** The pages of other websites a page sends people to from its own words: each once, the menu, the footer and social buttons left out. */
function linksOut(from: string, markdown: string): number {
  const own = main(new URL(from).hostname);
  const out = new Set<string>();
  for (const [, link] of markdown.matchAll(/\]\((https?:[^)\s]+)\)/g)) {
    if (!URL.canParse(link!)) continue;
    const { hostname, pathname } = new URL(link!);
    if (main(hostname) !== own && !SOCIAL.test(hostname)) out.add(hostname.replace(/^www\./, '') + pathname);
  }
  return out.size;
}

type Measure = (p: { url: string; html: string; markdown: string; title: string; place: number; year: string; keys: string[]; near: number[]; passages: ReturnType<typeof passagesOf>; text: string; total: number }) => number;
const MEASURES: Record<string, Measure> = {
  'A better place in the AI’s own list': (p) => -p.place,
  'The question’s words together in one passage': (p) => Math.max(...p.passages.map((x) => has(`${x.head} ${x.text}`, p.keys))),
  'The question’s words in a heading': (p) => Math.max(0, ...[...new Set(p.passages.map((x) => x.head))].map((h) => has(h, p.keys))),
  'The question’s words in the title': (p) => has(p.title, p.keys),
  'A price or a percentage': (p) => +/[$€£₹]\s?\d|\d\s?%/.test(p.text),
  'A table': (p) => +p.passages.some((x) => x.kind === 'table'),
  'A list': (p) => +p.passages.some((x) => x.kind === 'list' || x.kind === 'steps'),
  'More numbers': (p) => times(p.text, /\b\d[\d,.]*\b/g) / p.total,
  'The current year near the top': (p) => +new RegExp(`\\b${p.year}\\b`).test(`${p.title} ${p.text.slice(0, 3000)}`),
  'A date in the page’s code': (p) => +/<time|datePublished|dateModified/i.test(p.html),
  'A question-and-answer block (FAQ)': (p) => +/faqpage|frequently asked/i.test(p.html),
  'A title like “10 best …”': (p) => +/\b(?:best|top \d+|\d+ (?:best|top|ways|tips|tools|things))\b/i.test(p.title),
  'More words': (p) => p.total,
  'More headings': (p) => new Set(p.passages.map((x) => x.head)).size,
  'More links': (p) => times(p.html, /<a [^>]*href=["']https?:/gi),
  'More links to other websites': (p) => linksOut(p.url, p.markdown),
  'The best passage in the first fifth of the page': (p) => +(Math.max(...p.near.slice(0, Math.ceil(p.near.length / 5))) >= Math.max(...p.near)),
  'It is a home page': (p) => +(new URL(p.url).pathname.length < 2),
};

const met = new Map<string, { quoted: number; all: number }>();
const meet = (what: string, quoted: number) => {
  const m = met.get(what) ?? { quoted: 0, all: 0 };
  met.set(what, { quoted: m.quoted + +(quoted > 0), all: m.all + 1 });
};
const scores = new Map(Object.keys(MEASURES).map((k) => [k, [] as number[]]));
let [both, quotedPages, leftPages] = [0, 0, 0];

for (const { q, at, pages } of questions) {
  const keys = [...new Set(words(q).filter((w) => !STOP.has(w)).map(stem))];
  const read: Array<{ quoted: boolean; of: number[] }> = [];
  for (const p of pages) {
    const status = answered.get(fileOf(p.url));
    if (status === undefined) continue;
    const page = await pageOf(folder, p.url);
    if (!page) {
      meet(/^(?:401|403|429|503|refused before)$/.test(status) ? 'turned our reader away' : status === 'robots' ? 'robots.txt says no' : /^4/.test(status) ? 'gone since' : 'did not answer', p.quoted);
      continue;
    }
    const passages = passagesOf(page.markdown);
    const total = passages.reduce((n, x) => n + x.words, 0);
    if (total < 60) {
      meet('empty before its scripts run', p.quoted);
      continue;
    }
    meet('has its words in the HTML', p.quoted);
    if (passages.length > 600) continue;
    const seen = { url: p.url, html: page.html, markdown: page.markdown, title: /<title[^>]*>([^<]*)/i.exec(page.html)?.[1] ?? '', place: p.place, year: at.slice(0, 4), keys, near: closeness(q, passages), passages, text: passages.map((x) => x.text).join(' '), total };
    read.push({ quoted: p.quoted > 0, of: Object.values(MEASURES).map((m) => m(seen)) });
  }
  const quoted = read.map((r) => r.quoted);
  if (!quoted.includes(true) || !quoted.includes(false)) continue;
  both++;
  quotedPages += quoted.filter(Boolean).length;
  leftPages += quoted.filter((x) => !x).length;
  Object.keys(MEASURES).forEach((k, i) => scores.get(k)!.push(pairs(read.map((r) => r.of[i]!), quoted)!));
}

const measured = [...scores].map(([what, v]) => ({ what, ...middle(v) })).map((m) => ({ what: m.what, percent: percent(m.mean), off: percent(m.off) })).sort((a, b) => Math.abs(b.percent - 50) - Math.abs(a.percent - 50));
const file = `${import.meta.dir}/counts.json`;
const before = existsSync(file) ? (JSON.parse(readFileSync(file, 'utf8')) as object) : {};
const counts = {
  ...before,
  asked: [questions.map((x) => x.at).sort()[0], questions.map((x) => x.at).sort().at(-1)],
  questions: both,
  pages: { quoted: quotedPages, left_out: leftPages },
  met: Object.fromEntries([...met].sort((a, b) => b[1].all - a[1].all).map(([k, m]) => [k, { pages: m.all, quoted_percent: percent(m.quoted / m.all) }])),
  quoted_page_has_more: measured,
};
await Bun.write(file, `${JSON.stringify(counts, null, 2)}\n`);
console.log(`${both} questions, ${quotedPages} quoted pages, ${leftPages} left out`);
for (const m of measured) console.log(`${m.percent.toFixed(1).padStart(5)}% ±${m.off.toFixed(1)}  ${m.what}`);
console.log([...met].map(([k, m]) => `${k}: ${Math.round((100 * m.quoted) / m.all)}% of ${m.all} quoted`).join('\n'));
