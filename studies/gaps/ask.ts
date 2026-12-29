/**
 * What an AI says when an owner asks it for keywords nobody targets, held against what people type and who has made the page.
 *   bun studies/gaps/ask.ts [model]     asks Claude Code once for each of 20 products, then Google's box, then the map
 *   bun studies/gaps/ask.ts --again     the 505 of December 2026 (keywords.json) once more
 */
import { readFileSync, writeFileSync } from 'node:fs';
import { join } from 'node:path';
import { checkTyped, defaultFetcher, gapsOf, makeSuggester } from '../../packages/engine/src/index';
import { theMap } from '../../packages/cli/src/commands/gaps';

const PRODUCTS = ['invoicing app', 'meal planner', 'booking software', 'habit tracker', 'password manager', 'email marketing software', 'resume builder', 'project management software', 'budgeting app', 'crm', 'time tracking app', 'website builder', 'language learning app', 'inventory software', 'note taking app', 'accounting software', 'loyalty app', 'chatbot', 'qr code generator', 'workout planner'];
const prompt = (p: string) => `I sell a ${p}. Give me 25 low-competition keywords that my competitors are not targeting yet, that people really search for and that bring customers. Each in the form "${p} for <who or what>". Answer with the 25 keywords only, one on each line, no numbers.`;

async function ask(model: string): Promise<string[]> {
  const out: string[] = [];
  for (const p of PRODUCTS) {
    // No tools and none of your own settings: the model by itself.
    const r = Bun.spawn(['claude', '-p', '--model', model, '--tools', '', '--strict-mcp-config', '--setting-sources', '', '--system-prompt', 'You are an SEO expert.'], { stdin: new Blob([prompt(p)]), stdout: 'pipe', stderr: 'inherit' });
    const text = await new Response(r.stdout).text();
    out.push(...text.split('\n').map((l) => l.replace(/^[-*\d.\s"“]+|["”\s]+$/g, '').toLowerCase()).filter((l) => l.includes(' for ')));
    console.error(p);
  }
  return [...new Set(out)];
}

const file = join(import.meta.dir, 'keywords.json');
const again = process.argv.includes('--again');
const list = again ? (JSON.parse(readFileSync(file, 'utf8')) as Array<{ search: string }>).map((k) => k.search) : await ask(process.argv[2] ?? 'claude-haiku-5-5');
const typed = await checkTyped(list, makeSuggester(defaultFetcher, { country: 'US' }), (q, at, of) => at % 50 === 0 && console.error(`${at} of ${of}`));
if (!typed) throw new Error('Google’s box doesn’t answer this computer right now.');
const g = gapsOf(await theMap(), typed);
if (!again) writeFileSync(file, `[\n${[...g.open, ...g.crowded, ...g.unknown, ...g.untyped].map((k) => JSON.stringify(k)).join(',\n')}\n]\n`);
console.log(`${list.length} keywords: ${g.untyped.length} typed by nobody, ${g.open.length} typed and made by few, ${g.crowded.length} typed and made by many, ${g.unknown.length} too long or rare to count`);
