import { nameInAddress, type BlindResult } from './blind';
import { summed, type MapRow } from './blindmap';
import { saidCount, type Gap } from './gapmap';
import type { Opening } from './unanswered';

/**
 * The picture of a blind test: a row for each page, a dot for each round. A full dot is a round in which the answer used
 * that page. Drawn by hand as SVG, so it needs no browser and stays sharp in a README, a post or a slide.
 */
const esc = (s: string): string => s.replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;').replace(/"/g, '&quot;');
const cut = (s: string, most: number): string => ([...s].length > most ? `${[...s].slice(0, most - 1).join('').trimEnd()}…` : s);

/** A page's address the short way: its site, and its path when two rows come from one site. */
export function shortAddress(url: string, all: string[] = []): string {
  let u: URL;
  try {
    u = new URL(url);
  } catch {
    return url;
  }
  const host = u.host.replace(/^www\./, '');
  const site = (x: string) => nameInAddress(x) || x.replace(/^\w+:\/\/(?:www\.)?([^/]*).*$/, '$1');
  const twice = all.filter((x) => site(x) === site(url)).length > 1;
  return twice && u.pathname.length > 1 ? `${host}${u.pathname.replace(/\/$/, '')}` : host;
}

const ROW = 38;
const LEFT = 40;
const DOTS = 390;

const STYLE = `<style>text{font-family:Geist,Inter,ui-sans-serif,system-ui,-apple-system,"Segoe UI",sans-serif}.bg{fill:#fff}.q{font-size:25px;font-weight:600;fill:#0f1419;letter-spacing:-.4px}.sub,.foot{font-size:15px;fill:#5d6670}.name{font-size:17px;fill:#3a424b}.mine{font-size:17px;font-weight:600;fill:#0f1419}.tag{font-size:15px;font-weight:500;fill:#0a7f4f}.on{fill:#3a424b}.you{fill:#12a56a}.off{fill:#e4e8ec}@media (prefers-color-scheme:dark){.bg{fill:#0d1115}.q,.mine{fill:#f2f5f7}.sub,.foot{fill:#98a2ad}.name{fill:#c3cad1}.on{fill:#c3cad1}.off{fill:#262d35}.tag{fill:#3ecf8e}.you{fill:#3ecf8e}}</style>`;

export function blindCard(before: BlindResult, after?: BlindResult | null): string {
  const shown = after ?? before;
  const all = shown.pages.map((p) => p.url);
  const rounds = Math.max(before.rounds, shown.rounds);
  const step = Math.min(27, 270 / Math.max(1, rounds));
  const width = 800;
  const list = shown.pages.slice(0, 8);
  if (shown.you && !list.some((p) => p.yours)) list.push(shown.you);
  // "Before" stands right under "you": those are the two rows to compare.
  const rows = list.flatMap((p) => [{ p, was: false }, ...(after && before.you && p.yours ? [{ p: before.you, was: true }] : [])]);
  const top = 118;
  const height = top + rows.length * ROW + 56;
  const dot = (x: number, y: number, on: boolean, yours: boolean) => `<circle cx="${x.toFixed(1)}" cy="${y}" r="${Math.min(8, step * 0.31).toFixed(1)}" class="${on ? (yours ? 'you' : 'on') : 'off'}"/>`;
  const line = rows.map(({ p, was }, i) => {
    const y = top + i * ROW;
    const name = was ? 'yours, before' : cut(shortAddress(p.url, all), 32);
    return [
      `<g${was ? ' opacity=".55"' : ''}>`,
      `<text x="${LEFT}" y="${y + 6}" class="${p.yours ? 'mine' : 'name'}">${esc(name)}${p.yours && !was ? '<tspan class="tag" dx="8">you</tspan>' : ''}</text>`,
      ...p.by.map((on, k) => dot(DOTS + k * step, y, on, p.yours)),
      `<text x="${width - LEFT}" y="${y + 6}" text-anchor="end" class="${p.yours ? 'mine' : 'name'}">${p.picked} of ${p.by.length}</text>`,
      '</g>',
    ].join('');
  });
  const said = before.you && after?.you ? `${before.you.picked} of ${before.rounds} before, ${after.you.picked} of ${after.rounds} after` : `${rounds} rounds, names hidden, a new order each time`;
  return `<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 ${width} ${height}" width="${width}" height="${height}" role="img" aria-label="${esc(`Blind test: ${shown.question}. ${said}.`)}">
${STYLE}
<rect class="bg" width="${width}" height="${height}" rx="0"/>
<text x="${LEFT}" y="50" class="q">${esc(cut(shown.question, 56))}</text>
<text x="${LEFT}" y="78" class="sub">${esc(said)}</text>
${line.join('\n')}
<text x="${LEFT}" y="${height - 22}" class="foot">A dot is one round: did the AI use that page in its answer?</text>
</svg>
`;
}

