import { createWriteStream, existsSync, readFileSync } from 'node:fs';
import { dirname, join } from 'node:path';
import { fileURLToPath } from 'node:url';
import type PDFKitDocument from 'pdfkit';
import { SECTIONS, scoreOf, tell, type Check, type Comparison, type Report, type SectionId, type Status } from '@ranktape/engine';
import { BRAND, WORDMARK } from './brand';
import LOGOS from './logos.json';

type PdfMaker = typeof PDFKitDocument;
let Maker: PdfMaker | null = null;
let findMaker: () => Promise<PdfMaker> = async () => (await import('pdfkit')).default;
/** The PDF maker is big and most commands never need it, so it's found only when a PDF is really made. */
export const usePdfMaker = (find: () => Promise<PdfMaker>): void => {
  findMaker = find;
};

/**
 * The report as a 16:9 deck: one idea per page, big letters, black and white.
 * Colour only ever means something: red = broken, amber = worth fixing.
 */
const W = 960;
const H = 540;
const M = 44;

const INK = '#0a0a0a';
const PAPER = '#ffffff';
const SOFT = '#f5f5f5';
const LINE = '#e4e4e4';
const MUTED = '#737373';
const DIM = '#a3a3a3';
const RED = '#e5484d';
const AMBER = '#f5a524';
/** The one coloured surface: a cool, pale sage with ink on it. Easy on the eyes, and it prints without a page of black. */
const SAGE = '#dbe4e1';
const ON_SAGE_MUTED = '#515b57';
const ON_SAGE_LINE = '#bccac5';
/** Red that can be read as text on sage. */
const RED_INK = '#b3261e';

type Weight = 'regular' | 'medium' | 'semibold' | 'bold' | 'black' | 'mono';

const FONT_FILES: Record<Weight, string> = {
  regular: 'Geist-Regular.ttf',
  medium: 'Geist-Medium.ttf',
  semibold: 'Geist-SemiBold.ttf',
  bold: 'Geist-Bold.ttf',
  black: 'Geist-Black.ttf',
  mono: 'GeistMono-Regular.ttf',
};

function fontsDir(): string {
  const here = dirname(fileURLToPath(import.meta.url));
  for (const c of [join(here, '../fonts'), join(here, 'fonts'), join(here, '../../fonts')]) {
    if (existsSync(join(c, FONT_FILES.regular))) return c;
  }
  throw new Error('The report fonts are missing from this install.');
}

interface TextOpts {
  size?: number;
  weight?: Weight;
  color?: string;
  width?: number;
  height?: number;
  align?: 'left' | 'center' | 'right';
  lineGap?: number;
  tracking?: number;
  link?: string;
}

class Deck {
  doc: PDFKit.PDFDocument;
  page = 0;
  tinted = false;
  footer: string;

  constructor(title: string, footer: string, private author = 'RankTape') {
    this.footer = footer;
    this.doc = new Maker!({ size: [W, H], margin: 0, autoFirstPage: false, font: null as unknown as string, info: { Title: title, Author: this.author, Creator: 'ranktape' } });
    const dir = fontsDir();
    for (const [name, file] of Object.entries(FONT_FILES)) this.doc.registerFont(name, join(dir, file));
    this.doc.font('regular');
  }

  /** Replace characters the font can't draw, so nothing prints as an empty box. */
  private safe(s: string): string {
    const font = (this.doc as unknown as { _font: { font?: { hasGlyphForCodePoint?: (c: number) => boolean } } })._font?.font;
    if (!font?.hasGlyphForCodePoint) return s;
    let out = '';
    for (const ch of s) out += ch === '\n' || font.hasGlyphForCodePoint(ch.codePointAt(0)!) ? ch : '·';
    return out;
  }

  start(opts: { tinted?: boolean; footer?: boolean } = {}): void {
    this.doc.addPage({ size: [W, H], margin: 0 });
    this.page++;
    this.tinted = Boolean(opts.tinted);
    this.doc.rect(0, 0, W, H).fill(this.tinted ? SAGE : PAPER);
    if (opts.footer !== false) {
      this.text(this.footer, M, H - 26, { size: 8.5, color: this.tinted ? ON_SAGE_MUTED : DIM, width: W - 2 * M - 40, height: 12 });
      this.text(String(this.page), W - M - 30, H - 26, { size: 8.5, color: this.tinted ? ON_SAGE_MUTED : DIM, width: 30, height: 12, align: 'right' });
    }
  }

  get ink(): string {
    return INK;
  }
  get muted(): string {
    return this.tinted ? ON_SAGE_MUTED : MUTED;
  }
  get line(): string {
    return this.tinted ? ON_SAGE_LINE : LINE;
  }

  text(s: string, x: number, y: number, o: TextOpts = {}): void {
    const size = o.size ?? 12;
    this.doc.font(o.weight ?? 'regular').fontSize(size).fillColor(o.color ?? this.ink);
    const width = o.width ?? W - x - M;
    const height = o.height ?? H - y - 4;
    this.doc.text(this.safe(s), x, y, {
      width,
      height: Math.max(size * 1.2, Math.min(height, H - y)),
      ellipsis: true,
      align: o.align,
      lineGap: o.lineGap ?? 0,
      characterSpacing: o.tracking ?? 0,
      link: o.link,
      underline: false,
    });
  }

  /** How tall this text will be. */
  measure(s: string, o: { size: number; weight?: Weight; width: number; lineGap?: number; tracking?: number }): number {
    this.doc.font(o.weight ?? 'regular').fontSize(o.size);
    return this.doc.heightOfString(this.safe(s), { width: o.width, lineGap: o.lineGap ?? 0, characterSpacing: o.tracking ?? 0 });
  }

  /** The biggest size at which this text fits in the box. */
  fit(s: string, x: number, y: number, o: TextOpts & { width: number; height: number; size: number; min?: number; tight?: boolean }): number {
    let size = o.size;
    const min = o.min ?? 11;
    const track = (z: number) => (o.tight === false ? 0 : -z * 0.022);
    const gap = (z: number) => z * 0.08;
    while (size > min && this.measure(s, { size, weight: o.weight, width: o.width, lineGap: gap(size), tracking: track(size) }) > o.height) size -= 1;
    this.text(s, x, y, { ...o, size, lineGap: gap(size), tracking: track(size) });
    return this.measure(s, { size, weight: o.weight, width: o.width, lineGap: gap(size), tracking: track(size) });
  }

  title(s: string, sub?: string): number {
    const h = this.fit(s, M, 36, { size: 34, min: 22, weight: 'bold', width: W - 2 * M, height: 80 });
    let y = 36 + h + 6;
    if (sub) {
      this.text(sub, M, y, { size: 13, color: this.muted, width: W - 2 * M, height: 36, lineGap: 2 });
      y += this.measure(sub, { size: 13, width: W - 2 * M, lineGap: 2 }) + 4;
    }
    return y + 12;
  }

