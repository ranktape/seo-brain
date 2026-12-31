/** A small robots.txt reader. Follows Google's rules: longest match wins, Allow wins a tie. */
export interface Robots {
  groups: Array<{ agents: string[]; rules: Array<{ allow: boolean; path: string }> }>;
  sitemaps: string[];
  text: string;
}

export function parseRobots(text: string): Robots {
  const out: Robots = { groups: [], sitemaps: [], text };
  let current: Robots['groups'][number] | null = null;
  let lastWasAgent = false;
  for (const raw of text.split(/\r?\n/)) {
    const line = raw.replace(/#.*$/, '').trim();
    const m = /^([a-z-]+)\s*:\s*(.*)$/i.exec(line);
    if (!m) continue;
    const key = m[1]!.toLowerCase();
    const value = m[2]!.trim();
    if (key === 'user-agent') {
      if (!lastWasAgent || !current) {
        current = { agents: [], rules: [] };
        out.groups.push(current);
      }
      current.agents.push(value.toLowerCase());
      lastWasAgent = true;
    } else {
      lastWasAgent = false;
      if (key === 'sitemap' && value) out.sitemaps.push(value);
      else if ((key === 'allow' || key === 'disallow') && current) {
        if (key === 'disallow' && !value) continue;
        current.rules.push({ allow: key === 'allow', path: value });
      }
    }
  }
  return out;
}

/**
 * Does one robots.txt rule cover this path? `*` stands for any run of characters and a `$` at the very end means
 * "the address ends here"; everything else is plain text that must be there, starting at the front.
 *
 * The rule is a line from somebody else's website, so it is never turned into a regular expression: a line with a
 * dozen stars made one of those take minutes on a short address. Here each piece between stars is found once, left
 * to right, which is as much work as reading the address a few times.
 */
export function ruleMatches(rule: string, path: string): boolean {
  const toEnd = rule.endsWith('$');
  const parts = (toEnd ? rule.slice(0, -1) : rule).split('*');
  const first = parts[0]!;
  if (!path.startsWith(first)) return false;
  if (parts.length === 1) return !toEnd || path.length === first.length;
  let at = first.length;
  for (let i = 1; i < parts.length - 1; i++) {
    const part = parts[i]!;
    const found = path.indexOf(part, at);
    if (found < 0) return false;
    at = found + part.length;
  }
  const last = parts[parts.length - 1]!;
  if (toEnd) return path.length - last.length >= at && path.endsWith(last);
  return path.indexOf(last, at) >= 0;
}

/** What a set of groups says about a path: the longest rule decides, and the softer one wins a tie. */
function decide(groups: Robots['groups'], path: string): boolean {
  let best: { allow: boolean; path: string } | null = null;
  for (const g of groups) {
    for (const r of g.rules) {
      if (!ruleMatches(r.path, path)) continue;
      if (!best || r.path.length > best.path.length || (r.path.length === best.path.length && r.allow)) best = r;
    }
  }
  return best ? best.allow : true;
}

/** May this bot open this path? */
export function allowed(robots: Robots, agent: string, path: string): boolean {
  const name = agent.toLowerCase();
  const named = robots.groups.filter((g) => g.agents.some((a) => a !== '*' && name.includes(a)));
  return decide(named.length ? named : robots.groups.filter((g) => g.agents.includes('*')), path);
}

/**
 * The line all AI companies are meant to share: a group under this name says whether pages may train an AI. It is a draft
 * of the IETF (draft-kelley-aipref-training-preference-signal), and Google plans to read it from early 2027. Its name is
 * matched whole, and a group for everybody (`*`) says nothing about it.
 */
export const TRAINING_LINE = '__usage_ai-training';

/** What the shared line says for this path. Null: the owner said nothing. */
export function trainingWish(robots: Robots, path = '/'): 'yes' | 'no' | null {
  const groups = robots.groups.filter((g) => g.agents.includes(TRAINING_LINE));
  return groups.length ? (decide(groups, path) ? 'yes' : 'no') : null;
}

/**
 * May the Gemini app answer from these pages? Google-Extended decides that, beside training. Nobody named it, and the
 * shared line says no: Google plans to take that as a no to Google-Extended too, so the door closes in 2027.
 */
export function geminiDoor(robots: Robots | null, path = '/'): { door: 'open' | 'shut' | 'closing'; named: boolean } {
  if (!robots) return { door: 'open', named: false };
  const named = robots.groups.some((g) => g.agents.includes('google-extended'));
  if (!allowed(robots, 'Google-Extended', path)) return { door: 'shut', named };
  return { door: !named && trainingWish(robots, path) === 'no' ? 'closing' : 'open', named };
}

/** Did Cloudflare write part of this file? It puts its own lines above the owner's. */
export const byCloudflare = (robots: Robots | null): boolean => /Cloudflare Managed/i.test(robots?.text ?? '');