/** The map of a site: a row for each question its customers ask, a dot for each round, and the page that stood for it. */
export function mapCard(site: string, rows: MapRow[]): string {
  const width = 920;
  const dots = 500;
  const top = 122;
  const height = top + rows.length * ROW + 50;
  const line = rows.map((r, i) => {
    const y = top + i * ROW;
    const path = r.page && URL.canParse(r.page) ? new URL(r.page).pathname : '';
    return [
      `<text x="${LEFT}" y="${y + 6}" class="${r.page ? 'mine' : 'name'}">${esc(cut(r.question, 48))}</text>`,
      ...r.by.map((on, k) => `<circle cx="${dots + k * 24}" cy="${y}" r="7.5" class="${on ? 'you' : 'off'}"/>`),
      `<text x="${dots + Math.max(3, r.by.length) * 24 + 12}" y="${y + 6}" class="name">${r.page ? esc(cut(path, 28)) : 'no page answers it'}</text>`,
    ].join('');
  });
  const said = summed(rows);
  return `<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 ${width} ${height}" width="${width}" height="${height}" role="img" aria-label="${esc(`${site}: ${said}`)}">
${STYLE}
<rect class="bg" width="${width}" height="${height}" rx="0"/>
<text x="${LEFT}" y="50" class="q">${esc(site)}</text>
<text x="${LEFT}" y="78" class="sub">${esc(said)}</text>
${line.join('\n')}
<text x="${LEFT}" y="${height - 20}" class="foot">Names hidden, the order shuffled. A green dot is an answer an AI wrote with this site’s words.</text>
</svg>
`;
}

/**
 * The hole in a page one: a row for each thing the asker needs, a dot for each page that stands there. A full dot is a
 * page that says it. A row with none is what nobody says.
 */
export function holeCard(o: Pick<Opening, 'question' | 'needs' | 'pages'>): string {
  const width = 920;
  const step = Math.min(26, 230 / Math.max(1, o.pages.length));
  const dots = width - LEFT - 96 - o.pages.length * step;
  const room = Math.floor((dots - LEFT - 24) / 8.7);
  let y = 112;
  const line = o.needs.map((n) => {
    const open = !n.by.length;
    const said = twoLines(n.ask, room);
    const tall = said.length > 1 ? 60 : 38;
    const mid = y + tall / 2;
    const row = [
      ...(open ? [`<rect x="${LEFT - 14}" y="${y}" width="${width - 2 * LEFT + 28}" height="${tall}" rx="9" class="hole"/>`] : []),
      ...said.map((t, k) => `<text x="${LEFT}" y="${mid + 6 + (said.length > 1 ? (k ? 11 : -11) : 0)}" class="${open ? 'mine' : 'name'}">${esc(t)}</text>`),
      ...o.pages.map((p, k) => `<circle cx="${(dots + (k + 0.5) * step).toFixed(1)}" cy="${mid}" r="${Math.min(7.5, step * 0.3).toFixed(1)}" class="${n.by.some((b) => b.url === p.url) ? 'on' : 'off'}"/>`),
      `<text x="${width - LEFT}" y="${mid + 6}" text-anchor="end" class="${open ? 'mine' : 'name'}">${open ? 'nobody' : `${n.by.length} of ${o.pages.length}`}</text>`,
    ].join('');
    y += tall + 6;
    return row;
  });
  const height = y + 24;
  const none = o.needs.filter((n) => !n.by.length).length;
  const said = none ? `${o.pages.length} pages stand there. The asker needs ${o.needs.length} things, and ${none} of them nobody says.` : `${o.pages.length} pages stand there, and together they answer it.`;
  return `<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 ${width} ${height}" width="${width}" height="${height}" role="img" aria-label="${esc(`${o.question}: ${said}`)}">
${STYLE}<style>.hole{fill:#eef7f1}@media (prefers-color-scheme:dark){.hole{fill:#12251c}}</style>
<rect class="bg" width="${width}" height="${height}" rx="0"/>
<text x="${LEFT}" y="50" class="q">${esc(cut(o.question, 62))}</text>
<text x="${LEFT}" y="78" class="sub">${esc(said)}</text>
${line.join('\n')}
</svg>
`;
}
/** Cut between words, over two lines at most. */
function twoLines(text: string, room: number): string[] {
  if ([...text].length <= room) return [text];
  const at = text.lastIndexOf(' ', room);
  return at < room / 3 ? [cut(text, room)] : [text.slice(0, at), cut(text.slice(at + 1), room)];
}