  card(x: number, y: number, w: number, h: number, o: { fill?: string; stroke?: string; r?: number } = {}): void {
    const r = o.r ?? 12;
    this.doc.roundedRect(x, y, w, h, r);
    if (o.fill && o.stroke) this.doc.fillAndStroke(o.fill, o.stroke);
    else if (o.fill) this.doc.fill(o.fill);
    else this.doc.lineWidth(0.8).stroke(o.stroke ?? this.line);
  }

  arc(cx: number, cy: number, r: number, from: number, to: number, color: string, width: number): void {
    const pt = (a: number) => [cx + r * Math.cos(a), cy + r * Math.sin(a)] as const;
    const steps = Math.max(1, Math.ceil(Math.abs(to - from) / (Math.PI / 2)));
    const [sx, sy] = pt(from);
    let d = `M ${sx.toFixed(2)} ${sy.toFixed(2)}`;
    for (let i = 1; i <= steps; i++) {
      const a = from + ((to - from) * i) / steps;
      const [ex, ey] = pt(a);
      d += ` A ${r} ${r} 0 0 1 ${ex.toFixed(2)} ${ey.toFixed(2)}`;
    }
    this.doc.path(d).lineWidth(width).lineCap('round').stroke(color);
    this.doc.lineCap('butt');
  }

  /** A score ring. Unmeasured sections show a dash and an empty ring, never a zero. */
  ring(cx: number, cy: number, r: number, score: number | null, o: { width?: number; size?: number; on?: string; track?: string } = {}): void {
    const width = o.width ?? Math.max(4, r * 0.14);
    const color = o.on ?? this.ink;
    this.doc.circle(cx, cy, r).lineWidth(width).stroke(o.track ?? this.line);
    if (score !== null && score > 0) {
      const start = -Math.PI / 2;
      this.arc(cx, cy, r, start, start + (Math.min(score, 99.9) / 100) * Math.PI * 2, color, width);
    }
    const size = o.size ?? r * 0.72;
    const label = score === null ? '–' : String(score);
    this.text(label, cx - r, cy - size * 0.58, { size, weight: 'bold', width: r * 2, height: size * 1.2, align: 'center', tracking: -size * 0.03, color });
  }

  /** A status mark. Shape as well as colour, so it still reads in black and white. */
  mark(x: number, y: number, status: Status, r = 5): void {
    const d = this.doc;
    if (status === 'pass') {
      d.circle(x, y, r).fill(this.ink);
      d.moveTo(x - r * 0.45, y).lineTo(x - r * 0.1, y + r * 0.38).lineTo(x + r * 0.5, y - r * 0.38).lineWidth(Math.max(1, r * 0.26)).lineCap('round').stroke(PAPER);
      d.lineCap('butt');
    } else if (status === 'fail') {
      d.circle(x, y, r).fill(RED);
      d.moveTo(x - r * 0.35, y - r * 0.35).lineTo(x + r * 0.35, y + r * 0.35).moveTo(x + r * 0.35, y - r * 0.35).lineTo(x - r * 0.35, y + r * 0.35).lineWidth(Math.max(1, r * 0.26)).lineCap('round').stroke(PAPER);
      d.lineCap('butt');
    } else if (status === 'warn') {
      d.circle(x, y, r).fill(AMBER);
      d.moveTo(x - r * 0.4, y).lineTo(x + r * 0.4, y).lineWidth(Math.max(1, r * 0.3)).lineCap('round').stroke(INK);
      d.lineCap('butt');
    } else {
      d.circle(x, y, r - 0.5).lineWidth(1).dash(1.5, { space: 1.5 }).stroke(this.tinted ? ON_SAGE_MUTED : DIM);
      d.undash();
    }
  }

  chip(label: string, x: number, y: number, o: { fill?: string; color?: string; size?: number; stroke?: string } = {}): number {
    const size = o.size ?? 9.5;
    this.doc.font('medium').fontSize(size);
    const w = this.doc.widthOfString(this.safe(label)) + size * 1.6;
    const h = size * 2;
    this.card(x, y, w, h, { fill: o.fill, stroke: o.fill ? undefined : (o.stroke ?? this.line), r: h / 2 });
    this.text(label, x, y + size * 0.42, { size, weight: 'medium', color: o.color ?? this.ink, width: w, height: size * 1.4, align: 'center' });
    return w;
  }

  /** A company's mark where the logo library has one, and a plain letter tile where it doesn't. */
  logo(company: string, x: number, y: number, size: number, o: { label?: string } = {}): void {
    const data = (LOGOS as Record<string, { path: string; hex: string }>)[company];
    if (!data) {
      this.doc.roundedRect(x, y, size, size, size * 0.24).fill(INK);
      this.text((o.label ?? company)[0] ?? '?', x, y + size * 0.17, { size: size * 0.58, weight: 'bold', color: PAPER, width: size, height: size, align: 'center' });
      return;
    }
    this.doc.save();
    this.doc.translate(x, y).scale(size / 24);
    this.doc.path(data.path).fill(`#${data.hex}`);
    this.doc.restore();
  }

  /** Lines to paste, in a box as tall as they are, never taller than `h`. */
  code(text: string, x: number, y: number, w: number, h: number, file?: string): void {
    const lines = text.split('\n');
    const lineH = 13;
    const head = file ? 18 : 0;
    const maxLines = Math.floor((h - 24 - head) / lineH);
    const shown = lines.length > maxLines ? [...lines.slice(0, Math.max(1, maxLines - 1)), '…'] : lines;
    this.card(x, y, w, Math.min(h, 24 + head + shown.length * lineH), { fill: SOFT, r: 10 });
    if (file) this.text(file, x + 14, y + 12, { size: 9, color: MUTED, width: w - 28, height: 12 });
    let at = y + 12 + head;
    for (const l of shown) {
      this.text(l || ' ', x + 14, at, { size: 9.5, weight: 'mono', color: INK, width: w - 28, height: lineH });
      at += lineH;
    }
  }
}

const WEAK: Record<SectionId, string> = {
  found: 'Search engines can\'t find all your pages.',
  read: 'AI assistants can\'t read you properly.',
  named: 'People who type your name can get lost.',
  wanted: 'Your pages don\'t use the words people search.',
  chosen: 'You haven\'t shown why you, and not them.',
  trusted: 'Strangers don\'t have enough reason to believe you.',
};

const when = { today: 'Works today', days: 'Works in days', weeks: 'Works in weeks' } as const;
const effort = { minutes: 'Minutes', hours: 'Hours', days: 'Days' } as const;
const who = { agent: 'Your AI can do it', you: 'Needs you' } as const;

function dateLabel(iso: string): string {
  return new Date(iso).toLocaleDateString('en-GB', { day: 'numeric', month: 'short', year: 'numeric' });
}

/** The name, 24 points tall from its highest letter to its lowest. */
function logo(d: Deck, y: number): void {
  const k = 24 / 57;
  d.doc.save().translate(M, y + 2.4 * k).scale(k);
  d.doc.path(WORDMARK.front).fill(INK);
  d.doc.path(WORDMARK.bowl).fill(BRAND.tape);
  d.doc.restore();
}

