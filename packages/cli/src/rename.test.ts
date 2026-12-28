import { afterEach, beforeEach, describe, expect, test } from 'bun:test';
import { existsSync, mkdirSync, mkdtempSync, readFileSync, realpathSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { dirname, join } from 'node:path';
import { followMove } from './api';
import { skillCommand } from './commands/setup';
import { allLinks, downloadedAs, downloadedFrom, fromEnv, homeDir, newerCopy, readProject, saveLink, stateDir, writeProject } from './project';
import { planReads } from './reads';

/** RankTape used to be OmHuman. What a project and a computer already have under that name keeps working. */
const from = process.cwd();
const env = { ...process.env };
let dir = '';
const put = (file: string, text: string) => {
  mkdirSync(dirname(join(dir, file)), { recursive: true });
  writeFileSync(join(dir, file), text);
};
const read = (file: string) => readFileSync(join(dir, file), 'utf8');

beforeEach(() => {
  dir = realpathSync(mkdtempSync(join(tmpdir(), 'renamed-')));
  process.chdir(dir);
  process.env.HOME = dir;
  delete process.env.RANKTAPE_HOME;
  // homedir() doesn't follow HOME here, and the links kept on the computer that runs the tests would get into the guides.
  process.env.OMHUMAN_HOME = join(dir, 'home');
});
afterEach(() => {
  process.chdir(from);
  for (const k of Object.keys(process.env)) if (!(k in env)) delete process.env[k];
  Object.assign(process.env, env);
});

describe('from before the rename', () => {
  test("the project's own file and folder are read and written where they are, never made twice", () => {
    put('omhuman.json', '{"brand":"Acme"}');
    put('.omhuman/run.json', '{}');
    expect(readProject()).toEqual({ brand: 'Acme' } as never);
    writeProject({ brand: 'Acme 2' } as never);
    expect(read('omhuman.json')).toContain('Acme 2');
    expect(existsSync(join(dir, 'ranktape.json'))).toBe(false);
    expect(stateDir()).toBe(join(dir, '.omhuman'));
  });

  test('a new project gets the new names', () => {
    writeProject({ brand: 'Acme' } as never);
    expect(existsSync(join(dir, 'ranktape.json'))).toBe(true);
    expect(stateDir()).toBe(join(dir, '.ranktape'));
  });

  test('a build server with the old settings still signs in', () => {
    process.env.OMHUMAN_TOKEN = 'old';
    expect(fromEnv('TOKEN')).toBe('old');
    process.env.RANKTAPE_TOKEN = 'new';
    expect(fromEnv('TOKEN')).toBe('new');
  });

  test("this computer's links follow the server to its new address", () => {
    process.env.OMHUMAN_HOME = join(dir, 'kept');
    expect(homeDir()).toBe(join(dir, 'kept'));
    const link = { id: 's1', domain: 'acme.example', token: 'omh_x', app: 'https://before.example' };
    saveLink(link as never);
    followMove(link as never, new Response('', { headers: { 'x-ranktape-app': 'http://not-safe.example' } }));
    expect(allLinks()[0]!.app).toBe('https://before.example');
    followMove(link as never, new Response(''));
    expect(allLinks()[0]!.app).toBe('https://before.example');
    followMove(link as never, new Response('', { headers: { 'x-ranktape-app': 'https://now.example' } }));
    expect([link.app, allLinks()[0]!.app]).toEqual(['https://now.example', 'https://now.example']);
  });

  test('a copy started from an old line knows its server, and the same copy is not fetched again', () => {
    const mine = 'https://now.example/cli/omhuman-0123abcd99.tgz';
    put('npx/package.json', JSON.stringify({ dependencies: { ranktape: mine } }));
    const file = join(dir, 'npx/node_modules/ranktape/dist/ranktape.js');
    expect([downloadedFrom(file), downloadedAs(file)]).toEqual(['https://now.example', mine]);
    expect(newerCopy(mine, 'npx --yes --prefer-offline https://now.example/cli/ranktape-0123abcd99.tgz')).toBeNull();
    expect(newerCopy(mine, 'npx --yes --prefer-offline https://now.example/cli/ranktape-aaaaaaaaaa.tgz')).toBe('https://now.example/cli/ranktape-aaaaaaaaaa.tgz');
  });

  test('the guides an AI reads are replaced, so it never follows two', () => {
    put('AGENTS.md', '# Mine\n\n<!-- omhuman:start -->\nold words\n<!-- omhuman:end -->\n\n## Also mine\n');
    put('.agents/skills/omhuman-grow/SKILL.md', 'old');
    put('.agents/skills/my-own/SKILL.md', 'mine');
    skillCommand({ _: ['install'], flags: { target: 'codex' }, target: 'codex' } as never);
    const text = read('AGENTS.md');
    expect(text).not.toMatch(/omhuman|old words/);
    expect(text.match(/ranktape:start/g)).toHaveLength(1);
    expect(text).toContain('# Mine');
    expect(text).toContain('## Also mine');
    expect(existsSync(join(dir, '.agents/skills/omhuman-grow'))).toBe(false);
    expect(existsSync(join(dir, '.agents/skills/my-own/SKILL.md'))).toBe(true);
    expect(existsSync(join(dir, '.agents/skills/ranktape-grow/SKILL.md'))).toBe(true);
  });

  test('the file that reports bot reads is updated in place: two would count every read twice', () => {
    put('netlify.toml', '');
    put('netlify/edge-functions/omhuman-reads.js', '// Added by OmHuman (omhuman reads): tells your dashboard\n');
    expect(planReads(dir, { server: 'https://now.example', domain: 'acme.example' } as never).file).toBe('netlify/edge-functions/omhuman-reads.js');
  });
});
