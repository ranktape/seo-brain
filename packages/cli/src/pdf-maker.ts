import { spawnSync } from 'node:child_process';
import { mkdirSync } from 'node:fs';
import { createRequire } from 'node:module';
import { join } from 'node:path';
import { homeDir } from './project';
import { forShell, note } from './ui';
import { orElse, tell } from '@ranktape/engine';

/**
 * PDFs need 18 packages (26 MB). They used to come with every download, which made the first run of each new CLI take
 * 16 seconds, even for `setup`, which makes no PDF. Now they're fetched once, the first time a PDF is really made.
 */
// eslint-disable-next-line @typescript-eslint/no-explicit-any
export async function pdfMaker(): Promise<any> {
  const local = await import('pdfkit').catch(orElse(null, '[pdf] the PDF maker next to this CLI', 'this computer'));
  if (local) return local.default;
  const dir = join(homeDir(), 'pdf');
  const require_ = createRequire(join(dir, 'package.json'));
  const load = () => {
    const m = require_('pdfkit');
    return m.default ?? m;
  };
  try {
    return load();
  } catch (e) {
    // Not fetched yet: it is fetched below.
    tell('[pdf] the PDF maker fetched before', dir, e);
  }
  note('  Getting the PDF maker. First time only, about 15 seconds…');
  mkdirSync(dir, { recursive: true });
  const r = spawnSync('npm', forShell(['install', 'pdfkit@^0.20.2', '--prefix', dir, '--no-audit', '--no-fund', '--silent']), { stdio: 'ignore', shell: process.platform === 'win32', timeout: 180_000 });
  if (r.status !== 0) throw new Error("Couldn't download the PDF maker (is npm online?)");
  return load();
}