function cover(d: Deck, r: Report): void {
  d.start({ tinted: true, footer: false });
  logo(d, 34);
  d.fit(r.host.replace(/^www\./, ''), M, 150, { size: 68, min: 30, weight: 'black', width: 540, height: 90 });

  const measured = r.sections.filter((s) => s.score !== null);
  const worst = [...measured].sort((a, b) => (a.score ?? 0) - (b.score ?? 0))[0];
  d.text(scoreOf(r) === null ? 'We could not open this site.' : worst ? WEAK[worst.id] : 'We could not read this site.', M, 250, { size: 24, weight: 'medium', width: 520, height: 66, lineGap: 3 });
  const quick = r.fixes.filter((f) => f.effort === 'minutes').length;
  d.text(`${r.fixes.length} ${r.fixes.length === 1 ? 'thing' : 'things'} to fix.${quick ? ` ${quick} of them ${quick === 1 ? 'takes' : 'take'} minutes.` : ''}`, M, 332, { size: 15, color: ON_SAGE_MUTED, width: 520, height: 22 });

  d.text(`${dateLabel(r.finishedAt)}  ·  ${r.pages.length} pages read  ·  ${r.checks.length} checks  ·  ${Math.round(r.ms / 1000)} seconds${r.local ? '  ·  local build' : ''}`, M, H - 56, { size: 10.5, color: ON_SAGE_MUTED, width: 620, height: 14 });
  d.text('Everything here was measured. What we could not measure is marked, and never counted for or against you.', M, H - 38, { size: 10.5, color: ON_SAGE_MUTED, width: 620, height: 14 });

  d.ring(W - M - 150, 215, 130, scoreOf(r), { width: 16, size: 92, on: INK, track: ON_SAGE_LINE });
  d.text(scoreOf(r) === null ? 'Your home page did not open' : 'out of 100', W - M - 280, 365, { size: 13, color: ON_SAGE_MUTED, width: 260, align: 'center', height: 18 });
}

function sixAnswers(d: Deck, r: Report): void {
  d.start();
  const top = d.title('Six questions about your site', 'Each score is plain arithmetic from the checks inside it. The weights are public.');
  const cw = (W - 2 * M - 2 * 14) / 3;
  const ch = (H - top - 42 - 14) / 2;
  const measured = r.sections.filter((s) => s.score !== null);
  const worstId = [...measured].sort((a, b) => (a.score ?? 0) - (b.score ?? 0))[0]?.id;
  for (const [i, s] of r.sections.entries()) {
    const x = M + (i % 3) * (cw + 14);
    const y = top + Math.floor(i / 3) * (ch + 14);
    const inverted = s.id === worstId;
    d.card(x, y, cw, ch, inverted ? { fill: SAGE } : {});
    const wasTinted = d.tinted;
    d.tinted = inverted;
    d.ring(x + 52, y + ch / 2, 34, s.score, { size: 24, width: 6 });
    const tx = x + 100;
    const tw = cw - 112;
    d.text(s.title, tx, y + 20, { size: 19, weight: 'bold', width: tw, height: 24 });
    d.text(s.question, tx, y + 46, { size: 11.5, color: d.muted, width: tw, height: ch - 84, lineGap: 1.5 });
    let cx = tx;
    const counts: Array<[Status, number]> = [['pass', s.passed], ['warn', s.warned], ['fail', s.failed]];
    for (const [status, n] of counts) {
      if (!n) continue;
      d.mark(cx + 5, y + ch - 24, status, 5);
      d.text(String(n), cx + 13, y + ch - 30, { size: 11, weight: 'semibold', width: 22, height: 14 });
      cx += 13 + 8 + String(n).length * 7 + 6;
    }
    d.tinted = wasTinted;
  }
}

function fixFirst(d: Deck, r: Report): void {
  d.start();
  const top = d.title(r.fixes.length ? 'Fix these first' : 'Nothing urgent to fix', r.fixes.length ? 'In the order most likely to help, soonest first.' : 'We found nothing that needs fixing. Run this again after your next big change.');
  const list = r.fixes.slice(0, 5);
  const rowH = list.length ? Math.min(78, (H - top - 42) / list.length) : 0;
  for (const [i, f] of list.entries()) {
    const y = top + i * rowH;
    if (i) d.doc.moveTo(M, y).lineTo(W - M, y).lineWidth(0.7).stroke(LINE);
    d.text(String(i + 1), M, y + 12, { size: 34, weight: 'black', color: i === 0 ? INK : DIM, width: 44, height: 40, tracking: -1 });
    const sectionLabel = SECTIONS[f.section].title;
    d.fit(f.what, M + 54, y + 11, { size: 19, min: 13, weight: 'semibold', width: 520, height: rowH - 34 });
    d.text(`${sectionLabel}: ${f.title}`, M + 54, y + rowH - 22, { size: 10.5, color: MUTED, width: 520, height: 14 });
    let cx = W - M - 290;
    cx += d.chip(effort[f.effort], cx, y + rowH / 2 - 10) + 6;
    cx += d.chip(when[f.speed], cx, y + rowH / 2 - 10) + 6;
    d.chip(who[f.who], cx, y + rowH / 2 - 10, f.who === 'agent' ? { fill: INK, color: PAPER } : {});
  }
}

function browserFrame(d: Deck, x: number, y: number, w: number, h: number, host: string): { x: number; y: number; w: number; h: number } {
  d.card(x, y, w, h, { fill: PAPER, stroke: LINE, r: 12 });
  for (const [i, c] of ['#d4d4d4', '#d4d4d4', '#d4d4d4'].entries()) d.doc.circle(x + 16 + i * 13, y + 15, 3.5).fill(c);
  d.card(x + 64, y + 7, w - 80, 16, { fill: SOFT, r: 8 });
  d.text(host, x + 72, y + 10, { size: 8.5, color: MUTED, width: w - 96, height: 11 });
  return { x: x + 1, y: y + 30, w: w - 2, h: h - 31 };
}

