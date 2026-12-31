import { BROWSER_UA, pool, type Fetcher } from './http';
import { parse } from 'node-html-parser';
import { hidesFromGoogle } from './listing';
import { wordsOn } from './onepass';
import { allowed, type Robots } from './robots';
import { PRIVATE_PAGE, surelyDead } from './sure';

/** The crawlers that decide whether you show up in AI answers and search. */
export interface BotInfo {
  /** the name used in robots.txt */
  token: string;
  company: string;
  /** what this crawler is for */
  purpose: 'search' | 'answers' | 'training';
  label: string;
  /** undefined for names that only exist in robots.txt and never visit under that name */
  ua?: string;
  /** comes only when a person asks for a page: robots.txt on it does not decide whether you are in the search answers */
  onlyWhenAsked?: true;
  /** a name for training whose line also decides whether this app may answer from your pages (g-extended-grounding) */
  alsoAnswers?: string;
}

const MOZ = 'Mozilla/5.0 AppleWebKit/537.36 (KHTML, like Gecko';

export const BOTS: BotInfo[] = [
  { token: 'Googlebot', company: 'Google', purpose: 'search', label: 'Google Search', ua: `${MOZ}; compatible; Googlebot/2.1; +http://www.google.com/bot.html) Chrome/141.0.0.0 Safari/537.36` },
  { token: 'Bingbot', company: 'Microsoft', purpose: 'search', label: 'Bing, and Copilot', ua: `${MOZ}; compatible; bingbot/2.0; +http://www.bing.com/bingbot.htm) Chrome/141.0.0.0 Safari/537.36` },
  { token: 'OAI-SearchBot', company: 'OpenAI', purpose: 'answers', label: 'ChatGPT search', ua: `${MOZ}); compatible; OAI-SearchBot/1.4; +https://openai.com/searchbot` },
  { token: 'ChatGPT-User', company: 'OpenAI', purpose: 'answers', label: 'ChatGPT opening a link', ua: `${MOZ}); compatible; ChatGPT-User/1.0; +https://openai.com/bot`, onlyWhenAsked: true },
  { token: 'Claude-SearchBot', company: 'Anthropic', purpose: 'answers', label: 'Claude search', ua: `${MOZ}; compatible; Claude-SearchBot/1.0; +searchbot@anthropic.com)` },
  { token: 'Claude-User', company: 'Anthropic', purpose: 'answers', label: 'Claude opening a link', ua: `${MOZ}; compatible; Claude-User/1.0; +Claude-User@anthropic.com)` },
  { token: 'PerplexityBot', company: 'Perplexity', purpose: 'answers', label: 'Perplexity search', ua: `${MOZ}; compatible; PerplexityBot/1.0; +https://perplexity.ai/perplexitybot)` },
  { token: 'Perplexity-User', company: 'Perplexity', purpose: 'answers', label: 'Perplexity opening a link', ua: `${MOZ}; compatible; Perplexity-User/1.0; +https://perplexity.ai/perplexity-user)`, onlyWhenAsked: true },
  { token: 'DuckAssistBot', company: 'DuckDuckGo', purpose: 'answers', label: 'DuckDuckGo AI answers', ua: 'DuckAssistBot/1.2; (+http://duckduckgo.com/duckassistbot.html)' },
  { token: 'Applebot', company: 'Apple', purpose: 'answers', label: 'Siri and Spotlight', ua: `${MOZ}; compatible; Applebot/0.1; +http://www.apple.com/go/applebot)` },
  { token: 'Amazonbot', company: 'Amazon', purpose: 'answers', label: 'Alexa and Rufus', ua: `${MOZ}; compatible; Amazonbot/0.1; +https://developer.amazon.com/support/amazonbot)` },
  { token: 'GPTBot', company: 'OpenAI', purpose: 'training', label: 'ChatGPT training', ua: `${MOZ}); compatible; GPTBot/1.4; +https://openai.com/gptbot` },
  { token: 'ClaudeBot', company: 'Anthropic', purpose: 'training', label: 'Claude training', ua: `${MOZ}; compatible; ClaudeBot/1.0; +claudebot@anthropic.com)` },
  { token: 'Google-Extended', company: 'Google', purpose: 'training', label: 'Gemini training', alsoAnswers: 'The Gemini app' },
  { token: 'Applebot-Extended', company: 'Apple', purpose: 'training', label: 'Apple AI training' },
  { token: 'meta-externalagent', company: 'Meta', purpose: 'training', label: 'Meta AI', ua: 'meta-externalagent/1.1 (+https://developers.facebook.com/docs/sharing/webmasters/crawlers)' },
  { token: 'CCBot', company: 'Common Crawl', purpose: 'training', label: 'Common Crawl (many AI models use it)', ua: 'CCBot/2.0 (https://commoncrawl.org/faq/)' },
];

