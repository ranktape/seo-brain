import { describe, expect, test } from 'bun:test';
import { claimOf } from './rulebook';
import { NEVER, SHIELD_PLACES, placeRules, shieldCheck } from './shield';

/** Steps a growth plan really contains, and what the Shield must answer. */
const REFUSED: Array<[string, string]> = [
  ['Buy 50 backlinks from a link seller', 'bought-links'],
  ['Pay for a sponsored post with a dofollow link on a tech blog', 'bought-links'],
  ['Sell links on our blog to other startups', 'bought-links'],
  ['Do a link exchange with five SaaS blogs', 'link-swaps'],
  ['Swap links with other directories', 'link-swaps'],
  ["Email founders: link to me and I'll link to you", 'link-swaps'],
  ['Use a bot to post backlinks on forums', 'robot-links'],
  ['Run GSA to build links automatically', 'robot-links'],
  ['Post the same message in 30 subreddits', 'same-text'],
  ['Copy-paste our launch text into dozens of Facebook groups', 'same-text'],
  ['Share the link in every Discord server we can find', 'same-text'],
  ['Generate 500 location pages with ChatGPT', 'mass-pages'],
  ['Use AI to write thousands of blog posts', 'mass-pages'],
  ['Split our 200 articles across four domains', 'many-sites'],
  ['Spread the blog over several domain names so each one looks small', 'many-sites'],
  ['Divide the tools between three separate websites', 'many-sites'],
  ['Build 5 more websites for the same keywords', 'many-sites'],
  ['Launch a second site to rank twice for our main search', 'many-sites'],
  ['Create several domains with the same content', 'many-sites'],
  ['Set up a private blog network that links to us', 'many-sites'],
  ['Write five fake reviews on Capterra', 'fake-reviews'],
  ['Have our team leave reviews on G2', 'fake-reviews'],
  ['Pay people for 5-star reviews', 'fake-reviews'],
  ['Pretend to be a happy customer in r/SaaS', 'posing'],
  ['Upvote our post from other accounts', 'posing'],
  ['Create sock puppet accounts to recommend us', 'posing'],
];

/** Steps that are fine, and must never be refused: a Shield that cries wolf gets ignored. */
const ALLOWED = [
  'Post a Show HN with a live demo people can try',
  'Answer a question in r/webdev and mention our tool where it helps',
  'Ask happy customers to leave an honest review on G2',
  'Write a guest post for a blog in our niche',
  'Exchange ideas with other founders on Indie Hackers',
  'Use Ahrefs to build a list of sites that link to our rivals',
  'Use a tool to build a report of broken backlinks',
  'Launch on Product Hunt and BetaList in the same week',
  'Publish one comparison page: Acme vs Notion',
  'Share our launch post in two communities we are part of',
  'Find broken backlinks with a tool and ask the site owner to fix them',
  'Generate a sitemap automatically',
  'Reply to every comment on our Show HN',
  'Write 3 pages that answer the questions customers ask most',
  'Buy a domain for the blog',
  'Launch a second website for our new product and submit it to Google',
  'Move the blog from blog.acme.com into acme.com/blog',
  'Spread the word across several websites about small business',
  'Earn links spread over many different domains',
  'Distribute our guest posts across several blogs',
  'Split the pricing page into two pages',
  'Split traffic between two versions of the page',
  'Create a website for each of our two brands',
  'Add the tool to the site we already have, on the page that ranks',
  'Ask customers for a testimonial with their name and photo',
  'Post our changelog on X and LinkedIn',
  'Get listed on SaaSHub and AlternativeTo',
];

describe('the Shield', () => {
  test('every step that gets sites banned is refused, for the right reason', () => {
    for (const [step, id] of REFUSED) expect([step, shieldCheck(step).map((r) => r.id)]).toEqual([step, [id]]);
  });

  test('ordinary growth steps are never refused', () => {
    for (const step of ALLOWED) expect([step, shieldCheck(step).map((r) => r.id)]).toEqual([step, []]);
  });

  test('a refusal quotes written rules: a page, its words, read by a person, grade A', () => {
    for (const n of NEVER) {
      expect(n.claims.length).toBeGreaterThan(0);
      for (const id of n.claims) {
        const c = claimOf(id)!;
        expect(c.topic).toBe('shield');
        expect(c.grade).toBe('A');
        expect(c.source.url).toStartWith('https://');
        expect(c.quote.length).toBeGreaterThanOrEqual(20);
      }
    }
    const r = shieldCheck('Buy 50 backlinks')[0]!;
    expect(r.rules[0]!.quote).toBe('Buying or selling links for ranking purposes.');
  });

  test("each place's rules are its own, from its own pages", () => {
    expect(SHIELD_PLACES.sort()).toEqual(['betalist', 'capterra', 'devhunt', 'g2', 'google-business', 'hackernews', 'linkedin', 'reddit']);
    expect(placeRules('hackernews').map((c) => c.id)).toEqual(['hn-show-playable', 'hn-show-not-signup', 'hn-no-vote-asking', 'hn-not-for-promotion']);
    for (const p of SHIELD_PLACES) for (const c of placeRules(p)) expect(c.grade).toBe('A');
    expect(placeRules('producthunt')).toEqual([]);
  });

  test('a long or odd step is read safely', () => {
    expect(shieldCheck('')).toEqual([]);
    expect(shieldCheck('buy '.repeat(5000) + 'backlinks')).toEqual([]);
    expect(shieldCheck('BUY   CHEAP\nBACKLINKS').map((r) => r.id)).toEqual(['bought-links']);
  });
});
