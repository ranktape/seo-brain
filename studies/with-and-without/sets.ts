import { FIRST, UNSEEN, type Task } from './tasks';
import { THIRD } from './third';

/** Which ten tasks, and the website they are done on. */
export const chosen = (args: string[]): { tasks: Record<string, Task>; site: string } =>
  args.includes('--first') ? { tasks: FIRST, site: 'site' } : args.includes('--second') ? { tasks: UNSEEN, site: 'site-2' } : { tasks: THIRD, site: 'site-3' };
