// Builds the single file that `npx ranktape` runs, with the fonts and skills next to it.
import { chmodSync, cpSync, existsSync, mkdirSync, readFileSync, rmSync, writeFileSync } from 'node:fs';
import { join } from 'node:path';

const root = join(import.meta.dir, '..');
const repo = join(root, '../..');
const dist = join(root, 'dist');
rmSync(dist, { recursive: true, force: true });
mkdirSync(dist, { recursive: true });

// Only the open package goes to npm, and only it may tell people `npx ranktape`.
const open = !(JSON.parse(readFileSync(join(root, 'package.json'), 'utf8')) as { private?: boolean }).private;
const out = await Bun.build({ entrypoints: [join(root, 'src/main.ts')], target: 'node', format: 'esm', outdir: dist, naming: 'ranktape.js', external: ['pdfkit'], minify: true, define: { 'process.env.RANKTAPE_FROM_NPM': JSON.stringify(open ? '1' : '') } });
if (!out.success) {
  for (const log of out.logs) console.error(log);
  process.exit(1);
}
const file = join(dist, 'ranktape.js');
const code = readFileSync(file, 'utf8').replace(/^#!.*\n/, '');
writeFileSync(file, `#!/usr/bin/env node\n${code}`);
chmodSync(file, 0o755);

cpSync(join(repo, 'packages/report/fonts'), join(dist, 'fonts'), { recursive: true });
// A copy, made new each time: a file that left skills/ must not live on here.
rmSync(join(root, 'skills'), { recursive: true, force: true });
cpSync(join(repo, 'skills'), join(root, 'skills'), { recursive: true });
// The plugin brings the two guides that need no account.
for (const name of ['seo-brain', 'ranktape-grow']) {
  rmSync(join(repo, 'brain/skills', name), { recursive: true, force: true });
  cpSync(join(repo, 'skills', name), join(repo, 'brain/skills', name), { recursive: true });
}
// NOTICE is the credit owed to the fonts and icons we use. Our own code is private, so it carries no open-source licence.
for (const f of ['NOTICE']) {
  if (existsSync(join(repo, f))) cpSync(join(repo, f), join(root, f));
}
console.log(`Built ${file}`);