function strangerView(d: Deck, r: Report, shot?: string): void {
  d.start();
  const top = d.title('What a stranger sees');
  const h = r.human;
  const leftW = 540;
  const frameH = H - top - 40;
  const inner = browserFrame(d, M, top, leftW, frameH, r.host);
  if (shot && existsSync(shot)) {
    d.doc.save();
    d.doc.roundedRect(inner.x, inner.y, inner.w, inner.h, 10).clip();
    d.doc.image(shot, inner.x, inner.y, { cover: [inner.w, inner.h], align: 'center' });
    d.doc.restore();
  } else {
    d.fit(h.headline || 'No main heading', inner.x + 28, inner.y + 34, { size: 30, min: 16, weight: 'bold', width: inner.w - 56, height: 110 });
    if (h.subhead) d.text(h.subhead, inner.x + 28, inner.y + 150, { size: 14, color: MUTED, width: inner.w - 56, height: 70, lineGap: 2 });
    if (h.mainButton) d.chip(h.mainButton, inner.x + 28, inner.y + 232, { fill: INK, color: PAPER, size: 12 });
  }
  const x = M + leftW + 26;
  const w = W - M - x;
  const rows: Array<[string, Status, string]> = [
    ['What it is', h.whatItIs.clear ? 'pass' : h.whatItIs.partial ? 'warn' : 'fail', h.whatItIs.clear || h.whatItIs.partial ? h.whatItIs.word : 'Not clear'],
    ['Who it\'s for', h.whoItsFor.clear ? 'pass' : 'warn', h.whoItsFor.word || 'Not said'],
    ['Next step', h.mainButton ? (h.buttonIsClear ? 'pass' : 'warn') : 'fail', h.mainButton || 'No button'],
    ['Price', h.price === 'hidden' ? 'warn' : 'pass', h.price === 'shown' ? 'On the page' : h.price === 'linked' ? 'One click away' : 'Hidden'],
    ['Proof', h.proof.length >= 2 ? 'pass' : h.proof.length ? 'warn' : 'fail', h.proof[0] ?? 'None'],
    ['Real people', h.people ? 'pass' : 'warn', h.people ? 'Yes' : 'No sign'],
    ['Contact', h.contact ? 'pass' : 'warn', h.contact ? 'Yes' : 'Not found'],
    ['Legal pages', h.legal ? 'pass' : 'warn', h.legal ? 'Yes' : 'Not found'],
  ];
  const rowH = (H - top - 40) / rows.length;
  for (const [i, [label, status, value]] of rows.entries()) {
    const y = top + i * rowH;
    d.mark(x + 7, y + rowH / 2, status, 7);
    d.text(label, x + 24, y + rowH / 2 - 15, { size: 10.5, color: MUTED, width: w - 24, height: 14 });
    d.text(value, x + 24, y + rowH / 2 - 2, { size: 14, weight: 'semibold', width: w - 24, height: 18 });
  }
}

function plainWords(d: Deck, r: Report): void {
  d.start();
  const top = d.title('In plain words', 'A review written only from what we saw. Have your AI agent read this along with your real customer feedback.');
  const paras = r.human.review;
  const colW = (W - 2 * M - 30) / 2;
  const cols: string[][] = [[], []];
  for (const [i, p] of paras.entries()) cols[i < Math.ceil(paras.length / 2) ? 0 : 1]!.push(p);
  for (const [c, list] of cols.entries()) {
    let y = top;
    const x = M + c * (colW + 30);
    for (const p of list) {
      const size = 14.5;
      const h = d.measure(p, { size, width: colW, lineGap: 4 });
      d.text(p, x, y, { size, width: colW, height: H - y - 42, lineGap: 4 });
      y += h + 16;
    }
  }
}

function yourName(d: Deck, r: Report): void {
  const b = r.brand;
  if (!b.exact && !b.variants.length) return;
  d.start();
  const tested = b.variants.filter((v) => Object.keys(v.suggested).length);
  const lost = tested.filter((v) => !v.reachesYou);
  const top = d.title('Type your name. See where it goes.', 'What Google, Bing and DuckDuckGo search boxes really suggest. Search boxes aren\'t rankings, but this is where people get steered.');
  const leftW = 360;
  d.card(M, top, leftW, H - top - 40, { fill: SAGE, r: 14 });
  const wasTinted = d.tinted;
  d.tinted = true;
  const bx = M + 16;
  const bw = leftW - 32;
  d.card(bx, top + 16, bw, 38, { fill: PAPER, r: 19 });
  d.logo('Google', bx + 12, top + 25, 20);
  d.text(b.exact?.typed ?? b.name.toLowerCase(), bx + 40, top + 25, { size: 15, weight: 'medium', color: INK, width: bw - 50, height: 20 });
  const suggestions = (b.exact?.suggested.google ?? []).slice(0, 6);
  let y = top + 66;
  if (suggestions.length) {
    for (const s of suggestions) {
      d.text(s, bx + 14, y, { size: 13.5, color: INK, width: bw - 28, height: 18 });
      y += 22;
    }
  } else {
    d.text('Nothing suggested yet', bx + 14, y, { size: 13.5, color: ON_SAGE_MUTED, width: bw - 28, height: 18 });
    y += 22;
  }
  const yourWay = b.exact?.reachesYou;
  d.text(yourWay ? 'The search box knows you.' : `${b.name} isn't in this list.`, bx, H - 40 - 62, { size: 17, weight: 'bold', width: bw, height: 22 });
  d.text(yourWay ? 'People typing your name get offered it.' : 'Search boxes learn from real searches, so this is normal early on.', bx, H - 40 - 38, { size: 11, color: ON_SAGE_MUTED, width: bw, height: 28 });
  d.tinted = wasTinted;

  const x = M + leftW + 22;
  const w = W - M - x;
  const headline = `${lost.length} of ${tested.length}`;
  d.text(headline, x, top - 2, { size: 30, weight: 'black', width: 150, height: 36, tracking: -1 });
  d.doc.font('black').fontSize(30);
  d.text('likely spellings don\'t reach you', x + d.doc.widthOfString(headline) - headline.length + 12, top + 10, { size: 12.5, color: MUTED, width: 240, height: 20 });
  const rows = tested.slice(0, 11);
  const rowH = Math.min(26, (H - top - 40 - 44) / Math.max(1, rows.length));
  let ry = top + 44;
  for (const v of rows) {
    d.mark(x + 6, ry + rowH / 2 - 1, v.reachesYou ? 'pass' : v.leadsTo ? 'fail' : 'warn', 5.5);
    d.text(v.typed, x + 20, ry + rowH / 2 - 8, { size: 12.5, weight: 'semibold', width: 112, height: 16 });
    const dest = v.reachesYou ? 'reaches you' : v.leadsTo === v.typed ? 'someone else\'s name' : v.leadsTo ? `→ ${v.leadsTo}` : 'nothing useful';
    d.text(dest, x + 134, ry + rowH / 2 - 8, { size: 12, width: 120, height: 16, color: v.reachesYou ? INK : MUTED });
    d.text(v.how, x + 256, ry + rowH / 2 - 7, { size: 9.5, color: DIM, width: w - 256, height: 14 });
    ry += rowH;
  }
}

function peopleSearch(d: Deck, r: Report): void {
  const k = r.keywords.keywords.filter((x) => x.intent !== 'brand');
  if (!k.length) return;
  d.start();
  const top = d.title('What people really search', 'Real phrases from search boxes. Bars compare phrases with each other: they aren\'t search volumes, which need paid data.');
  const special = k.filter((x) => x.reach === 'specialty').sort((a, b) => b.demand - a.demand).slice(0, 10);
  const wide = k.filter((x) => x.reach === 'wide').sort((a, b) => b.demand - a.demand).slice(0, 10);
  const colW = (W - 2 * M - 28) / 2;
  const column = (title: string, sub: string, items: typeof k, x: number) => {
    d.text(title, x, top, { size: 16, weight: 'bold', width: colW, height: 20 });
    d.text(sub, x, top + 21, { size: 10.5, color: MUTED, width: colW, height: 14 });
    const rowH = Math.min(30, (H - top - 40 - 42) / Math.max(1, items.length));
    let y = top + 42;
    for (const kw of items) {
      d.mark(x + 5, y + 9, kw.page ? 'pass' : 'warn', 5);
      d.text(kw.text, x + 18, y, { size: 12, weight: 'medium', width: colW - 18 - 84, height: 15 });
      const barW = 72;
      d.card(x + colW - barW, y + 6, barW, 5, { fill: SOFT, r: 2.5 });
      d.card(x + colW - barW, y + 6, Math.max(5, (barW * kw.demand) / 100), 5, { fill: INK, r: 2.5 });
      d.text(kw.page ? (kw.page === '/' ? 'On your home page' : `On ${kw.page}`) : `Build ${kw.suggestPage}`, x + 18, y + 14, { size: 9, color: DIM, width: colW - 18, height: 12 });
      y += rowH;
    }
  };
  column('Own these first', 'Your specialty: the smallest circle you can win.', special, M);
  column('Then widen to', 'The bigger market around you.', wide, M + colW + 28);
}

