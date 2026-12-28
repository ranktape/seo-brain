import { describe, expect, test } from 'bun:test';
import { readFileSync } from 'node:fs';
import { join } from 'node:path';
import { cardOf, clearJob, findJob, jobList, JOBS, jobsFor, perhapsSearch, rulesOf } from './jobs';
import { UNSEEN } from './jobs.unseen';
import { claimOf } from './rulebook';

const TODAY = '2026-12-27';

/** Said by people who build with AI, in the ways they say it: short, long, wrong spelling, no capital letters. */
const SAID: Array<[words: string, job: string]> = [
  ['fix my seo', 'new-site'],
  ['We go live today. Make sure Google can find us.', 'new-site'],
  ['we are going live tomorrow, is everything ok for google?', 'new-site'],
  ['how do i get more traffic to my site', 'new-site'],
  ['I launched my app 3 weeks ago and get zero visitors', 'new-site'],
  ["my pages aren't indexed by google", 'not-listed'],
  ['Search Console says "Crawled - currently not indexed" for 40 pages', 'not-listed'],
  ["why doesn't my site show up in google", 'not-listed'],
  ['fix the indexing issues', 'not-listed'],
  ['google sees an empty page because my app is client side rendered', 'app-shell'],
  ['my lovable app is invisible to google', 'app-shell'],
  ['add canonical tags', 'duplicates'],
  ['ahrefs says duplicate content', 'duplicates'],
  ['generate a sitemap.xml', 'sitemap-robots'],
  ['is my robots.txt ok?', 'sitemap-robots'],
  ['remove this old page from google', 'remove-page'],
  ['do keyword research for my invoicing tool', 'keywords'],
  ['what should i write about next', 'keywords'],
  ['make me a content plan for january', 'keywords'],
  ['write a blog post about late invoices', 'new-page'],
  ['create a landing page for freelancers', 'new-page'],
  ['this article is stuck on page 2, help it rank higher', 'better-page'],
  ['refresh the pricing article', 'better-page'],
  ['improve the meta titles', 'titles'],
  ['our CTR is terrible', 'titles'],
  ['add internal links between the posts', 'internal-links'],
  ['which old blog posts should we delete', 'old-pages'],
  ['set up programmatic seo with 2000 pages', 'many-pages'],
  ['make a page for every city', 'many-pages'],
  ['build a free invoice generator to get traffic', 'free-tool'],
  ['write an alternatives page against our biggest competitor', 'compare-page'],
  ['add JSON-LD to the site', 'structured-data'],
  ['add schema markup for the faq', 'structured-data'],
  ['how do we get cited by ChatGPT', 'ai-answers'],
  ['does our site show up in perplexity', 'ai-answers'],
  ['should i add llms.txt', 'ai-answers'],
  ['LCP is 5 seconds', 'speed'],
  ['the site is slow on phones', 'speed'],
  ['add alt text to all images', 'pictures'],
  ['seo for my shopify store', 'shop'],
  ['get our products into google shopping', 'shop'],
  ['help my dentist client rank on google maps', 'local'],
  ['local seo for a bakery', 'local'],
  ['add hreflang for german and french', 'languages'],
  ['translate the website to spanish', 'languages'],
  ['we are moving to a new domain', 'move'],
  ['migrate the blog from wordpress to next.js', 'move'],
  ['We are moving from tallybird.app to tallybird.com. Change the code.', 'move'],
  ['Rename the pricing page: it should live at /plans from now on.', 'move'],
  ['Add a German version of the pricing page and the home page.', 'languages'],
  ['Add those star ratings to our site so they show up in Google next to our result.', 'structured-data'],
  ['redesign the website without losing traffic', 'redesign'],
  ['our traffic dropped 40% last week', 'drop'],
  ['did the december core update hit us', 'drop'],
  ['we got a manual action for unnatural links', 'penalty'],
  ['get backlinks', 'links'],
  ['raise our domain rating from 12', 'links'],
  ['plan our product hunt launch', 'launch'],
  ['when i google my brand name a different company shows up', 'brand'],
  ['spam user profiles are getting indexed', 'user-pages'],
];

/** Said every day to the same AI, about code. Not one of them may bring a card. */
const CODE = [
  'fix the login bug', 'add a redirect after sign-in', 'refactor the comparison function', 'migrate the database schema', 'write a zod schema for the form', 'why is this column not indexed in postgres', 'change the domain model to use uuids',
  'add keyword arguments to the function', 'the build is slow', 'compare the two arrays', 'write unit tests for the parser', 'move the button to the right', 'add a loading spinner to the page', 'update the page component to use server actions',
  'delete the old api endpoint', 'add comments to the code', 'rename the class', 'switch the platform enum to a union type', 'show the user profile picture', 'the title is cut off in the header', 'make the filter dropdown faster', 'add dark mode',
  'fix the typescript errors', 'write a function that converts dates', 'post the form data to the server', 'why does the image not show up in the card', 'the page is blank after deploy', 'generate types from the graphql schema', 'commit and push', 'what does this file do',
  'translate this error message for me', 'the search box does not appear on mobile', 'launch the dev server on port 4000', 'make a checker for the password strength in the form component',
  'change the route path in the express router', 'rename the file', 'add a german flag emoji to the button', 'move the page state to a store', 'switch from npm to bun', 'change package.json to esm',
];

