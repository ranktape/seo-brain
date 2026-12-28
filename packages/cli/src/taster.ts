import { spawn, spawnSync } from 'node:child_process';
import { mkdtempSync, readFileSync, rmSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { CliError, dim, note } from './ui';

/**
 * The AI that does the tasting is one you already have: Claude Code, Codex, Gemini CLI, Ollama or a key. Each question
 * is a new one with no memory, no tools and no files, from an empty folder, because what it reads was written by strangers.
 */
export interface Taster {
  id: string;
  /** for a sentence: "Claude picked" */
  name: string;
  ask(system: string, prompt: string): Promise<string>;
  /** its own web search, when it has one: the addresses people get for a question */
  search?(question: string): Promise<string[]>;
}

export type Runner = (cmd: string, args: string[], input: string, cwd: string) => Promise<{ code: number; out: string; err: string }>;

const LONGEST = 120_000;

/** Runs a program with its question on standard input, never through a shell: a page's words can't become a command. */
export const runIt: Runner = (cmd, args, input, cwd) =>
  new Promise((resolve) => {
    const child = spawn(cmd, args, { cwd, stdio: ['pipe', 'pipe', 'pipe'] });
    let out = '';
    let err = '';
    const late = setTimeout(() => child.kill(), LONGEST);
    child.stdout.on('data', (d) => (out += d));
    child.stderr.on('data', (d) => (err += d));
    child.on('error', (e) => (clearTimeout(late), resolve({ code: 127, out, err: e.message })));
    child.on('close', (code) => (clearTimeout(late), resolve({ code: code ?? 1, out, err })));
    child.stdin.on('error', () => undefined);
    child.stdin.end(input);
  });

const installed = (cmd: string): boolean => spawnSync(process.platform === 'win32' ? 'where' : 'which', [cmd], { stdio: 'ignore' }).status === 0;

async function inEmptyFolder<T>(run: (dir: string) => Promise<T>): Promise<T> {
  const dir = mkdtempSync(join(tmpdir(), 'ranktape-blind-'));
  try {
    return await run(dir);
  } finally {
    rmSync(dir, { recursive: true, force: true });
  }
}

const firstLine = (s: string): string => s.trim().split('\n').find((l) => l.trim())?.trim().slice(0, 200) ?? '';

/** The JSON in a program's output, which may talk before it. */
function jsonIn<T>(text: string): T | null {
  const from = text.search(/^\s*\{/m);
  if (from < 0) return null;
  try {
    return JSON.parse(text.slice(from)) as T;
  } catch {
    return null;
  }
}

/** Addresses in an answer, each once, in the order they came. */
export const linksIn = (text: string): string[] => [...new Set((text.match(/https?:\/\/[^\s"'<>)\]\\,]+/g) ?? []).map((u) => u.replace(/[.;:]+$/, '')))];

const LOOK_UP = 'You look things up. Search the web once for exactly what you are given, then print the addresses of the pages that came back, in their order, one on each line, and nothing else.';

export function claude(run: Runner = runIt, model = 'haiku'): Taster {
  const call = (system: string, prompt: string, tools: string) =>
    inEmptyFolder(async (dir) => {
      const args = ['-p', '--model', model, '--tools', tools, ...(tools ? ['--allowedTools', tools] : []), '--setting-sources', '', '--strict-mcp-config', '--no-session-persistence', '--disable-slash-commands', '--output-format', 'json', '--system-prompt', system];
      const r = await run('claude', args, prompt, dir);
      let said: { is_error?: boolean; result?: string } = {};
      try {
        said = JSON.parse(r.out) as typeof said;
      } catch {
        throw new CliError(`Claude Code didn't answer: ${firstLine(r.err || r.out) || `it stopped with code ${r.code}`}.`);
      }
      if (said.is_error || !said.result) throw new CliError(`Claude Code said: ${firstLine(said.result ?? '') || 'nothing'}`);
      return said.result;
    });
  return {
    id: 'claude',
    name: 'Claude',
    ask: (system, prompt) => call(system, prompt, ''),
    search: async (q) => linksIn(await call(LOOK_UP, q, 'WebSearch')),
  };
}

export function codex(run: Runner = runIt, model?: string): Taster {
  const call = (system: string, prompt: string, search: 'disabled' | 'live') =>
    inEmptyFolder(async (dir) => {
      const file = join(dir, 'answer.txt');
      // Without the person's own settings: those bring their connected tools, and a stranger's words must not sit next to them.
      // The search is a setting and not the newer --web-search, which an older Codex would refuse to start with.
      const args = ['exec', '--ignore-user-config', '--skip-git-repo-check', '--ephemeral', '--sandbox', 'read-only', '-c', `web_search="${search}"`, ...(model ? ['--model', model] : []), '-o', file, '-'];
      const r = await run('codex', args, `${system}\n\n${prompt}`, dir);
      if (r.code !== 0) throw new CliError(`Codex didn't answer: ${firstLine(r.err || r.out) || `it stopped with code ${r.code}`}.`);
      return readFileSync(file, 'utf8');
    });
  return {
    id: 'codex',
    name: 'Codex',
    ask: (system, prompt) => call(system, prompt, 'disabled'),
    search: async (q) => linksIn(await call(LOOK_UP, q, 'live')),
  };
}

export function gemini(run: Runner = runIt, model?: string): Taster {
  return {
    id: 'gemini',
    name: 'Gemini',
    ask: (system, prompt) =>
      inEmptyFolder(async (dir) => {
        const r = await run('gemini', ['--output-format', 'json', ...(model ? ['--model', model] : [])], `${system}\n\n${prompt}`, dir);
        // The answer comes on one channel, a refusal on the other.
        for (const text of [r.out, r.err]) {
          const said = jsonIn<{ response?: string; error?: { message?: string } }>(text);
          if (said?.response) return said.response;
          if (said?.error?.message) throw new CliError(`Gemini CLI said: ${firstLine(said.error.message)}`);
        }
        throw new CliError(`Gemini CLI didn't answer: ${firstLine(r.err || r.out) || `it stopped with code ${r.code}`}.`);
      }),
  };
}

type Send = (url: string, body: unknown, headers: Record<string, string>) => Promise<unknown>;
const send: Send = async (url, body, headers) => {
  const r = await fetch(url, { method: 'POST', headers: { 'Content-Type': 'application/json', ...headers }, body: JSON.stringify(body), signal: AbortSignal.timeout(LONGEST) });
  const json = (await r.json().catch(() => ({}))) as { error?: { message?: string } | string };
  if (!r.ok) throw new CliError(`${new URL(url).hostname} answered ${r.status}${json.error ? `: ${firstLine(typeof json.error === 'string' ? json.error : (json.error.message ?? ''))}` : ''}.`);
  return json;
};

/** Ollama, on this computer: nothing leaves it. */
export function ollama(model: string, base = 'http://127.0.0.1:11434', post: Send = send): Taster {
  return {
    id: 'ollama',
    name: model,
    ask: async (system, prompt) => {
      const r = (await post(`${base}/api/chat`, { model, stream: false, messages: [{ role: 'system', content: system }, { role: 'user', content: prompt }] }, {})) as { message?: { content?: string } };
      // A model that thinks out loud first: only what comes after counts.
      return (r.message?.content ?? '').replace(/<think>[\s\S]*?<\/think>/g, '').trim();
    },
  };
}

export function anthropic(key: string, model = 'claude-haiku-5-5', post: Send = send, most = 1500): Taster {
  return {
    id: 'anthropic',
    name: 'Claude',
    ask: async (system, prompt) => {
      const r = (await post('https://api.anthropic.com/v1/messages', { model, max_tokens: most, system, messages: [{ role: 'user', content: prompt }] }, { 'x-api-key': key, 'anthropic-version': '2023-06-01' })) as { content?: Array<{ text?: string }> };
      return (r.content ?? []).map((c) => c.text ?? '').join('');
    },
  };
}

/** OpenAI, or anything that speaks like it (OPENAI_BASE_URL). */
export function openai(key: string, model: string, base = 'https://api.openai.com/v1', post: Send = send): Taster {
  return {
    id: 'openai',
    name: model,
    ask: async (system, prompt) => {
      const r = (await post(`${base.replace(/\/+$/, '')}/chat/completions`, { model, messages: [{ role: 'system', content: system }, { role: 'user', content: prompt }] }, { Authorization: `Bearer ${key}` })) as { choices?: Array<{ message?: { content?: string } }> };
      return r.choices?.[0]?.message?.content ?? '';
    },
  };
}

export const TASTERS = ['claude', 'codex', 'gemini', 'ollama', 'anthropic', 'openai'] as const;

/** The first model Ollama has here, or why there is none: most people don't have it, and those who do forget to start it. */
export async function ollamaModel(base = 'http://127.0.0.1:11434'): Promise<{ model: string } | { why: string }> {
  try {
    const r = await fetch(`${base}/api/tags`, { signal: AbortSignal.timeout(800) });
    const name = ((await r.json()) as { models?: Array<{ name: string }> }).models?.[0]?.name;
    return name ? { model: name } : { why: 'Ollama runs, but has no model yet: ollama pull gemma3' };
  } catch (e) {
    return { why: `Ollama doesn't answer on this computer (${firstLine((e as Error).message)}). Start it with: ollama serve` };
  }
}

/**
 * The one that writes. Tasting is a small job done many times, so a small model does it; a page is written once or twice and
 * read by people, so it gets the bigger model of the same AI. Yours, when you named one with --model or --writer.
 */
export async function writerFor(taster: Taster, named?: string, env: Record<string, string | undefined> = process.env, run: Runner = runIt): Promise<Taster> {
  const bigger = taster.id === 'claude' ? claude(run, named ?? 'sonnet') : taster.id === 'anthropic' && env.ANTHROPIC_API_KEY ? anthropic(env.ANTHROPIC_API_KEY, named ?? 'claude-sonnet-5-6', send, 4000) : null;
  if (!bigger) return named ? findTaster(taster.id, named, env) : taster;
  if (named) return bigger;
  // Not every plan has it, and a limit may be reached: then the small one writes, and says so.
  return { ...bigger, ask: (system, prompt) => bigger.ask(system, prompt).catch((e: Error) => (note(dim(`  The bigger model didn’t write (${e.message}), so the small one does.`)), taster.ask(system, prompt))) };
}

/** The AI asked for, or the first one that is here. */
export async function findTaster(want?: string, model?: string, env: Record<string, string | undefined> = process.env): Promise<Taster> {
  if (want && !(TASTERS as readonly string[]).includes(want)) throw new CliError(`--ai can be ${TASTERS.join(', ')}. Not “${want}”.`);
  for (const id of want ? [want] : TASTERS) {
    if ((id === 'claude' || id === 'codex' || id === 'gemini') && installed(id)) return id === 'claude' ? claude(runIt, model) : id === 'codex' ? codex(runIt, model) : gemini(runIt, model);
    if (id === 'ollama') {
      const here = model && want ? { model } : await ollamaModel();
      if ('model' in here) return ollama(here.model);
      if (want) throw new CliError(`${here.why}.`);
    }
    if (id === 'anthropic' && env.ANTHROPIC_API_KEY) return anthropic(env.ANTHROPIC_API_KEY, model);
    if (id === 'openai' && env.OPENAI_API_KEY) {
      if (model) return openai(env.OPENAI_API_KEY, model, env.OPENAI_BASE_URL);
      if (want) throw new CliError('Which model? Add --model with the name of one your key can use.');
    }
  }
  throw new CliError(
    want
      ? `${want} isn't here. Install it or sign in, or leave --ai out to use the first one found.`
      : 'This needs an AI of yours to read and choose, and none was found. Any one of these will do: Claude Code, Codex, Gemini CLI, Ollama with a model, or ANTHROPIC_API_KEY.',
  );
}
