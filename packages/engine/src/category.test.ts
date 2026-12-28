import { describe, expect, test } from 'bun:test';
import { categoryGuesses, confirmCategory, detectCategory } from './category';
import { parsePage } from './html';
import { aThing } from './human';
import { runTest, toldContext, type Fetcher, type Report } from './index';
import { compactName } from './text';

/** A small page as a site would write it. The rules are about how sites say what they are, so each test is one way of saying it. */
const page = (o: { title?: string; h1?: string; description?: string; sub?: string; body?: string; path?: string; ld?: object }) =>
  parsePage(
    `<html><head><title>${o.title ?? ''}</title><meta name="description" content="${o.description ?? ''}">${o.ld ? `<script type="application/ld+json">${JSON.stringify(o.ld)}</script>` : ''}</head><body><h1>${o.h1 ?? ''}</h1><p>${o.sub ?? 'Made for people who like it when things just work.'}</p>${o.body ?? ''}</body></html>`,
    `https://x.test${o.path ?? '/'}`,
    { status: 200, ms: 1, xRobots: '', contentType: 'text/html', finalUrl: `https://x.test${o.path ?? '/'}`, depth: 0 },
  );
type Page = Parameters<typeof page>[0];
const read = (name: string, home: Page, ...others: Page[]) => {
  const pages = [home, ...others].map(page);
  return detectCategory({}, pages[0]!, pages, compactName(name));
};