function themAndYou(d: Deck, r: Report): void {
  const rv = r.rivals;
  const reached = rv.rivals.filter((x) => x.reached);
  d.start();
  if (!reached.length) {
    const top = d.title('You and your competitors', 'We couldn\'t confirm a competitor from public data. Tell us who they are, and this page fills in.');
    d.code(`// ranktape.json\n{\n  "rivals": ["their-site.com", "another.com"]\n}`, M, top, 380, 110);
    if (rv.namesSeen.length) {
      d.text('Names seen near yours in search boxes', M + 410, top, { size: 13, weight: 'semibold', width: 440, height: 18 });
      let cx = M + 410;
      let cy = top + 26;
      for (const n of rv.namesSeen.slice(0, 12)) {
        d.doc.font('medium').fontSize(11);
        const w = d.doc.widthOfString(n) + 18;
        if (cx + w > W - M) {
          cx = M + 410;
          cy += 30;
        }
        cx += d.chip(n, cx, cy, { size: 11 }) + 6;
      }
    }
    return;
  }
  const top = d.title('You and your competitors', `Read from their public sites today. Check the details before you quote them. Compared with ${reached.map((x) => x.name).join(', ')}.`);
  const cols = reached.slice(0, 4);
  const labelW = 150;
  const colW = (W - 2 * M - labelW) / (cols.length + 1);
  const headY = top;
  d.card(M + labelW, headY - 6, colW, 204, { fill: SAGE, r: 12 });
  d.text(r.brand.name, M + labelW + 10, headY + 2, { size: 13, weight: 'bold', color: INK, width: colW - 20, height: 18 });
  for (const [i, c] of cols.entries()) d.text(c.name, M + labelW + colW * (i + 1) + 10, headY + 2, { size: 13, weight: 'bold', width: colW - 20, height: 18 });
  const mine = {
    price: r.human.price !== 'hidden',
    compare: r.checks.some((c) => c.id === 'compare-pages' && c.status === 'pass'),
    proof: r.human.proof.length > 0,
    words: r.pages[0]?.words ?? 0,
  };
  const rowsDef: Array<[string, boolean, (x: (typeof cols)[number]) => boolean]> = [
    ['Shows a price', mine.price, (x) => x.hasPricing],
    ['Has comparison pages', mine.compare, (x) => x.comparePages.length > 0],
    ['Shows proof', mine.proof, (x) => x.proof],
  ];
  let y = headY + 30;
  for (const [label, me, test] of rowsDef) {
    d.text(label, M, y, { size: 12, weight: 'medium', width: labelW - 10, height: 16 });
    const wasTinted = d.tinted;
    d.tinted = true;
    d.mark(M + labelW + 16, y + 7, me ? 'pass' : 'fail', 6);
    d.tinted = wasTinted;
    for (const [i, c] of cols.entries()) d.mark(M + labelW + colW * (i + 1) + 16, y + 7, test(c) ? 'pass' : 'info', 6);
    y += 34;
  }
  d.text('Words on the home page', M, y, { size: 12, weight: 'medium', width: labelW - 10, height: 16 });
  d.text(String(mine.words), M + labelW + 10, y, { size: 13, weight: 'bold', color: INK, width: colW - 20, height: 18 });
  for (const [i, c] of cols.entries()) d.text(String(c.words), M + labelW + colW * (i + 1) + 10, y, { size: 13, weight: 'semibold', width: colW - 20, height: 18 });
  y += 34;
  d.text('Price we saw', M, y, { size: 12, weight: 'medium', width: labelW - 10, height: 16 });
  d.text(r.human.priceSeen || '–', M + labelW + 10, y, { size: 12, color: INK, width: colW - 20, height: 16 });
  for (const [i, c] of cols.entries()) d.text(c.priceSeen || '–', M + labelW + colW * (i + 1) + 10, y, { size: 12, width: colW - 20, height: 16 });
  y += 42;
  const chipRow = (label: string, items: string[], yy: number) => {
    if (!items.length) return yy;
    d.text(label, M, yy + 3, { size: 12, weight: 'semibold', width: labelW - 10, height: 16 });
    let cx = M + labelW;
    for (const t of items.slice(0, 7)) {
      d.doc.font('medium').fontSize(10);
      const w = d.doc.widthOfString(t) + 16;
      if (cx + w > W - M) break;
      cx += d.chip(t, cx, yy, { size: 10 }) + 5;
    }
    return yy + 30;
  };
  y = chipRow('Only you say', rv.onlyYou, y);
  y = chipRow('They all say', rv.theyAllSay, y);
  y = chipRow('Everyone says', rv.everyoneSays, y);
  if (rv.positioning && y < H - 90) {
    const boxH = Math.min(70, H - y - 44);
    d.card(M, y + 4, W - 2 * M, boxH, { fill: SOFT, r: 12 });
    d.text('A first draft of your position. Fill the blanks in your own words.', M + 16, y + 14, { size: 10, color: MUTED, width: W - 2 * M - 32, height: 14 });
    d.text(rv.positioning, M + 16, y + 30, { size: 13, weight: 'medium', width: W - 2 * M - 32, height: boxH - 34, lineGap: 2 });
  }
}

const BOT_COMPANIES: Array<{ company: string; label: string; ids: string[] }> = [
  { company: 'Google', label: 'Google', ids: ['googlebot'] },
  { company: 'Microsoft', label: 'Bing + Copilot', ids: ['bingbot'] },
  { company: 'OpenAI', label: 'ChatGPT', ids: ['oai-searchbot', 'chatgpt-user'] },
  { company: 'Anthropic', label: 'Claude', ids: ['claude-searchbot', 'claude-user'] },
  { company: 'Perplexity', label: 'Perplexity', ids: ['perplexitybot', 'perplexity-user'] },
  { company: 'DuckDuckGo', label: 'DuckDuckGo AI', ids: ['duckassistbot'] },
  { company: 'Apple', label: 'Siri', ids: ['applebot'] },
  { company: 'Amazon', label: 'Alexa', ids: ['amazonbot'] },
  { company: 'Meta', label: 'Meta AI', ids: ['meta-externalagent'] },
];

