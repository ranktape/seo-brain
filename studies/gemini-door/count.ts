/**
 * How many new websites keep the Gemini app from answering with their pages, and do they mean to?
 *
 * Every website shown on Hacker News ("Show HN") in the days asked for, and its robots.txt as it is today: one request
 * to each website, once. Run it with: bun studies/gemini-door/count.ts 2026-11-01 2026-11-30
 */
import { allowed, parseRobots } from '../../packages/engine/src/robots';

const [from = '2026-11-01', to = '2026-11-30'] = process.argv.slice(2);
const DAY = 86_400;
const start = Date.parse(`${from}T00:00:00Z`) / 1000;
const end = Date.parse(`${to}T00:00:00Z`) / 1000 + DAY;
const UA = 'Mozilla/5.0 (compatible; site-study/1.0)';

/** Places where the page is somebody else's website: their robots.txt says nothing about the person who launched. */
const NOT_THEIRS = /(^|\.)(github\.com|gitlab\.com|codeberg\.org|sr\.ht|bitbucket\.org|youtube\.com|youtu\.be|vimeo\.com|medium\.com|substack\.com|dev\.to|x\.com|twitter\.com|linkedin\.com|reddit\.com|facebook\.com|instagram\.com|tiktok\.com|apple\.com|google\.com|microsoft\.com|mozilla\.org|npmjs\.com|pypi\.org|crates\.io|docker\.com|huggingface\.co|arxiv\.org|producthunt\.com|notion\.site|itch\.io|steampowered\.com|archive\.org|wikipedia\.org|kickstarter\.com|gumroad\.com|loom\.com|figma\.com|claude\.ai|chatgpt\.com|openai\.com|amazon\.com|news\.ycombinator\.com)$/;

async function pool<T, R>(items: T[], many: number, run: (item: T) => Promise<R>): Promise<R[]> {
  const out: R[] = new Array(items.length);
  let at = 0;
  await Promise.all(Array.from({ length: many }, async () => {
    while (at < items.length) {
      const i = at++;
      out[i] = await run(items[i]!);
    }
  }));
  return out;
}

const days = Array.from({ length: Math.round((end - start) / DAY) }, (_, i) => start + i * DAY);
const hosts = new Set<string>();
let shown = 0;
for (const list of await pool(days, 4, async (day) => {
  const res = await fetch(`https://hn.algolia.com/api/v1/search_by_date?tags=show_hn&hitsPerPage=1000&numericFilters=created_at_i>=${day},created_at_i<${day + DAY}`, { headers: { 'User-Agent': UA } });
  if (!res.ok) throw new Error(`Hacker News search answered ${res.status}`);
  return ((await res.json()) as { hits: Array<{ url?: string }> }).hits;
}))
  for (const { url } of list) {
    shown++;
    const host = url && URL.canParse(url) ? new URL(url).hostname.toLowerCase() : '';
    if (host && !NOT_THEIRS.test(host)) hosts.add(host);
  }

const ANSWERS = ['Googlebot', 'Bingbot', 'OAI-SearchBot', 'Claude-SearchBot', 'PerplexityBot'];
const TRAINING = ['GPTBot', 'ClaudeBot', 'CCBot', 'Google-Extended', 'Applebot-Extended', 'meta-externalagent', 'Bytespider'];

const read = await pool([...hosts], 60, async (host) => {
  try {
    const res = await fetch(`https://${host}/robots.txt`, { headers: { 'User-Agent': UA, Accept: 'text/plain,*/*' }, signal: AbortSignal.timeout(8000) });
    const text = (await res.text()).slice(0, 500_000);
    if (res.status >= 500 || res.status === 403 || res.status === 429) return { host, answered: false as const };
    const file = res.status === 200 && !/<html|<!doctype/i.test(text.slice(0, 500));
    const robots = parseRobots(file ? text : '');
    const named = (token: string) => robots.groups.some((g) => g.agents.includes(token.toLowerCase()));
    return {
      host,
      answered: true as const,
      file,
      shut: [...ANSWERS, ...TRAINING].filter((token) => !allowed(robots, token, '/')),
      byName: named('Google-Extended') && !allowed(robots, 'Google-Extended', '/'),
      cloudflare: /Cloudflare Managed/i.test(text),
      shared: named('__usage_ai-training'),
    };
  } catch {
    return { host, answered: false as const };
  }
});

const sites = read.filter((r) => r.answered);
const shutBy = (token: string) => sites.filter((s) => s.shut.includes(token)).length;
const gemini = sites.filter((s) => s.byName);
const counts = {
  shown_on_hacker_news: { from, to, posts: shown, websites_of_their_own: hosts.size },
  read_on: new Date().toISOString().slice(0, 10),
  websites_that_answered: sites.length,
  with_a_robots_file: sites.filter((s) => s.file).length,
  keep_the_gemini_app_out: gemini.length,
  of_those_through_cloudflares_own_lines: gemini.filter((s) => s.cloudflare).length,
  of_those_let_every_ai_search_in: gemini.filter((s) => !ANSWERS.some((a) => s.shut.includes(a))).length,
  use_the_shared_training_line: sites.filter((s) => s.shared).length,
  keep_out: Object.fromEntries([...ANSWERS, ...TRAINING].map((token) => [token, shutBy(token)])),
};
console.log(JSON.stringify(counts, null, 2));
await Bun.write(new URL('./counts.json', import.meta.url), `${JSON.stringify(counts, null, 2)}\n`);