describe('what kind of thing a site is', () => {
  test('the title, the headline and the description say it; praise is left out', () => {
    expect(read('Billo', { title: 'Billo: the easiest-to-use, privacy-first invoice app', h1: 'Get paid' })).toBe('invoice app');
    expect(read('Snapp', { title: 'Snapp | Professional screen recorder for macOS' })).toBe('screen recorder');
    expect(read('Flowy', { h1: 'Work, connected', description: 'Flowy is the most connected workflow automation platform.' })).toBe('workflow automation platform');
    expect(read('Pen', { title: 'Pen: The open-source design platform for teams' })).toBe('design platform');
  });

  test('words deep in the page are examples, not what the site is', () => {
    const rows = 'best note app 40 visits. note app for students 12 visits. free note app 9 visits. '.repeat(6);
    expect(read('Tapey', { title: 'Tapey — SEO, AI search and website analytics', h1: 'Find the searches that bring customers.', body: `<table><tr><td>${rows}</td></tr></table>` })).toBe('website analytics');
    // And when nothing up front says it, the examples still don't.
    expect(read('Tapey', { title: 'Tapey', h1: 'Find the searches that bring customers.', body: `<p>${rows}</p>` })).toBe('');
  });

  test('what comes after "with" or "for" is what it has or who it serves', () => {
    expect(read('Formly', { title: 'Form Builder with AI Automation | Formly', h1: 'Ask anything' })).toBe('form builder');
    expect(read('Desk', { h1: 'Answer everyone', description: 'The customer support platform for online stores, with AI agents and a help center.' })).toBe('customer support platform');
    expect(read('Pay', { title: 'Payments, tax & subscriptions for software companies • Pay' })).toBe('');
  });

  test('a list of things to do is not a kind of software', () => {
    expect(read('Line', { title: 'Line – Plan, build, and review software', h1: 'Where teams plan, build, and review software', description: 'Line is the product development system for teams.' })).toBe('product development system');
    expect(read('Sell', { description: 'Sell digital products and SaaS software the easy way.' })).toBe('');
    expect(read('Tips', { h1: 'Tips lets creators earn', sub: 'Lets creators earn from what they love.' })).toBe('');
  });

  test('a word of the name can still be a word for the thing', () => {
    expect(read('Photopea', { title: 'Photopea | Online Photo Editor', h1: 'Free Online Photo Editor', sub: 'A free and convenient editor.' })).toBe('photo editor');
    expect(read('Acme Invoices', { title: 'Acme Invoices: invoice app for freelancers' })).toBe('invoice app');
  });

  test('the whole phrase, not its last two words', () => {
    expect(read('Post', { title: 'Post: Best social media tool for creators', description: 'Write social media posts. Plan your social media.' })).toBe('social media tool');
    expect(read('Clock', { title: 'Clock: Time Tracking Software', h1: 'The time tracking software people like' })).toBe('time tracking software');
    expect(read('Up', { title: 'Up: Free Website Monitoring Service', h1: 'Meet the #1 uptime monitoring service.' })).toBe('website monitoring service');
    expect(read('Scan', { description: 'Scan is the ultimate QR code generator.', title: 'QR code generator' })).toBe('qr code generator');
  });

  test('of two things in one title, the first leads', () => {
    expect(read('Gam', { title: 'Gam | Best AI Presentation Maker & Website Builder', body: '<h2>The website builder</h2>' })).toBe('ai presentation maker');
  });

  test("another company's product is not what you are, unless you say you replace it", () => {
    expect(read('Simple', { title: 'Simple', h1: 'See the traffic Google Analytics misses' })).toBe('');
    expect(read('Fath', { title: 'Fath: Privacy-First Google Analytics Alternative', h1: 'The simple alternative to Google Analytics' })).toBe('google analytics alternative');
    expect(read('Fath', { title: 'Fath: Google Analytics Alternative', description: 'Simple, cookieless website analytics.' })).toBe('website analytics');
  });

  test("an app store's drawer is not a category", () => {
    const ld = (applicationCategory: string) => ({ '@type': 'SoftwareApplication', applicationCategory });
    expect(read('Any', { title: 'Any', ld: ld('BusinessApplication') })).toBe('');
    expect(read('Any', { title: 'Any', ld: ld('DeveloperTools') })).toBe('');
    expect(read('Clip', { title: 'Clip', ld: ld('Clipboard manager') })).toBe('clipboard manager');
  });

  test('"AI agent" is on every page now, so it only counts when a site says it outright', () => {
    const body = '<h2>Build AI agents</h2><p>AI agents that work for you. AI agents everywhere.</p>';
    expect(read('Base', { title: 'Base', h1: 'All your data', body }, { title: 'AI agents', path: '/agents' }, { title: 'AI agents pricing', path: '/pricing' }, { title: 'More AI agents', path: '/more' })).toBe('');
    expect(read('Bee', { title: 'Bee: AI agent for customer support', h1: 'Say hello' })).toBe('ai agent');
  });

  test('what the owner told us always wins', () => {
    expect(detectCategory({ category: 'Invoice App' }, page({ title: 'Form builder' }), [], 'x')).toBe('invoice app');
  });
});

describe('between two things a site says, the one people type wins', () => {
  const guess = (text: string, score: number, lead = false) => ({ text, score, strong: true, alternative: false, lead });
  const box = (answers: Record<string, string[] | null>) => async (q: string) => (q in answers ? answers[q]! : []);
  test('a phrase nobody types loses to one they do', async () => {
    const guesses = [guess('revenue insight suite', 7), guess('website analytics', 5)];
    expect(await confirmCategory(guesses, box({ 'website analytics': ['website analytics tools', 'website analytics free', 'website analytics jobs'] }))).toBe('website analytics');
  });
  test('but not when the site says the other far more plainly', async () => {
    const guesses = [guess('link attribution platform', 18), guess('conversion tracking', 3)];
    expect(await confirmCategory(guesses, box({ 'link attribution platform': ['link attribution platform'], 'conversion tracking': ['conversion tracking a', 'conversion tracking b', 'conversion tracking c'] }))).toBe('link attribution platform');
  });
  test('hyphens and plurals are the same words', async () => {
    const guesses = [guess('to-do list app', 4), guess('task system', 5)];
    expect(await confirmCategory(guesses, box({ 'to-do list app': ['to do list app', 'to do list apps free', 'to do list app iphone'], 'task system': null }))).toBe('task system');
    expect(await confirmCategory(guesses, box({ 'to-do list app': ['to do list app', 'to do list apps free', 'to do list app iphone'], 'task system': [] }))).toBe('to-do list app');
  });
  test('a phrase that names no kind of thing is offered to the owner, never picked', async () => {
    expect(await confirmCategory([guess('digital products', 1, true)], box({ 'digital products': ['digital products to sell', 'digital products ideas', 'digital products x', 'digital products y'] }))).toBe('');
    const home = page({ title: 'Sell digital products', h1: 'Digital products, sold simply' });
    expect(categoryGuesses(home, [home], 'x').map((g) => [g.text, g.lead])).toEqual([['digital products', true]]);
  });
});

