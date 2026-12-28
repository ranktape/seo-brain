import { readdirSync, readFileSync, statSync } from 'node:fs';
import { join } from 'node:path';
import type { Files } from './tasks';

const OURS = ['.git', 'node_modules', '.ranktape', '.claude', '.agents', '.next', 'AGENTS.md'];
/** The site as the AI left it, without what was put there for the study. */
export const read = (dir: string, at = ''): Files =>
  Object.assign({}, ...readdirSync(join(dir, at)).filter((f) => !OURS.includes(f)).map((f) => (statSync(join(dir, at, f)).isDirectory() ? read(dir, join(at, f)) : { [join(at, f)]: readFileSync(join(dir, at, f), 'utf8') })));
