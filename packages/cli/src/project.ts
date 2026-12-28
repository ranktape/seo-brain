import { chmodSync, existsSync, mkdirSync, readdirSync, readFileSync, statSync, writeFileSync } from 'node:fs';
import { homedir } from 'node:os';
import { dirname, join } from 'node:path';
import { fileURLToPath } from 'node:url';
import type { Report, SearchResult, SiteContext } from '@ranktape/engine';
import { CliError } from './ui';

/** ranktape.json: what you tell the test about yourself. It belongs in your repo. */
export interface ProjectFile extends SiteContext {
  url?: string;
  localUrl?: string;
  /** pages that must stay free of the tag, like "site/qr.html" */
  skip?: string[];
}

const cwd = () => process.cwd();

/** A setting from the environment. RankTape used to be called OmHuman, and a build server set up then still says so. */
export const fromEnv = (name: string): string | undefined => process.env[`RANKTAPE_${name}`] ?? process.env[`OMHUMAN_${name}`];

/** Our file or folder, under the name it already has: one made before the rename keeps its name, and what is in it. */
const kept = (dir: string, name: string, before: string): string => (!existsSync(join(dir, name)) && existsSync(join(dir, before)) ? join(dir, before) : join(dir, name));

export const stateDir = () => kept(cwd(), '.ranktape', '.omhuman');
export const projectFile = (dir = cwd()) => kept(dir, 'ranktape.json', 'omhuman.json');
export const reportsDir = () => join(stateDir(), 'reports');

/** Our working folder keeps itself out of git, so we never have to touch your .gitignore. */
export function ensureState(): void {
  mkdirSync(reportsDir(), { recursive: true });
  const ignore = join(stateDir(), '.gitignore');
  if (!existsSync(ignore)) writeFileSync(ignore, '*\n');
}

export function readProject(): ProjectFile {
  const file = projectFile();
  if (!existsSync(file)) return {};
  try {
    return JSON.parse(readFileSync(file, 'utf8')) as ProjectFile;
  } catch {
    throw new CliError('ranktape.json is not valid JSON. Fix it, or delete it and run `ranktape init`.');
  }
}

export function writeProject(p: ProjectFile): void {
  writeFileSync(projectFile(), `${JSON.stringify(p, null, 2)}\n`);
}

export function readFed(): Record<string, SearchResult[]> {
  const file = join(stateDir(), 'search.json');
  if (!existsSync(file)) return {};
  try {
    return JSON.parse(readFileSync(file, 'utf8')) as Record<string, SearchResult[]>;
  } catch {
    return {};
  }
}

export function writeFed(data: Record<string, SearchResult[]>): void {
  ensureState();
  writeFileSync(join(stateDir(), 'search.json'), `${JSON.stringify(data, null, 2)}\n`);
}

export function reportFiles(host?: string): string[] {
  if (!existsSync(reportsDir())) return [];
  return readdirSync(reportsDir())
    .filter((f) => f.endsWith('.json') && (!host || f.startsWith(`${host}-`)))
    .map((f) => join(reportsDir(), f))
    .sort((a, b) => statSync(a).mtimeMs - statSync(b).mtimeMs);
}

export function readReport(path: string): Report {
  if (!existsSync(path)) throw new CliError(`No report at ${path}.`);
  try {
    return JSON.parse(readFileSync(path, 'utf8')) as Report;
  } catch {
    throw new CliError(`${path} is not a valid report.`);
  }
}

export function latestReport(): Report {
  const files = reportFiles();
  const last = files[files.length - 1];
  if (!last) throw new CliError(`No test yet in this folder. Run: ${cliLine()} test <your-site.com>`);
  return readReport(last);
}

// ---- connection to RankTape ---------------------------------------------------------------------

export interface SiteLink {
  id: string;
  domain: string;
  token: string;
  app: string;
}

interface GlobalConfig {
  sites: Record<string, SiteLink>;
}

export const homeDir = () => fromEnv('HOME') || kept(homedir(), '.ranktape', '.omhuman');
const configFile = () => join(homeDir(), 'config.json');

function readGlobal(): GlobalConfig {
  try {
    return { sites: {}, ...(JSON.parse(readFileSync(configFile(), 'utf8')) as Partial<GlobalConfig>) };
  } catch {
    return { sites: {} };
  }
}

export function saveLink(link: SiteLink): void {
  const c = readGlobal();
  c.sites[link.domain] = link;
  const file = configFile();
  mkdirSync(join(file, '..'), { recursive: true });
  writeFileSync(file, `${JSON.stringify(c, null, 2)}\n`, { mode: 0o600 });
  chmodSync(file, 0o600);
}

export function removeLink(domain: string): boolean {
  const c = readGlobal();
  if (!c.sites[domain]) return false;
  delete c.sites[domain];
  writeFileSync(configFile(), `${JSON.stringify(c, null, 2)}\n`, { mode: 0o600 });
  return true;
}