function readByAi(d: Deck, r: Report): void {
  const robots = r.checks.find((c) => c.id === 'ai-robots');
  const firewall = r.checks.find((c) => c.id === 'ai-firewall');
  if (!robots && !firewall) return;
  d.start();
  const top = d.title('The doors AI and search use', 'We asked for your home page as each of them, for real, and read your robots.txt.');
  const blockedText = [robots, firewall].flatMap((c) => c?.evidence ?? []).map((e) => e.saw?.toLowerCase() ?? '').join(' ');
  const cols = 3;
  const gridW = 590;
  const cw = (gridW - 2 * 10) / cols;
  const ch = (H - top - 40 - 2 * 10) / 3;
  for (const [i, b] of BOT_COMPANIES.entries()) {
    const x = M + (i % cols) * (cw + 10);
    const y = top + Math.floor(i / cols) * (ch + 10);
    const blocked = b.ids.some((id) => blockedText.includes(id));
    d.card(x, y, cw, ch, blocked ? { stroke: RED } : {});
    d.logo(b.company, x + 14, y + 14, 24, { label: b.label });
    d.text(b.label, x + 14, y + ch - 42, { size: 13, weight: 'semibold', width: cw - 28, height: 18 });
    d.mark(x + cw - 22, y + 26, blocked ? 'fail' : 'pass', 7);
    d.text(blocked ? 'Turned away' : 'Gets in', x + 14, y + ch - 24, { size: 10.5, color: blocked ? RED : MUTED, width: cw - 28, height: 14 });
  }
  const x = M + gridW + 24;
  const w = W - M - x;
  const list = r.checks.filter((c) => c.section === 'read' && !['ai-robots', 'ai-firewall'].includes(c.id));
  const rowH = (H - top - 40) / Math.max(1, list.length);
  for (const [i, c] of list.entries()) {
    const y = top + i * rowH;
    d.mark(x + 6, y + 9, c.status, 6);
    d.text(c.title, x + 20, y + 1, { size: 11, weight: 'medium', width: w - 20, height: rowH - 4, lineGap: 1 });
  }
}

function foundWall(d: Deck, r: Report): void {
  const found = r.checks.filter((c) => c.section === 'found');
  if (!found.length) return;
  d.start();
  const top = d.title('Can search engines find your pages?');
  const leftW = 340;
  d.card(M, top, leftW, H - top - 40, { fill: SAGE, r: 14 });
  const wasTinted = d.tinted;
  d.tinted = true;
  d.text(String(r.sitemap.urls), M + 20, top + 16, { size: 64, weight: 'black', width: leftW - 40, height: 72, tracking: -2 });
  d.text(r.sitemap.found ? 'pages in your sitemap' : 'no sitemap found', M + 20, top + 88, { size: 13, color: ON_SAGE_MUTED, width: leftW - 40, height: 18 });
  // One square per page, as big as the card allows. Big sites get one square per so many pages.
  const areaW = leftW - 40;
  const areaH = H - top - 40 - 122 - 34;
  const cap = 260;
  const total = r.sitemap.urls;
  const each = total > cap ? Math.ceil(total / cap) : 1;
  const n = Math.ceil(total / each);
  if (n > 0) {
    const gap = n > 120 ? 2 : 4;
    const cols = Math.max(4, Math.ceil(Math.sqrt((n * areaW) / areaH)));
    const rows = Math.ceil(n / cols);
    const cell = Math.min((areaW - gap * (cols - 1)) / cols, (areaH - gap * (rows - 1)) / rows, 34);
    // Problems found in the pages we sampled, spread over the wall in the same proportion.
    const badShare = r.sitemap.sampled ? 1 - r.sitemap.healthy / r.sitemap.sampled : 0;
    const bad = Math.round(n * badShare);
    for (let i = 0; i < n; i++) {
      const cx = M + 20 + (i % cols) * (cell + gap);
      const cy = top + 118 + Math.floor(i / cols) * (cell + gap);
      d.doc.roundedRect(cx, cy, cell, cell, Math.min(3, cell * 0.2)).fill(i >= n - bad ? RED : '#6f7672');
    }
    const note = r.sitemap.sampled ? `We opened ${r.sitemap.sampled}: ${r.sitemap.healthy} work as they should.${each > 1 ? ` One square is ${each} pages.` : ''}` : '';
    d.text(note, M + 20, H - 40 - 26, { size: 10, color: ON_SAGE_MUTED, width: areaW, height: 14 });
  }
  d.tinted = wasTinted;

  const x = M + leftW + 24;
  const list = found;
  const perCol = Math.ceil(list.length / 2);
  const colW = (W - M - x - 16) / 2;
  const rowH = Math.min(38, (H - top - 40) / perCol);
  for (const [i, c] of list.entries()) {
    const col = i < perCol ? 0 : 1;
    const row = col ? i - perCol : i;
    const cx = x + col * (colW + 16);
    const y = top + row * rowH;
    d.mark(cx + 6, y + 8, c.status, 6);
    d.text(c.title, cx + 20, y, { size: 10.5, weight: 'medium', width: colW - 20, height: rowH - 4, lineGap: 1 });
  }
}

function routesAndWords(d: Deck, r: Report): void {
  d.start();
  const top = d.title('Pages a site like yours needs', 'Filled means you have it. Your AI agent can build the rest locally, in your own design, for you to review.');
  const routes = r.human.routes;
  const leftW = 540;
  const rowH = Math.min(36, (H - top - 40) / Math.max(1, routes.length));
  for (const [i, route] of routes.entries()) {
    const y = top + i * rowH;
    d.mark(M + 6, y + 9, route.have ? 'pass' : 'warn', 6);
    d.text(route.path, M + 22, y + 1, { size: 13, weight: 'semibold', width: 130, height: 18 });
    d.text(route.why, M + 150, y + 2, { size: 10.5, color: MUTED, width: leftW - 150, height: rowH - 4, lineGap: 1 });
  }
  const x = M + leftW + 24;
  const w = W - M - x;
  d.card(x, top, w, H - top - 40, { fill: SOFT, r: 14 });
  d.text('Tagline starting points', x + 16, top + 16, { size: 14, weight: 'bold', width: w - 32, height: 18 });
  d.text('We leave the blanks open: only you know what makes you different.', x + 16, top + 36, { size: 10, color: MUTED, width: w - 32, height: 28, lineGap: 1 });
  let y = top + 72;
  for (const t of r.human.taglines.slice(0, 4)) {
    const h = d.measure(t, { size: 13, weight: 'medium', width: w - 32, lineGap: 2 });
    d.text(t, x + 16, y, { size: 13, weight: 'medium', width: w - 32, height: h + 4, lineGap: 2 });
    y += h + 12;
  }
}

