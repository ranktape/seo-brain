import { AI_TELLS, EMPTY_WORDS } from './text';
import { normalizeColor, type Theme } from './theme';

/**
 * The gate a new page must pass before you see it. It catches the marks of machine-made pages,
 * and design that isn't yours. It's a code check, so an AI agent can't talk its way past it.
 */
export interface GuardIssue {
  kind: 'color' | 'font' | 'look' | 'words' | 'fake' | 'placeholder';
  severity: 'fail' | 'warn';
  file: string;
  line: number;
  found: string;
  why: string;
}

export interface GuardReport {
  ok: boolean;
  files: number;
  issues: GuardIssue[];
}

const COLOR = /#(?:[0-9a-f]{3,4}|[0-9a-f]{6}|[0-9a-f]{8})\b|(?:rgba?|hsla?)\([^)]{3,60}\)/gi;
const SAFE = new Set(['#000', '#000000', '#fff', '#ffffff', 'transparent', 'currentcolor']);

const LOOKS: Array<{ re: RegExp; found: string; why: string; themeUnless?: RegExp }> = [
  { re: /\b(?:from|via|to)-(?:purple|violet|indigo|fuchsia|pink)-\d{3}\b/, found: 'purple gradient', why: 'The purple-to-pink gradient is the best-known sign of an AI-built page.', themeUnless: /gradient/i },
  { re: /\bbg-clip-text\b|background-clip:\s*text/, found: 'gradient text', why: 'Rainbow headline text is another common mark of an AI-built page. Use it only if your site already does.', themeUnless: /background-clip:\s*text/i },
  { re: /\bbackdrop-blur\b.*\bbg-white\/\d+/, found: 'glass card', why: 'Frosted cards are a default of AI-built pages. Use only if your site already has them.', themeUnless: /backdrop-filter/i },
  { re: /[\u{1F300}-\u{1FAFF}\u{2600}-\u{27BF}]\s*<\/h[1-3]>|<h[1-3][^>]*>\s*[\u{1F300}-\u{1FAFF}\u{2600}-\u{27BF}]/u, found: 'emoji in a heading', why: 'Emoji headings read as machine-made, unless that\'s already your style.' },
];

