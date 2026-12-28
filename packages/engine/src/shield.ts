import { CLAIMS, claimOf, type Claim } from './rulebook';

/**
 * The Shield (master plan, Part 3): grow without getting banned. Two parts, both resting on rules written down by
 * Google or by the places themselves (the 'shield' claims in rulebook.ts), so every answer quotes a page anyone can
 * open, and the server checks every week that the words are still there.
 *
 *  - Each place's own rules: what Hacker News, Reddit, BetaList or G2 say in writing about posting there.
 *  - Never, anywhere: steps that get a site or an account banned wherever they are taken. A planned step is read for
 *    them before anyone (or any AI) takes it.
 *
 * The Shield reads words, not minds: it refuses what a step says, and a clean answer only means none of these was
 * named. The places' own rules still apply.
 */

export interface Never {
  id: string;
  /** what it is, in a few plain words */
  name: string;
  /** the rules that forbid it */
  claims: string[];
  /** does this step say it? */
  says: (step: string) => boolean;
}

// One or a few words in between, so "buy 50 cheap backlinks" reads like "buy backlinks".
const W = (n: number) => `(?:[\\w'’,-]+\\s+){0,${n}}`;
const any = (...res: RegExp[]) => (s: string) => res.some((r) => r.test(s));

export const NEVER: Never[] = [
  {
    id: 'bought-links',
    name: 'Buying or selling links',
    claims: ['g-no-bought-links'],
    says: any(
      new RegExp(`\\b(buy|buying|bought|purchas\\w*|pay(ing)?\\s+for|paid)\\s+${W(3)}(back)?links?\\b`, 'i'),
      new RegExp(`\\bsell(s|ing)?\\s+${W(2)}(back)?links?\\b`, 'i'),
      new RegExp(`\\b(sponsored|paid)\\s+(guest\\s+)?(posts?|articles?)\\s+${W(3)}(with|for|containing)\\s+${W(2)}(back)?links?\\b`, 'i'),
    ),
  },
  {
    id: 'link-swaps',
    name: 'Swapping links',
    claims: ['g-no-link-swaps'],
    says: any(
      /\b(back)?link\s+(exchange|swap|trade)s?\b/i,
      new RegExp(`\\b(exchange|exchanging|swap|swapping|trade|trading)\\s+${W(2)}(back)?links?\\b`, 'i'),
      /link to (me|us),? and (i|we)('?ll| will) link to (you|them)/i,
      /\b(three|3)[- ]way links?\b/i,
    ),
  },
  {
    id: 'robot-links',
    name: 'Links made by robots',
    claims: ['g-no-robot-links'],
    says: any(
      new RegExp(`\\b(bots?|scripts?|automat\\w*|software|programs?|gsa|xrumer|scrapebox)\\s+${W(4)}(build|create|make|generate|post|drop|blast|spam)\\w*\\s+(?!${W(1)}(list|report|sheet|map|audit)s?\\b)${W(3)}(back)?links?\\b`, 'i'),
      new RegExp(`\\b(back)?links?\\s+${W(3)}(automatically|on autopilot|by (a\\s+)?(bot|script|program))\\b`, 'i'),
      /\bauto[- ]?(post|comment)\w*\b[^.]{0,40}\blinks?\b/i,
    ),
  },
  {
    id: 'same-text',
    name: 'The same post in many places',
    claims: ['reddit-no-spam', 'linkedin-no-spam'],
    says: any(
      new RegExp(`\\b(same|identical|copy[- ]?(and[- ])?past\\w*|copied|duplicate)\\s+${W(3)}(post|message|comment|text|reply|answer|link)s?\\s+${W(4)}(in|to|on|across|into)\\s+${W(1)}(\\d{2,}|[5-9]|many|dozens|hundreds|every|as many)\\s+${W(2)}(subreddits?|groups?|communit(y|ies)|forums?|channels?|threads?|servers?)\\b`, 'i'),
      new RegExp(`\\b(post|share|drop|spam|blast|paste)\\w*\\s+${W(4)}(in|to|on|across|into)\\s+(\\d{2,}|[5-9]|dozens|hundreds|every|as many)\\s+${W(2)}(subreddits?|groups?|communit(y|ies)|forums?|channels?|servers?)\\b`, 'i'),
    ),
  },
  {
    id: 'mass-pages',
    name: 'Many pages made by AI that add nothing',
    claims: ['g-no-mass-ai-pages'],
    says: (s) =>
      /\b(ai|chatgpt|gpt-?\d*|llms?|claude|automatically|spin\w*|spun|scrap\w*)\b/i.test(s) &&
      new RegExp(`\\b(generat\\w*|creat\\w*|mak\\w*|spin\\w*|publish\\w*|produc\\w*|writ\\w*)\\s+${W(3)}(\\d[\\d,]{2,}|hundreds|thousands|bulk|mass)\\s+(of\\s+)?${W(3)}(pages?|articles?|posts?)\\b`, 'i').test(s),
  },
  {
    id: 'many-sites',
    name: 'Several websites for the same thing',
    claims: ['g-no-many-sites', 'g-no-twin-sites'],
    says: any(
      // "split our articles across four domains": our own pages, not links or guest posts that stand on other people's
      new RegExp(`\\b(split\\w*|spread\\w*|divid\\w*|scatter\\w*|distribut\\w*)\\s+(?!${W(3)}(guest|links?|backlinks?)\\b)${W(3)}(articles?|pages?|content|posts?|blog|tools?|sites?|websites?|keywords)\\s+${W(3)}(across|over|among|between|onto|into)\\s+${W(3)}(domains?|domain names?|(new|own|separate|different|more)\\s+(web)?sites?)\\b`, 'i'),
      // "build 5 more websites for the same keywords", "a second site to rank twice"
      new RegExp(`\\b(mak\\w*|build\\w*|creat\\w*|launch\\w*|set(ting)? up|buy\\w*|register\\w*|open\\w*)\\s+${W(3)}(\\d+|two|three|four|five|ten|several|many|multiple|more|second|another|extra)\\s+${W(2)}(domains?|domain names?|websites?|sites?)\\s+${W(6)}(to rank|rank (twice|for)|ranking (twice|for)|(the )?same (keywords?|search(es)?|content|pages?|product|thing)|more (keywords|searches))\\b`, 'i'),
      /\b(private blog network|pbns?|satellite (web)?sites?|network of (our |own |small |niche )*(web)?sites?|doorway (web)?sites?)\b/i,
    ),
  },
  {
    id: 'fake-reviews',
    name: 'Fake reviews',
    claims: ['g2-no-fake-reviews', 'g2-no-own-reviews'],
    says: any(
      new RegExp(`\\b(fake|bogus|made[- ]up|invented|paid|purchased|bought|buy(ing)?)\\s+${W(2)}reviews?\\b`, 'i'),
      new RegExp(`\\bwrite\\s+${W(2)}(own|our)\\s+${W(1)}reviews?\\b`, 'i'),
      new RegExp(`\\breviews?\\s+${W(3)}(ourselves|myself|from\\s+(our|my)\\s+(team|staff|employees|friends|family))\\b`, 'i'),
      new RegExp(`\\b(our|my)\\s+(team|staff|employees|co-?founders?|friends|family)\\s+${W(3)}(leave|write|post|give)\\s+${W(2)}reviews?\\b`, 'i'),
      new RegExp(`\\bpay\\w*\\s+${W(3)}for\\s+${W(2)}reviews?\\b`, 'i'),
    ),
  },
  {
    id: 'posing',
    name: 'Posing as a customer, or as someone else',
    claims: ['reddit-no-impersonation', 'linkedin-no-fake-profile'],
    says: any(
      new RegExp(`\\b(pretend\\w*|pose|posing|act|acting|masquerad\\w*)\\s+${W(1)}(as|to be)\\s+${W(3)}(customers?|users?|buyers?|clients?|fans?|strangers?)\\b`, 'i'),
      /\b(sock\s*-?puppets?|fake\s+(accounts?|profiles?|personas?)|alt\s+accounts?|burner\s+accounts?)\b/i,
      new RegExp(`\\b(from|with|using)\\s+${W(1)}(another|other|second|multiple|several|many|\\d+)\\s+accounts?\\b`, 'i'),
    ),
  },
];

for (const n of NEVER) for (const id of n.claims) if (claimOf(id)?.topic !== 'shield') throw new Error(`shield: ${n.id} rests on ${id}, which is not a Shield claim`);

export interface Refusal {
  id: string;
  name: string;
  /** the written rules behind it, each with its page and words */
  rules: Claim[];
}

/** What in a planned step the Shield refuses, with the written rules behind each. Empty: none of them is named. */
export function shieldCheck(step: string): Refusal[] {
  const s = step.replace(/\s+/g, ' ').slice(0, 2000);
  return NEVER.filter((n) => n.says(s)).map((n) => ({ id: n.id, name: n.name, rules: n.claims.map((id) => claimOf(id)!) }));
}

/** A place's own written rules (a launch place's id, like 'hackernews'). Empty: none we can quote and check. */
export function placeRules(place: string): Claim[] {
  return CLAIMS.filter((c) => c.topic === 'shield' && c.place === place);
}

/** Every place with written rules in the Shield. */
export const SHIELD_PLACES: string[] = [...new Set(CLAIMS.filter((c) => c.topic === 'shield' && c.place).map((c) => c.place!))];