export const allLinks = (): SiteLink[] => Object.values(readGlobal().sites);

/** The server to name in advice when no site is linked here: the one this computer already uses, if any. */
export const knownApp = (): string => (fromEnv('URL') ? defaultApp() : (allLinks()[0]?.app ?? defaultApp()));

/** Runs one download. A versioned address never changes, so npm's saved copy is always right: no download per command. */
const npxRun = (url: string): string => `npx --yes ${/\/(?:ranktape|omhuman)-[a-f0-9]{6,40}\.tgz$/.test(url) ? '--prefer-offline ' : ''}${url}`;

const OURS = 'https://app.ranktape.com';
/** The build writes this into the copy that goes to npm (scripts/build.ts), so it still knows when it runs from somewhere else. */
const fromNpm = (): boolean => process.env.RANKTAPE_FROM_NPM === '1';

/**
 * The line that runs this CLI against a server, for advice we print. A copy from npm says its npm name. Any other copy
 * names the server it came from: a server of somebody's own has a version of its own, and hands it out itself.
 */
export const cliLine = (app: string = knownApp()): string => {
  const a = app.replace(/\/+$/, '');
  if (fromNpm() && a === OURS) return 'npx --yes ranktape';
  const mine = downloadedAs();
  return fromServer.get(a) ?? (mine && downloadedFrom() === a ? npxRun(mine) : `npx --yes ${a}/cli/ranktape.tgz`);
};

/** How to link this folder to a site, ready to run. */
export const connectLine = (app: string = knownApp()): string => {
  const a = app.replace(/\/+$/, '');
  const line = cliLine(a);
  return line.includes('.tgz') ? `${line} connect --app ${a}` : `${line} connect`;
};

// Each server says which download is its newest CLI (header X-RankTape-CLI). npx keeps whatever it once
// fetched from an address, so advice must name the newest address, or the AI keeps running an old copy.
const fromServer = new Map<string, string>();

export function rememberCli(app: string, res: Response | null): void {
  const line = res?.headers.get('x-ranktape-cli')?.trim();
  if (line && /^(npx|RANKTAPE_URL=)[\w ./:=@-]*$/.test(line) && line.length < 300) fromServer.set(app.replace(/\/+$/, ''), line);
}

/**
 * The server this copy came from. `npx --yes https://<server>/cli/ranktape-….tgz` records that address in
 * <npx cache>/<id>/package.json, next to node_modules/ranktape/dist/ranktape.js. Using it as the default means
 * a command without --app still signs in to the right server, never to an address we don't run.
 */
function npxSource(file: string): RegExpMatchArray | null {
  try {
    const pkg = JSON.parse(readFileSync(join(dirname(file), '..', '..', '..', 'package.json'), 'utf8')) as { dependencies?: Record<string, string> };
    return pkg.dependencies?.ranktape?.match(/^(https:\/\/[a-z0-9.-]+(?::\d+)?)\/cli\/(?:ranktape|omhuman)(?:-[a-f0-9]{6,40})?\.tgz$/i) ?? null;
  } catch {
    return null;
  }
}

export const downloadedFrom = (file: string = fileURLToPath(import.meta.url)): string => npxSource(file)?.[1] ?? '';

/** The exact address this copy was downloaded from, or ''. */
export const downloadedAs = (file: string = fileURLToPath(import.meta.url)): string => npxSource(file)?.[0] ?? '';

/**
 * The newest download, when this copy isn't it. npx keeps whatever it once fetched from an address, so an AI reusing an
 * old line from its notes would keep running an old CLI for ever.
 */
export function newerCopy(mine: string, newestLine: string | null | undefined): string | null {
  const newest = newestLine?.match(/https:\/\/[a-z0-9.-]+(?::\d+)?\/cli\/ranktape-[a-f0-9]{6,40}\.tgz/i)?.[0];
  if (!mine || !newest) return null;
  // The same copy under its old file name (a line saved before the rename) is the same copy.
  return newest === mine.replace('/cli/omhuman', '/cli/ranktape') ? null : newest;
}

export const defaultApp = (): string => (fromEnv('URL') || downloadedFrom() || OURS).replace(/\/+$/, '');

export const bareDomain = (raw: string): string => raw.trim().toLowerCase().replace(/^https?:\/\//, '').replace(/^www\./, '').replace(/[/:].*$/, '');

/** Which site are we working on? Environment first (for CI), then this project, then the only one you have. */
export function currentLink(siteHint?: string): SiteLink | null {
  const envToken = fromEnv('TOKEN');
  const envSite = fromEnv('SITE');
  if (envToken && envSite) return { id: envSite, domain: envSite, token: envToken, app: defaultApp() };
  const links = allLinks();
  const wanted = siteHint || readProject().url;
  if (wanted) {
    const d = bareDomain(wanted);
    const hit = links.find((l) => l.domain === d || l.id === wanted);
    if (hit) return hit;
  }
  return links.length === 1 ? links[0]! : null;
}