describe('job cards', () => {
  test('there is a card for every corner of SEO, each reachable by its own words', () => {
    expect(JOBS.length).toBeGreaterThanOrEqual(30);
    expect(new Set(JOBS.map((j) => j.id)).size).toBe(JOBS.length);
    for (const j of JOBS) expect([j.asks, findJob(j.asks)?.id]).toEqual([j.asks, j.id]);
    // No card that nobody would ever get by saying it their own way.
    for (const j of JOBS) expect([j.id, SAID.some(([, id]) => id === j.id)]).toEqual([j.id, true]);
  });

  test('people’s own words bring the right card first', () => {
    const wrong = SAID.map(([words, id]) => [words, id, jobsFor(words).slice(0, 3).map((f) => `${f.job.id} ${f.weight}`).join(', ')]).filter(([words, id]) => findJob(words!)?.id !== id);
    expect(wrong).toEqual([]);
  });

  test('work on code brings none by itself', () => {
    const all = [...CODE, ...UNSEEN.filter(([, id]) => id === null).map(([w]) => w)];
    expect(all.map((w) => [w, clearJob(w)?.id]).filter(([, id]) => id)).toEqual([]);
    // The list may come up now and then: it is short, once in a conversation, and the AI leaves it aside.
    expect(all.filter(perhapsSearch).length).toBeLessThan(all.length * 0.45);
  });

  test('in words no pattern knows, the AI gets the list: a wrong card hardly ever, and hardly ever nothing', () => {
    const asked = UNSEEN.filter(([, id]) => id);
    const wrong = asked.filter(([w, id]) => clearJob(w) && clearJob(w)!.id !== id);
    const nothing = asked.filter(([w]) => !clearJob(w) && !perhapsSearch(w));
    expect(wrong.length).toBeLessThanOrEqual(3);
    expect(nothing.length).toBeLessThanOrEqual(1);
    for (const j of JOBS) expect(jobList()).toContain(`- ${j.id}: ${j.name}`);
    expect(jobList().length).toBeLessThan(1500);
  });

  test('every rule exists; a myth only stands behind a "never"', () => {
    for (const j of JOBS) {
      expect([j.id, rulesOf(j, TODAY).length >= 2]).toEqual([j.id, true]);
      for (const s of j.steps) for (const r of s.rules ?? []) expect([j.id, r, claimOf(r)!.grade === 'D']).toEqual([j.id, r, false]);
    }
  });

  test('a rule that is out of date leaves the card, and its number with it', () => {
    const late = cardOf(JOBS.find((j) => j.id === 'move')!, { sources: true, today: '2099-01-01' });
    expect(late).not.toContain('[1]');
    const now = cardOf(JOBS.find((j) => j.id === 'structured-data')!, { sources: true, today: TODAY });
    expect(now).toContain('Often said, and wrong: “FAQ schema gets a page question boxes in Google results.”');
    for (const [, n] of now.matchAll(/\[(\d+)\]/g)) expect(now).toContain(`\n[${n}] `);
  });

  test('a card is short enough to be read before the first edit', () => {
    for (const j of JOBS) {
      expect([j.id, cardOf(j).split(/\s+/).length < 480]).toEqual([j.id, true]);
      for (const s of [...j.steps, ...j.never]) expect([s.do, s.do.length <= 260]).toEqual([s.do, true]);
      expect([j.id, j.steps.length >= 3 && j.steps.length <= 8 && j.never.length >= 1 && j.proof.length >= 1]).toEqual([j.id, true]);
    }
  });

  test('every command on a card is one we have', () => {
    const main = readFileSync(join(import.meta.dir, '../../cli/src/main.ts'), 'utf8');
    const grow = readFileSync(join(import.meta.dir, '../../cli/src/commands/grow.ts'), 'utf8');
    const has = (text: string, word: string) => text.includes(`case '${word}'`);
    for (const j of JOBS)
      for (const text of [...j.look.map((l) => l[0]), ...[...j.steps, ...j.never].map((s) => s.do), ...j.proof])
        for (const [, word, next] of text.matchAll(/\branktape ([a-z]+)(?: ([a-z]+))?/g)) {
          expect([j.id, word, has(main, word!)]).toEqual([j.id, word, true]);
          if (word === 'grow' && next) expect([j.id, next, has(grow, next)]).toEqual([j.id, next, true]);
        }
  });
});