const FAKE: Array<{ re: RegExp; found: string; why: string }> = [
  { re: /\b(john|jane) (doe|smith)\b|\backme\b|(?<!\b(?:e\.g|eg|example|instance|such as|like)\b\.?(?:[^.<>\n]|\.(?=\w)){0,40})\bexample\.com\b|\bfoo@|\byourcompany\b/i, found: 'made-up name', why: 'A placeholder person or company. Use real ones or none at all.' },
  { re: /\b(?:lorem ipsum|dolor sit amet)\b/i, found: 'lorem ipsum', why: 'Placeholder text.' },
  { re: /\b(?:trusted by|loved by|used by|join)\s+(?:over\s+)?\d[\d,.]*\s?[km+]?\b/i, found: 'a number of customers', why: 'If this number is not true, take it out. Show it to the owner to confirm.' },
  { re: /\b\d(?:\.\d)?\s?(?:\/\s?5|out of 5|stars?)\b/i, found: 'a star rating', why: 'If this rating is not real and sourced, take it out. Show it to the owner to confirm.' },
  { re: /\bguaranteed?\b[^.\n]{0,40}\b(rank|ranking|traffic|first page|#1|top)\b|\b(rank|traffic)\b[^.\n]{0,40}\bguaranteed?\b/i, found: 'guaranteed ranking', why: 'Nobody can guarantee this. Google warns people about anyone who claims to.' },
  { re: /\bonly \d+ (?:left|spots?|seats?)\b|\boffer ends (?:today|soon|tonight)\b/i, found: 'false urgency', why: 'Only use this if it is literally true.' },
];

const PLACEHOLDER = /(?:via\.placeholder\.com|placehold\.co|placekitten|picsum\.photos|source\.unsplash\.com|images\.unsplash\.com|pravatar\.cc|randomuser\.me|\[your [a-z ]+\])/i;
/** In capitals only: a todo app has every right to its name. */
const UNFINISHED = /\b(?:TODO|FIXME)\b(?!`?\s+(?:comments?|lists?|apps?|items?)\b)/;

export function guardText(file: string, text: string, theme: Theme | null): GuardIssue[] {
  const issues: GuardIssue[] = [];
  const isStyleOrMarkup = /\.(css|scss|html?|tsx|jsx|vue|svelte|astro|liquid|mdx)$/i.test(file);
  const known = new Set((theme?.colors ?? []).map((c) => c.value));
  const vars = Object.values(theme?.variables ?? {}).map((v) => normalizeColor(v));
  for (const v of vars) known.add(v);
  const themeFonts = (theme?.fonts ?? []).map((f) => f.toLowerCase());
  const css = Object.values(theme?.variables ?? {}).join(' ');
  const lines = text.split('\n');
  const reported = new Set<string>();
  const report = (issue: GuardIssue) => {
    const key = `${issue.kind}:${issue.found}`;
    if (reported.has(key)) return;
    reported.add(key);
    issues.push(issue);
  };

  for (const [i, line] of lines.entries()) {
    const n = i + 1;
    if (isStyleOrMarkup && theme) {
      for (const m of line.match(COLOR) ?? []) {
        const c = normalizeColor(m);
        if (!SAFE.has(c) && !known.has(c)) report({ kind: 'color', severity: 'warn', file, line: n, found: c, why: 'This color isn\'t on your site. Use one of your existing colors, or your CSS variables.' });
      }
      const font = /font-family\s*:\s*['"]?([^;,'"}]+)/i.exec(line)?.[1]?.trim();
      if (font && !font.startsWith('var(') && !/^(inherit|sans-serif|serif|monospace|system-ui)$/i.test(font) && !themeFonts.includes(font.toLowerCase())) {
        report({ kind: 'font', severity: 'fail', file, line: n, found: font, why: `Your site uses ${themeFonts.slice(0, 3).join(', ') || 'other fonts'}. A new font makes the page look like it came from somewhere else.` });
      }
    }
    if (isStyleOrMarkup) {
      for (const look of LOOKS) {
        if (look.re.test(line) && !(look.themeUnless && look.themeUnless.test(css))) report({ kind: 'look', severity: 'fail', file, line: n, found: look.found, why: look.why });
      }
    }
    for (const f of FAKE) {
      if (f.re.test(line)) report({ kind: 'fake', severity: f.found === 'a number of customers' || f.found === 'a star rating' ? 'warn' : 'fail', file, line: n, found: f.found, why: f.why });
    }
    const unfinished = UNFINISHED.exec(line)?.[0];
    if (unfinished) report({ kind: 'placeholder', severity: 'fail', file, line: n, found: unfinished, why: 'A note to yourself that visitors would read. Write what belongs there, or take it out.' });
    const placeholder = PLACEHOLDER.exec(line)?.[0];
    if (placeholder) report({ kind: 'placeholder', severity: 'fail', file, line: n, found: placeholder, why: 'Use real screenshots and photos, or none. Stock and placeholder images are easy to spot.' });
    const lower = line.toLowerCase();
    for (const w of AI_TELLS) {
      if (lower.includes(w)) report({ kind: 'words', severity: 'fail', file, line: n, found: w, why: 'A phrase people now read as AI writing. Say it the way you\'d say it to a customer.' });
    }
    for (const w of EMPTY_WORDS) {
      if (lower.includes(w)) report({ kind: 'words', severity: 'warn', file, line: n, found: w, why: 'It sounds nice and says nothing. Say what actually happens.' });
    }
  }
  return issues;
}

export function guardFiles(files: Array<{ path: string; text: string }>, theme: Theme | null): GuardReport {
  const issues = files.flatMap((f) => guardText(f.path, f.text, theme));
  return { ok: !issues.some((i) => i.severity === 'fail'), files: files.length, issues };
}