function fixDetails(d: Deck, r: Report): void {
  const list = r.fixes.slice(0, 16);
  const evidenceOf = (id: string) => (r.checks.find((c) => c.id === id)?.evidence ?? []).map((e) => e.saw || e.url || '').filter(Boolean);
  const block = (fx: Report['fixes'][number], x: number, y: number, w: number, h: number, big: boolean) => {
    d.text(SECTIONS[fx.section].title.toUpperCase(), x, y, { size: 9.5, weight: 'semibold', color: MUTED, width: w, height: 13, tracking: 0.8 });
    const titleH = d.fit(fx.what, x, y + 16, { size: big ? 26 : 19, min: 13, weight: 'bold', width: w, height: big ? 72 : 76 });
    let cy = y + 16 + titleH + 8;
    const bodySize = big ? 13.5 : 12;
    const room = y + h - cy - 34;
    const howH = Math.min(d.measure(fx.how, { size: bodySize, width: w, lineGap: 2.5 }), room);
    d.text(fx.how, x, cy, { size: bodySize, width: w, height: howH + 2, lineGap: 2.5 });
    cy += howH + 12;
    const seen = evidenceOf(fx.id);
    if (seen.length && y + h - cy - 34 > 40) {
      d.text('What we saw', x, cy, { size: 10, weight: 'semibold', color: MUTED, width: w, height: 13 });
      cy += 15;
      for (const line of seen.slice(0, 6)) {
        const text = line.replace(/\n/g, '  ·  ');
        const lh = d.measure(text, { size: 10, width: w - 10, lineGap: 1 });
        if (cy + lh > y + h - 32) break;
        d.doc.circle(x + 2, cy + 5.5, 1.3).fill(DIM);
        d.text(text, x + 10, cy, { size: 10, color: MUTED, width: w - 10, height: lh + 2, lineGap: 1 });
        cy += lh + 4;
      }
    }
    let cx = x;
    cx += d.chip(effort[fx.effort], cx, y + h - 22) + 6;
    cx += d.chip(when[fx.speed], cx, y + h - 22) + 6;
    d.chip(who[fx.who], cx, y + h - 22, fx.who === 'agent' ? { fill: INK, color: PAPER } : {});
  };
  // Fixes with code get a page each, with the code beside them. The rest share a page, three across.
  const withCode = list.filter((f) => f.code);
  const without = list.filter((f) => !f.code);
  for (const f of withCode) {
    d.start();
    const w = 400;
    block(f, M, 44, w, H - 44 - 44, true);
    d.code(f.code!.text, M + w + 26, 44, W - 2 * M - w - 26, H - 44 - 44, f.code!.file);
  }
  for (let i = 0; i < without.length; i += 3) {
    d.start();
    const group = without.slice(i, i + 3);
    const gap = 30;
    const w = (W - 2 * M - 2 * gap) / 3;
    for (const [j, f] of group.entries()) {
      const x = M + j * (w + gap);
      if (j) d.doc.moveTo(x - gap / 2, 44).lineTo(x - gap / 2, H - 50).lineWidth(0.7).stroke(LINE);
      block(f, x, 44, w, H - 44 - 44, false);
    }
  }
}

function plan(d: Deck, r: Report): void {
  if (!r.plan.length) return;
  d.start();
  const top = d.title('The honest plan', 'Your own site changes today. Search engines and AI tools take days to weeks to notice. Nobody can promise rankings: we measure, so you can see what really moved.');
  const groups = [['today', 'Today'], ['this week', 'This week'], ['this month', 'This month']] as const;
  const colW = (W - 2 * M - 2 * 16) / 3;
  for (const [i, [key, label]] of groups.entries()) {
    const x = M + i * (colW + 16);
    const steps = r.plan.filter((p) => p.when === key);
    const inverted = i === 0;
    d.card(x, top, colW, H - top - 40, inverted ? { fill: SAGE } : {});
    const wasTinted = d.tinted;
    d.tinted = inverted;
    d.text(label, x + 16, top + 14, { size: 19, weight: 'bold', width: colW - 32, height: 24 });
    let y = top + 48;
    for (const s of steps) {
      const h = d.measure(s.what, { size: 12, weight: 'medium', width: colW - 32, lineGap: 1.5 });
      if (y + h > H - 40 - 24) break;
      d.text(s.what, x + 16, y, { size: 12, weight: 'medium', width: colW - 32, height: h + 2, lineGap: 1.5 });
      y += h + 4;
      d.text(s.who === 'agent' ? 'Your AI can do it' : 'Needs you', x + 16, y, { size: 9.5, color: d.muted, width: colW - 32, height: 12 });
      y += 20;
    }
    d.tinted = wasTinted;
  }
}

function everything(d: Deck, r: Report): void {
  const order: Status[] = ['fail', 'warn', 'pass', 'info', 'unknown'];
  const checks = [...r.checks].sort((a, b) => order.indexOf(a.status) - order.indexOf(b.status));
  const perPage = 66;
  const pages = Math.ceil(checks.length / perPage);
  for (let p = 0; p < pages; p++) {
    d.start();
    const top = d.title(p === 0 ? `All ${checks.length} checks` : 'All checks, continued');
    const slice = checks.slice(p * perPage, (p + 1) * perPage);
    const cols = 3;
    const perCol = Math.ceil(perPage / cols);
    const colW = (W - 2 * M - 2 * 14) / cols;
    const rowH = (H - top - 40) / perCol;
    for (const [i, c] of slice.entries()) {
      const col = Math.floor(i / perCol);
      const row = i % perCol;
      const x = M + col * (colW + 14);
      const y = top + row * rowH;
      d.mark(x + 4.5, y + 5.5, c.status, 4.5);
      d.text(c.title, x + 14, y, { size: 8.8, width: colW - 14, height: rowH - 1 });
    }
  }
}

function closing(d: Deck, r: Report): void {
  d.start({ tinted: true });
  d.text('What we couldn\'t measure', M, 44, { size: 24, weight: 'bold', width: 500, height: 30 });
  let y = 84;
  for (const l of r.limits.slice(0, 6)) {
    const h = d.measure(l, { size: 11, width: 470, lineGap: 2 });
    if (y + h > H - 150) break;
    d.mark(M + 5, y + 7, 'unknown', 5);
    d.text(l, M + 18, y, { size: 11, color: ON_SAGE_MUTED, width: 470, height: h + 2, lineGap: 2 });
    y += h + 10;
  }
  if (r.agentTasks.length) {
    d.text(`${r.agentTasks.length} searches for your AI agent to finish`, M, y + 8, { size: 13, weight: 'semibold', width: 470, height: 18 });
    d.text('They are listed in the Markdown copy of this report. Agents with web search can do them, then feed the results back in.', M, y + 28, { size: 11, color: ON_SAGE_MUTED, width: 470, height: 32, lineGap: 2 });
  }
  const x = 580;
  const w = W - M - x;
  const panelH = 342;
  const panelY = (H - 30 - panelH) / 2;
  d.card(x, panelY, w, panelH, { fill: PAPER, r: 16 });
  const wasTinted = d.tinted;
  d.tinted = false;
  d.text('Now watch it work', x + 20, panelY + 20, { size: 21, weight: 'bold', width: w - 40, height: 28 });
  d.text('Connect this test to your dashboard. Your agent\'s work, your redeploys, your new visitors and your before and after, all live.', x + 20, panelY + 52, { size: 12, color: MUTED, width: w - 40, height: 62, lineGap: 2 });
  let cy = panelY + 118;
  for (const c of ['npx ranktape connect', 'npx ranktape publish', 'npx ranktape compare']) {
    d.card(x + 20, cy, w - 40, 30, { fill: SAGE, r: 8 });
    d.text(c, x + 32, cy + 9.5, { size: 11, weight: 'mono', color: INK, width: w - 64, height: 14 });
    cy += 35;
  }
  d.text('Your AI agent can do all this for you. Tell it:', x + 20, cy + 6, { size: 11, weight: 'medium', width: w - 40, height: 16 });
  d.text('"Run npx ranktape skill install, then grow this site. Keep my design, and work on a local branch."', x + 20, cy + 24, { size: 12, color: MUTED, width: w - 40, height: 56, lineGap: 2 });
  d.tinted = wasTinted;
  logo(d, H - 90);
  d.text('Open source test. Analytics and growth in one place.', M, H - 58, { size: 11, color: ON_SAGE_MUTED, width: 480, height: 16 });
}