describe('a wrong guess is not repeated for ever', () => {
  const site = (title: string): Fetcher => async (url) => {
    const ok = new URL(url).pathname === '/' && url.startsWith('https://x.test');
    return { status: ok ? 200 : 404, url, headers: new Headers({ 'content-type': 'text/html' }), text: `<html><head><title>${title}</title></head><body><h1>Hello</h1></body></html>`, ms: 1, redirected: false };
  };
  const run = (title: string, context = {}) => runTest({ url: 'https://x.test', fetcher: site(title), noSearch: true, context });

  test('the next test starts from what the owner said, not from what the last test thought', async () => {
    const first = await run('Xo: note app');
    expect(first.kind).toMatchObject({ text: 'note app', from: 'site' });
    expect(toldContext(first)).toEqual({});
    const second = await run('Xo: website analytics', toldContext(first));
    expect(second.kind).toMatchObject({ text: 'website analytics', from: 'site' });
    expect(second.notes!.find((n) => n.id === 'kind')!.says).toBe('You come across as website analytics.');
  });

  test("the owner's own word is kept from test to test", async () => {
    const first = await run('Xo: note app', { category: 'Form Builder' });
    expect(first.kind).toMatchObject({ text: 'form builder', from: 'you' });
    const second = await run('Xo: note app', toldContext(first));
    expect(second.kind).toMatchObject({ text: 'form builder', from: 'you' });
  });

  test('older reports, which mixed the two', () => {
    const old = (context: Report['context']) => toldContext({ context } as Report);
    expect(old({ brand: 'Xo', category: 'note app' })).toEqual({});
    expect(old({ brand: 'Xo', category: 'invoice app', oneLine: 'Invoices for freelancers' })).toEqual({ brand: 'Xo', category: 'invoice app', oneLine: 'Invoices for freelancers' });
  });

  test('a site that does not say is told so, and no searches are made up for it', async () => {
    const asked: string[] = [];
    const quiet = site('Welcome');
    const fetcher: Fetcher = async (url, o) => {
      if (!/suggestqueries|osjson|duckduckgo/.test(url)) return quiet(url, o);
      asked.push(new URL(url).searchParams.get('q') ?? '');
      return { status: 200, url, headers: new Headers(), text: '["x",["x login","x app"]]', ms: 1, redirected: false };
    };
    const report = await runTest({ url: 'https://x.test', fetcher, pauseMs: 0 });
    expect(report.kind).toMatchObject({ text: '', from: 'site' });
    // A question for the owner, not a fault of the site: we are the ones who couldn't tell.
    expect(report.notes!.find((n) => n.id === 'kind')).toMatchObject({ tone: 'fact', says: expect.stringContaining('What is it') });
    expect(report.keywords.keywords).toEqual([]);
    expect(report.checks.find((c) => c.id === 'category-words')!.status).toBe('unknown');
  });
});

test('said the way a person says it', () => {
  expect(['form builder', 'invoice app', 'scheduling software', 'website analytics', 'gst-ready invoices', 'email marketing', 'seo tool', 'ai notetaker', 'dress'].map(aThing)).toEqual([
    'a form builder', 'an invoice app', 'scheduling software', 'website analytics', 'gst-ready invoices', 'email marketing', 'an seo tool', 'an ai notetaker', 'a dress',
  ]);
});