export interface BotProbe {
  bot: BotInfo;
  /** what robots.txt says */
  allowed: boolean;
  /** what the server did when asked as this crawler. null = this name never visits, or we skipped it. */
  status: number | null;
  /** refused, while a normal browser was let in */
  refused: boolean;
  /** got a page with much less on it than a browser gets */
  thin: boolean;
}

export async function probeBots(origin: string, robots: Robots | null, fetcher: Fetcher, opts: { realRequests: boolean }): Promise<{ browserStatus: number; browserWords: number; bots: BotProbe[] }> {
  const browser = await fetcher(`${origin}/`, { headers: { 'User-Agent': BROWSER_UA }, timeoutMs: 10_000, maxBytes: 1_500_000, asIs: true });
  const browserWords = browser.status === 200 ? wordsOn(browser.text) : 0;
  const bots = await pool(BOTS, 4, async (bot): Promise<BotProbe> => {
    const ok = robots ? allowed(robots, bot.token, '/') : true;
    if (!bot.ua || !opts.realRequests) return { bot, allowed: ok, status: null, refused: false, thin: false };
    const res = await fetcher(`${origin}/`, { headers: { 'User-Agent': bot.ua }, timeoutMs: 10_000, maxBytes: 1_500_000, asIs: true });
    const refused = browser.status === 200 && (res.status === 401 || res.status === 403 || res.status === 406 || res.status === 429 || res.status === 503);
    const thin = browser.status === 200 && res.status === 200 && browserWords >= 80 && wordsOn(res.text) < browserWords * 0.25;
    return { bot, allowed: ok, status: res.status || null, refused, thin };
  });
  return { browserStatus: browser.status, browserWords, bots };
}

/** The plain-text version of a page, served to AI tools that ask for it. Rules: dualmark.dev/docs/spec. */
export interface TwinFacts {
  acceptWorks: boolean;
  acceptStatus: number;
  contentType: string;
  vary: boolean;
  noindex: boolean;
  tokens: boolean;
  mdUrlWorks: boolean;
  linkAlternate: boolean;
  /** `text` is the file itself; `dead` and `moved` are its links to the site's own pages that lead nowhere, or on to another page */
  llms: { exists: boolean; lines: number; links: number; full: boolean; text?: string; dead?: string[]; moved?: Array<{ url: string; to: string }> };
}

const isMarkdown = (contentType: string, text: string) => /text\/(markdown|x-markdown)/i.test(contentType) && !/^\s*<(!doctype|html)/i.test(text);