function save(d: Deck, path: string): Promise<void> {
  return new Promise((resolve, reject) => {
    const out = createWriteStream(path);
    out.on('finish', resolve);
    out.on('error', reject);
    d.doc.pipe(out);
    d.doc.end();
  });
}

export interface PdfOptions {
  /** a screenshot of the home page */
  screenshot?: string;
}

/** Write the report as a PDF. */
export async function renderPdf(report: Report, path: string, opts: PdfOptions = {}): Promise<void> {
  Maker ??= await findMaker();
  const host = report.host.replace(/^www\./, '');
  const deck = new Deck(`${host}: site test`, `${host}  ·  RankTape test  ·  ${dateLabel(report.finishedAt)}  ·  Measured, not estimated. Rankings and traffic are not promised.`);
  cover(deck, report);
  sixAnswers(deck, report);
  fixFirst(deck, report);
  strangerView(deck, report, opts.screenshot);
  plainWords(deck, report);
  yourName(deck, report);
  peopleSearch(deck, report);
  themAndYou(deck, report);
  readByAi(deck, report);
  foundWall(deck, report);
  routesAndWords(deck, report);
  fixDetails(deck, report);
  plan(deck, report);
  everything(deck, report);
  closing(deck, report);
  await save(deck, path);
}

/** Before and after, on one page, plus the list of what changed. */
export async function renderComparePdf(cmp: Comparison, before: Report, after: Report, path: string): Promise<void> {
  Maker ??= await findMaker();
  const host = after.host.replace(/^www\./, '');
  const d = new Deck(`${host}: before and after`, `${host}  ·  RankTape before and after  ·  ${dateLabel(cmp.from.at)} to ${dateLabel(cmp.to.at)}`);
  d.start({ tinted: true });
  d.fit(`${host}, before and after`, M, 36, { size: 34, min: 22, weight: 'bold', width: W - 2 * M, height: 44 });
  d.ring(M + 110, 215, 95, cmp.from.score, { size: 62, width: 12, on: ON_SAGE_MUTED, track: ON_SAGE_LINE });
  d.text(dateLabel(cmp.from.at), M + 15, 325, { size: 12, color: ON_SAGE_MUTED, width: 190, height: 16, align: 'center' });
  d.ring(M + 370, 215, 95, cmp.to.score, { size: 62, width: 12, on: INK, track: ON_SAGE_LINE });
  d.text(dateLabel(cmp.to.at), M + 275, 325, { size: 12, color: ON_SAGE_MUTED, width: 190, height: 16, align: 'center' });
  const sign = cmp.scoreDelta > 0 ? '+' : '';
  d.text(`${sign}${cmp.scoreDelta}`, M + 205, 201, { size: 22, weight: 'black', width: 70, height: 28, align: 'center' });
  d.text(cmp.note, M, 360, { size: 13, color: ON_SAGE_MUTED, width: 500, height: 70, lineGap: 2 });
  const x = 600;
  const w = W - M - x;
  let y = 96;
  for (const s of cmp.sections) {
    d.text(SECTIONS[s.id].title, x, y, { size: 14, weight: 'semibold', width: 90, height: 18 });
    d.text(`${s.from ?? '–'} → ${s.to ?? '–'}`, x + 92, y, { size: 14, color: ON_SAGE_MUTED, width: 90, height: 18 });
    const delta = s.delta ?? 0;
    d.text(s.delta === null || delta === 0 ? '=' : `${delta > 0 ? '+' : ''}${delta}`, x + 186, y, { size: 14, weight: 'bold', width: w - 186, height: 18, align: 'right', color: delta < 0 ? RED_INK : INK });
    y += 30;
  }
  y += 10;
  const stat = (label: string, n: number) => {
    d.text(String(n), x, y, { size: 20, weight: 'black', width: 54, height: 24 });
    d.text(label, x + 54, y + 5, { size: 12, color: ON_SAGE_MUTED, width: w - 54, height: 16 });
    y += 30;
  };
  stat('problems fixed', cmp.fixed.length);
  stat('got worse', cmp.worse.length);
  stat('new pages for real searches', cmp.pagesAdded.length);

  const lists: Array<[string, Check['status'], string[]]> = [
    ['Fixed', 'pass', cmp.fixed.map((c) => c.title)],
    ['Got worse', 'fail', cmp.worse.map((c) => c.title)],
    ['New pages for real searches', 'pass', cmp.pagesAdded.map((p) => `${p.keyword} → ${p.page}`)],
    ['Spellings that now reach you', 'pass', cmp.spellingsWon],
    ['Spellings you lost', 'fail', cmp.spellingsLost],
    ['Rankings that moved', 'info', cmp.rankChanges.map((r) => `${r.query}: ${r.from ?? 'not listed'} → ${r.to ?? 'not listed'}`)],
  ];
  const filled = lists.filter(([, , items]) => items.length);
  if (filled.length) {
    d.start();
    const top = d.title('What changed');
    const colW = (W - 2 * M - 24) / 2;
    let col = 0;
    let cy = top;
    for (const [label, status, items] of filled) {
      const need = 24 + Math.min(items.length, 10) * 21;
      if (cy + need > H - 40 && col === 0) {
        col = 1;
        cy = top;
      }
      const lx = M + col * (colW + 24);
      d.text(label, lx, cy, { size: 15, weight: 'bold', width: colW, height: 20 });
      cy += 24;
      for (const item of items.slice(0, 10)) {
        d.mark(lx + 6, cy + 7, status, 5.5);
        d.text(item, lx + 20, cy, { size: 11, width: colW - 20, height: 18 });
        cy += 21;
      }
      cy += 10;
    }
  }
  void before;
  await save(d, path);
}

export function fontsAvailable(): boolean {
  try {
    return readFileSync(join(fontsDir(), FONT_FILES.regular)).length > 0;
  } catch (e) {
    tell('[pdf] finding the fonts', FONT_FILES.regular, e);
    return false;
  }
}
