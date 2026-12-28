import { expect, test } from 'bun:test';
import { readdirSync, readFileSync } from 'node:fs';
import { join } from 'node:path';

const root = join(import.meta.dir, '../../..');
const page = (name: string) => readFileSync(join(root, name), 'utf8');

test('a command that asks our server without an account is named in PRIVACY, SECURITY and the front page', () => {
  const dir = join(import.meta.dir, 'commands');
  const asks = readdirSync(dir).filter((f) => f.endsWith('.ts') && !f.includes('.test.') && /patientFetch\(`\$\{defaultApp\(\)\}|`\$\{defaultApp\(\)\}\/api\//.test(readFileSync(join(dir, f), 'utf8'))).map((f) => f.replace('.ts', ''));
  expect(asks.sort()).toEqual(['domain', 'links', 'road']);
  for (const command of asks) {
    expect(page('PRIVACY.md')).toContain(`\`ranktape ${command}\``);
    for (const name of ['SECURITY.md', 'README.md']) expect(page(name)).toContain(`\`${command}\``);
  }
});

test('the brain contacts nobody: nothing it is made of can', () => {
  for (const f of ['commands/gate.ts', 'commands/job.ts', '../../engine/src/gate.ts', '../../engine/src/jobs.ts']) expect([f, /\bfetch\(|patientFetch|node:https?'/.test(readFileSync(join(import.meta.dir, f), 'utf8'))]).toEqual([f, false]);
});
