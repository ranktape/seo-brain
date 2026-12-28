import { existsSync, readFileSync } from 'node:fs';
import { join } from 'node:path';
import { planInstall } from './install';
import { detectPayments, findCheckoutCode, findKey, keychainItemFor, keyRefFor, projectEnv } from './payments';
import { bareDomain } from './project';
import { planReads } from './reads';
import { tell } from '@ranktape/engine';

/**
 * What `ranktape setup` would do in this folder, worked out before signing in. The owner sees it on the approval
 * screen and chooses what their AI may do, once, instead of being asked again at every step.
 */
export interface ProjectScan {
  framework?: string;
  /** pages the tag would go into */
  pages?: number;
  /** pages that already have it */
  already?: number;
  /** pages left alone on purpose: sealed by their security header */
  sealed?: number;
  /** files with a security header that has to let RankTape through */
  csp?: string[];
  payments?: Array<{ id: string; key: boolean; checkout?: string }>;
  /** how this project deploys, when it says so */
  deploy?: string;
  manual?: boolean;
  /** the small file that would show AI reads ("middleware.js"), "already" when it's there; missing where the host can't */
  reads?: string;
  /** what the AI asked for: it can suggest, the owner decides */
  ask?: Partial<Record<'tag' | 'csp' | 'payments' | 'sale' | 'deploy' | 'reads', boolean>>;
}

/** Reads the project, changes nothing. `src` is where the tag will load from (it decides which address the security header needs). */
export function scanProject(cwd: string, src: string, domain = 'example.com'): ProjectScan {
  const scan: ProjectScan = {};
  try {
    const plan = planInstall(cwd, { src, site: domain }, { policies: true });
    const tags = plan.changes.filter((c) => c.what.includes('tag'));
    scan.framework = plan.framework;
    scan.pages = tags.length;
    scan.already = plan.already.length;
    scan.sealed = plan.left_out?.length ?? 0;
    scan.csp = [...new Set(plan.changes.filter((c) => !c.what.includes('tag')).map((c) => c.file))].slice(0, 10);
    scan.manual = Boolean(plan.manual);
  } catch (e) {
    // A project we can't read: the owner still gets the choices, just without the details.
    tell('[setup] reading the project', cwd, e);
  }
  const env = { ...projectEnv(cwd), ...process.env };
  scan.payments = detectPayments(cwd, env)
    .slice(0, 10)
    .map((id) => ({ id, key: Boolean(findKey(id, env) || keyRefFor(cwd, id) || keychainItemFor(cwd, id)), checkout: findCheckoutCode(cwd, id, 1)[0]?.file }));
  scan.deploy = findDeployCommand(cwd);
  try {
    const reads = planReads(cwd, { server: new URL(src).origin, domain });
    scan.reads = reads.already ? 'already' : reads.file && reads.content ? reads.file : undefined;
  } catch (e) {
    // No file to offer: the switch isn't shown.
    tell('[setup] finding where AI reads can be reported', cwd, e);
  }
  return scan;
}

// ---- how this project deploys -------------------------------------------------------------------------

/** Commands that deploy something, as people write them in their docs. */
const RUNNER = /^(node|npm|pnpm|yarn|bun|bunx|npx|deno|vercel|netlify|wrangler|fly|flyctl|firebase|make|bash|sh|\.\/)\b/;
const DEPLOYS = /deploy|vercel|netlify|wrangler|\bfly\b|flyctl|firebase|release|publish|--prod/i;
const DOCS = ['CLAUDE.md', 'AGENTS.md', 'README.md', 'DEPLOY.md', 'DEPLOYING.md', 'docs/DEPLOY.md', 'docs/deploy.md', 'docs/RELEASING.md', 'CONTRIBUTING.md', '.github/copilot-instructions.md', '.cursorrules'];

function readText(file: string, max = 400_000): string | null {
  try {
    const t = readFileSync(file, 'utf8');
    return t.length > max ? t.slice(0, max) : t;
  } catch (e) {
    tell('[setup] reading a file', file, e);
    return null;
  }
}

function packageManager(cwd: string): string {
  if (existsSync(join(cwd, 'bun.lockb')) || existsSync(join(cwd, 'bun.lock'))) return 'bun run';
  if (existsSync(join(cwd, 'pnpm-lock.yaml'))) return 'pnpm run';
  if (existsSync(join(cwd, 'yarn.lock'))) return 'yarn';
  return 'npm run';
}

