import { execFileSync } from 'node:child_process';
import { existsSync, readdirSync, readFileSync, statSync, writeFileSync } from 'node:fs';
import { join, relative } from 'node:path';
import { tell } from '@ranktape/engine';
import { defaultFetcher, extractTheme, guardFiles, type Theme } from '@ranktape/engine';
import { ensureState, readProject, stateDir } from '../project';
import { bold, CliError, dim, flag, green, has, red, say, yellow, type Args } from '../ui';

const SKIP_DIRS = new Set(['node_modules', '.git', '.next', '.nuxt', '.svelte-kit', '.astro', 'dist', 'build', 'out', 'coverage', '.ranktape', '.turbo', '.vercel', '.cache', 'vendor']);
const STYLE = /\.(css|scss|sass|less|pcss)$/i;
const MARKUP = /\.(html?|tsx|jsx|vue|svelte|astro|liquid|mdx|md)$/i;

function walk(dir: string, pick: RegExp, out: string[] = [], depth = 0): string[] {
  if (depth > 7 || out.length > 400) return out;
  for (const name of readdirSync(dir)) {
    if (SKIP_DIRS.has(name) || name.startsWith('.')) continue;
    const full = join(dir, name);
    const st = statSync(full);
    if (st.isDirectory()) walk(full, pick, out, depth + 1);
    else if (pick.test(name) && st.size < 800_000) out.push(full);
  }
  return out;
}

async function themeFromUrl(input: string): Promise<Theme> {
  const url = /^https?:\/\//.test(input) ? input : `https://${input}`;
  const page = await defaultFetcher(url);
  if (page.status !== 200) throw new CliError(`${url} answered ${page.status || page.error}.`);
  const css: string[] = [];
  const links = [...page.text.matchAll(/<link\b[^>]*rel=["']?stylesheet["']?[^>]*>/gi)].map((m) => /href=["']([^"']+)/i.exec(m[0])?.[1]).filter((x): x is string => Boolean(x));
  for (const href of links.slice(0, 8)) {
    const res = await defaultFetcher(new URL(href, page.url).toString(), { maxBytes: 3_000_000 });
    if (res.status === 200) css.push(res.text);
  }
  return extractTheme({ css, html: page.text, source: url });
}

function themeFromFolder(dir: string): Theme {
  const css = walk(dir, STYLE).map((f) => readFileSync(f, 'utf8'));
  for (const name of ['tailwind.config.js', 'tailwind.config.ts', 'tailwind.config.mjs', 'tailwind.config.cjs']) {
    if (existsSync(join(dir, name))) css.push(readFileSync(join(dir, name), 'utf8'));
  }
  const markup = walk(dir, /\.(html?|tsx|jsx|vue|svelte|astro|liquid)$/i).slice(0, 80).map((f) => readFileSync(f, 'utf8'));
  return extractTheme({ css, html: markup.join('\n'), source: dir });
}

/** Write down the design you already have, so new pages can match it exactly. */
export async function themeCommand(a: Args): Promise<void> {
  const target = a._[0] ?? flag(a, 'url') ?? (existsSync('package.json') || existsSync('index.html') ? '.' : readProject().url);
  if (!target) throw new CliError('Usage: ranktape theme [folder or address]');
  const isDir = existsSync(target) && statSync(target).isDirectory();
  const theme = isDir ? themeFromFolder(target) : await themeFromUrl(target);
  ensureState();
  const file = join(stateDir(), 'theme.json');
  writeFileSync(file, `${JSON.stringify(theme, null, 2)}\n`);
  if (has(a, 'json')) return void say(JSON.stringify(theme));
  say(`${bold('Your design')}  ${dim(`read from ${theme.source}`)}`);
  say(`  Colors     ${theme.colors.slice(0, 10).map((c) => c.value).join('  ') || dim('none found')}`);
  say(`  Fonts      ${theme.fonts.join(', ') || dim('none found')}`);
  say(`  Sizes      ${theme.fontSizes.slice(0, 8).join(', ') || dim('none found')}`);
  say(`  Corners    ${theme.radii.slice(0, 5).join(', ') || dim('none found')}`);
  say(`  Variables  ${Object.keys(theme.variables).length}`);
  if (theme.buttonClasses[0]) say(`  Buttons    ${theme.buttonClasses[0]}`);
  say();
  say(`Saved to ${relative(process.cwd(), file)}. New pages should use only these. \`ranktape guard\` checks that they do.`);
}

function changedFiles(): string[] {
  try {
    const out = execFileSync('git', ['status', '--porcelain', '--untracked-files=all'], { encoding: 'utf8', stdio: ['ignore', 'pipe', 'ignore'] });
    return out.split('\n').filter(Boolean).filter((l) => !l.startsWith(' D') && !l.startsWith('D ')).map((l) => l.slice(3).trim().replace(/^"|"$/g, '').replace(/^.* -> /, ''));
  } catch (e) {
    tell('[design] listing changed files with git', process.cwd(), e);
    return [];
  }
}

/** The gate before a page reaches you: your design only, no machine-made tells, no made-up proof. */
export function guardCommand(a: Args): void {
  const given = a._.length ? a._.flatMap((p) => (existsSync(p) && statSync(p).isDirectory() ? walk(p, /\.(css|scss|html?|tsx|jsx|vue|svelte|astro|liquid|mdx|md)$/i) : [p])) : changedFiles();
  const files = given.filter((f) => existsSync(f) && (STYLE.test(f) || MARKUP.test(f)) && !/(^|\/)(ranktape\.json|CHANGELOG|README)/i.test(f));
  if (!files.length) {
    if (has(a, 'json')) return void say(JSON.stringify({ ok: true, files: 0, issues: [] }));
    return void say('No changed pages to check. Pass a file or folder: ranktape guard src/pages/pricing.tsx');
  }
  const themeFile = join(stateDir(), 'theme.json');
  const theme = existsSync(themeFile) ? (JSON.parse(readFileSync(themeFile, 'utf8')) as Theme) : null;
  const result = guardFiles(files.map((path) => ({ path, text: readFileSync(path, 'utf8') })), theme);
  if (has(a, 'json')) {
    say(JSON.stringify(result));
  } else {
    if (!theme) say(yellow('No design on file yet, so colors and fonts were not checked. Run `ranktape theme` first.'));
    for (const i of result.issues) {
      say(`${i.severity === 'fail' ? red('✗') : yellow('!')} ${i.file}:${i.line}  ${bold(i.found)}`);
      say(`  ${dim(i.why)}`);
    }
    say();
    say(result.ok ? green(`Passed: ${result.files} files${result.issues.length ? `, ${result.issues.length} things to look at` : ''}.`) : red(`Failed: fix the ✗ items. Checked ${result.files} files.`));
  }
  if (!result.ok) process.exitCode = 1;
}