/**
 * What people type, and who has made it: one dot for each website with that page, up to forty. An empty line with a ring is a
 * search nobody much has answered.
 */
export function gapCard(title: string, open: Gap[], crowded: Gap[], read: number): string {
  const width = 920;
  const rows = [...open.slice(0, 8), ...crowded.slice(0, 3)];
  const top = 128;
  const height = top + rows.length * 44 + 40;
  const from = 430;
  const step = 9.4;
  const most = 40;
  const line = rows.map((g, i) => {
    const y = top + i * 44;
    const n = g.sites ?? 0;
    const free = i < Math.min(8, open.length);
    return [
      `<rect x="${LEFT - 14}" y="${y - 20}" width="${width - 2 * LEFT + 28}" height="40" rx="9" class="${i % 2 ? 'bg' : 'band'}"/>`,
      `<text x="${LEFT}" y="${y + 6}" class="${free ? 'mine' : 'name'}">${esc(cut(g.search, 42))}</text>`,
      ...Array.from({ length: Math.min(n, most) }, (_, k) => `<circle cx="${(from + k * step).toFixed(1)}" cy="${y}" r="3.2" class="on"/>`),
      free ? `<circle cx="${(from + n * step + 3).toFixed(1)}" cy="${y}" r="6.5" class="ring"/>` : '',
      `<text x="${width - LEFT}" y="${y + 6}" text-anchor="end" class="${free ? 'mine' : 'name'}">${saidCount(g.sites)}</text>`,
    ].join('');
  });
  const size = read >= 1e9 ? `${(read / 1e9).toFixed(1).replace(/\.0$/, '')} billion` : `${Math.round(read / 1e6)} million`;
  return `<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 ${width} ${height}" width="${width}" height="${height}" role="img" aria-label="${esc(`${title}: what people type, and how many websites have made that page. ${rows.map((g) => `${g.search}: ${saidCount(g.sites)}`).join(', ')}.`)}">
${STYLE}<style>.band{fill:#f6f8f9}.ring{fill:none;stroke:#12a56a;stroke-width:3}@media (prefers-color-scheme:dark){.band{fill:#141a20}.ring{stroke:#3ecf8e}}</style>
<rect class="bg" width="${width}" height="${height}" rx="0"/>
<text x="${LEFT}" y="54" class="q">${esc(cut(title, 34))}</text>
<text x="${LEFT}" y="82" class="sub">What people type</text>
<text x="${from}" y="82" class="sub">Websites with that page</text>
${line.join('\n')}
<text x="${LEFT}" y="${height - 16}" class="foot">From ${size} web addresses. The ring is room for yours.</text>
</svg>
`;
}