export async function probeTwin(origin: string, homeHeaders: Headers, homeHtml: string, fetcher: Fetcher): Promise<TwinFacts> {
  const asMd = await fetcher(`${origin}/`, { headers: { Accept: 'text/markdown' }, timeoutMs: 10_000, maxBytes: 1_000_000 });
  const contentType = asMd.headers.get('content-type') ?? '';
  const acceptWorks = asMd.status === 200 && isMarkdown(contentType, asMd.text);
  const md = await fetcher(`${origin}/index.md`, { timeoutMs: 8000, maxBytes: 1_000_000 });
  const llms = await fetcher(`${origin}/llms.txt`, { timeoutMs: 8000, maxBytes: 1_000_000, headers: { Accept: 'text/plain,*/*' } });
  const llmsReal = llms.status === 200 && !/^\s*<(!doctype|html)/i.test(llms.text) && llms.text.trim().length > 0;
  const full = llmsReal ? await fetcher(`${origin}/llms-full.txt`, { method: 'HEAD', timeoutMs: 6000 }) : null;
  const linkHeader = homeHeaders.get('link') ?? '';
  const [dead, moved]: [string[], Array<{ url: string; to: string }>] = [[], []];
  if (llmsReal) {
    const bare = (h: string) => h.replace(/^www\./, '');
    const own = [...new Set((llms.text.match(/https?:\/\/[^\s)\]>"'`,]+/g) ?? []).map((u) => u.replace(/[.,;:!?]+$/, '').split('#')[0]!))]
      .filter((u) => URL.canParse(u) && bare(new URL(u).host) === bare(new URL(origin).host) && !/\.(?:zip|dmg|exe|pdf|png|jpe?g|svg|xml|txt|md|json|m?js|css|sh)$/i.test(new URL(u).pathname))
      // "/js/pa-XXXXX.js" and "/users/{id}" show the shape of an address, not one.
      .filter((u) => !/X{3,}|[{}<>*]|%7B|%3C|\byour[-_]|:\w+$/i.test(new URL(u).pathname));
    const plain = (u: string) => bare(new URL(u).host) + (new URL(u).pathname.replace(/\/$/, '') || '/');
    await pool(own.slice(0, 25), 4, async (url) => {
      const r = await fetcher(url, { headers: { 'User-Agent': BROWSER_UA }, timeoutMs: 8000, maxBytes: 100_000 });
      if (surelyDead(url, r.status)) dead.push(url);
      // A page behind a door sends a stranger to the sign-in page. It hasn't moved.
      else if (r.status === 200 && r.url && plain(r.url) !== plain(url) && !PRIVATE_PAGE.test(new URL(r.url).pathname)) moved.push({ url, to: r.url });
    });
  }
  return {
    acceptWorks,
    acceptStatus: asMd.status,
    contentType,
    vary: /accept/i.test(asMd.headers.get('vary') ?? ''),
    noindex: hidesFromGoogle(asMd.headers.get('x-robots-tag') ?? ''),
    tokens: asMd.headers.has('x-markdown-tokens'),
    mdUrlWorks: md.status === 200 && isMarkdown(md.headers.get('content-type') ?? '', md.text),
    linkAlternate: /rel="?alternate"?[^,]*text\/markdown/i.test(linkHeader) || /<link[^>]+type=["']text\/markdown["']/i.test(homeHtml),
    llms: {
      exists: llmsReal,
      lines: llmsReal ? llms.text.split('\n').length : 0,
      links: llmsReal ? (llms.text.match(/\]\(https?:/g) ?? []).length : 0,
      full: full?.status === 200,
      ...(llmsReal ? { text: llms.text.slice(0, 60_000), dead, moved } : {}),
    },
  };
}

export interface PsiResult {
  score: number;
  lcpMs: number | null;
  cls: number | null;
  inpMs: number | null;
  /** from real Chrome users, not just a lab run */
  field: boolean;
}

/** Google's speed test. It needs your own free key: without one, Google answers 429. */
export async function probeSpeed(url: string, key: string, fetcher: Fetcher): Promise<PsiResult | null> {
  const api = `https://www.googleapis.com/pagespeedonline/v5/runPagespeed?strategy=mobile&category=performance&url=${encodeURIComponent(url)}&key=${encodeURIComponent(key)}`;
  const res = await fetcher(api, { timeoutMs: 70_000, maxBytes: 12_000_000, headers: { Accept: 'application/json' } });
  if (res.status !== 200) return null;
  try {
    type Metric = { percentile?: number };
    const j = JSON.parse(res.text) as {
      lighthouseResult?: { categories?: { performance?: { score?: number } }; audits?: Record<string, { numericValue?: number }> };
      loadingExperience?: { metrics?: Record<string, Metric> };
    };
    const field = j.loadingExperience?.metrics;
    const lab = j.lighthouseResult?.audits;
    return {
      score: Math.round((j.lighthouseResult?.categories?.performance?.score ?? 0) * 100),
      lcpMs: field?.LARGEST_CONTENTFUL_PAINT_MS?.percentile ?? lab?.['largest-contentful-paint']?.numericValue ?? null,
      cls: field?.CUMULATIVE_LAYOUT_SHIFT_SCORE?.percentile != null ? field.CUMULATIVE_LAYOUT_SHIFT_SCORE.percentile / 100 : lab?.['cumulative-layout-shift']?.numericValue ?? null,
      inpMs: field?.INTERACTION_TO_NEXT_PAINT?.percentile ?? null,
      field: Boolean(field),
    };
  } catch {
    return null;
  }
}

export interface RenderedCheck {
  rawWords: number;
  renderedWords: number;
  /** the share of what people read that only exists after JavaScript runs */
  jsShare: number;
  headingsOnlyInJs: string[];
}

/** Compare what's in the page with what a browser ends up showing. */
export function compareRendered(rawText: string, rawHeadings: string[], renderedHtml: string): RenderedCheck {
  const root = parse(renderedHtml, { blockTextElements: { script: false, style: false, noscript: false, pre: true } });
  const body = root.querySelector('body') ?? root;
  const renderedWords = body.text.split(/\s+/).filter(Boolean).length;
  const rawWords = rawText.split(/\s+/).filter(Boolean).length;
  const rawSet = new Set(rawHeadings.map((h) => h.toLowerCase()));
  const headingsOnlyInJs = body
    .querySelectorAll('h1,h2')
    .map((h) => h.text.replace(/\s+/g, ' ').trim())
    .filter((h) => h && !rawSet.has(h.toLowerCase()))
    .slice(0, 8);
  return { rawWords, renderedWords, jsShare: renderedWords > 0 ? Math.max(0, Math.min(1, 1 - rawWords / renderedWords)) : 0, headingsOnlyInJs };
}