/**
 * The way this project deploys, if it says so: a "deploy" script, a line in the docs its own AI follows
 * ("deploy with `node scripts/deploy.js`"), or a deploy script in scripts/. Nothing is guessed beyond that,
 * and the owner sees the exact command before anything may run it.
 */
export function findDeployCommand(cwd: string): string | undefined {
  const pkg = readText(join(cwd, 'package.json'));
  if (pkg) {
    try {
      const scripts = (JSON.parse(pkg) as { scripts?: Record<string, string> }).scripts ?? {};
      if (scripts.deploy) return `${packageManager(cwd)} deploy`;
    } catch {
      /* not valid JSON: look elsewhere */
    }
  }
  for (const name of DOCS) {
    const text = readText(join(cwd, name));
    if (!text) continue;
    for (const m of text.matchAll(/deploy[^\n`]{0,60}`([^`\n]{3,120})`/gi)) {
      const cmd = m[1]!.trim();
      if (RUNNER.test(cmd) && DEPLOYS.test(cmd) && !/[;&|<>$`]/.test(cmd.replace(/&&/g, ''))) return cmd;
    }
  }
  for (const [file, run] of [
    ['scripts/deploy.js', 'node'],
    ['scripts/deploy.mjs', 'node'],
    ['scripts/deploy.ts', 'bun'],
    ['scripts/deploy.sh', 'bash'],
    ['deploy.sh', 'bash'],
  ] as const) {
    if (existsSync(join(cwd, file))) return `${run} ${file}`;
  }
  return undefined;
}

// ---- which website this is ----------------------------------------------------------------------------

const NOT_A_SITE = /^(localhost|127\.|0\.0\.0\.0|example\.(com|org)|.*\.local$|.*\.test$|.*\.example$)/;

function clean(raw: string | undefined | null): string | undefined {
  if (!raw) return undefined;
  const d = bareDomain(raw);
  return /^[a-z0-9-]+(\.[a-z0-9-]+)*\.[a-z]{2,}$/.test(d) && !NOT_A_SITE.test(d) ? d : undefined;
}

/**
 * Which website this folder is, from what the project already says: a CNAME file, the homepage in package.json,
 * the site address in its config or .env, or the canonical address in its home page. Undefined when it doesn't
 * say; then the owner picks it on the approval screen.
 */
export function guessDomain(cwd: string): string | undefined {
  for (const f of ['CNAME', 'public/CNAME', 'static/CNAME', 'site/CNAME', 'docs/CNAME']) {
    const d = clean(readText(join(cwd, f))?.trim().split('\n')[0]);
    if (d) return d;
  }
  const pkg = readText(join(cwd, 'package.json'));
  if (pkg) {
    try {
      const d = clean((JSON.parse(pkg) as { homepage?: string }).homepage);
      if (d) return d;
    } catch {
      /* ignore */
    }
  }
  const env = projectEnv(cwd);
  for (const k of ['NEXT_PUBLIC_SITE_URL', 'PUBLIC_SITE_URL', 'SITE_URL', 'VITE_SITE_URL', 'NUXT_PUBLIC_SITE_URL', 'PUBLIC_URL', 'NEXT_PUBLIC_URL', 'WEBSITE_URL']) {
    const d = clean(env[k]);
    if (d) return d;
  }
  for (const f of ['astro.config.mjs', 'astro.config.ts', 'astro.config.js', 'docusaurus.config.js', 'docusaurus.config.ts', 'next-sitemap.config.js', 'hugo.toml', 'config.toml', '_config.yml', 'svelte.config.js', 'nuxt.config.ts']) {
    const text = readText(join(cwd, f), 100_000);
    const m = text?.match(/\b(?:site|siteUrl|url|baseURL|baseUrl)\s*[:=]\s*['"]?(https?:\/\/[^'"\s,]+)/);
    const d = clean(m?.[1]);
    if (d) return d;
  }
  for (const f of ['index.html', 'public/index.html', 'site/index.html', 'src/index.html', 'static/index.html', 'public/robots.txt', 'site/robots.txt', 'static/robots.txt', 'robots.txt']) {
    const text = readText(join(cwd, f), 200_000);
    if (!text) continue;
    const m =
      text.match(/<link[^>]+rel=["']canonical["'][^>]+href=["'](https?:\/\/[^"']+)/i) ??
      text.match(/<meta[^>]+property=["']og:url["'][^>]+content=["'](https?:\/\/[^"']+)/i) ??
      text.match(/^Sitemap:\s*(https?:\/\/\S+)/im);
    const d = clean(m?.[1]);
    if (d) return d;
  }
  return undefined;
}
