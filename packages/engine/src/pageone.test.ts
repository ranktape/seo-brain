import { describe, expect, test } from 'bun:test';
import { STUDY, TOOL_PAGES } from './pageone-counts';
import { addCounts, countPageOne, kindOf, kindsOf, PAGE_KINDS, PAGE_ONE, SIGN_IDS, signOf, type PageKind, type Sign } from './pageone';

/** Results Google really gave on 26 December 2026, with the title it showed. */
const SEEN: Array<[PageKind, string, string]> = [
  ['tool', 'https://airmedia.org/tools/day-rate-calculator', 'Day Rate Calculator'],
  ['tool', 'https://www.gettimen.com/freelance-rate-calculator', 'Freelance rate calculator: hourly and day rate | Timen'],
  ['tool', 'https://www.nerdwallet.com/taxes/calculators/tax-calculator', 'Federal Income Tax Calculator and Refund Estimator 2026'],
  ['tool', 'https://learn.athleanx.com/calculators/protein-calculator', 'Calculate Protein Intake'],
  ['tool', 'https://www.rev.com/apps-and-tools/caption-converter', 'Free SRT Caption Converter'],
  ['tool', 'https://www.xe.com/en-us/currencyconverter/', 'Exchange Rate and Currency Converter Tool'],
  ['tool', 'https://picdetective.com/', 'Pic Detective: Free Reverse Image Search - Find Similar Images'],
  ['tool', 'https://www.siyachts.com/boat-name-generator', 'Cool Name Your Boat Tool | Staten Island Yachts'],
  ['tool', 'https://notegpt.io/ai-essay-writer', 'AI Essay Generator – Humanized, Detection-Proof Essays'],
  ['tool', 'https://runbundle.com/tools/weight-vs-pace-calculator', 'Weight vs Pace Calculator'],
  ['tool', 'https://www.canva.com/features/add-subtitles-to-video/', 'Add Subtitles to Video Online for Free'],
  ['tool', 'https://www.fontspring.com/matcherator', 'Font Finder By Image — Fontspring Matcherator'],
  ['tool', 'https://www.ytkits.com/category/', 'YouTube Category Checker for Videos & Channels - YTKits'],
  ['tool', 'https://www.pinebill.app/tools/salary-calculator/22-an-hour', '$22 an Hour is How Much a Year?'],
  // The words are there, and the thing isn't.
  ['guide', 'https://creativelivesinprogress.com/articles/calculate-freelance-day-rate', 'How to calculate your day rate as a first-time freelancer'],
  ['guide', 'https://www.ebay.com/help/selling/shipping-items/setting-shipping-options/using-shipping-calculator?id=4178', 'Using our shipping calculator'],
  ['shop', 'https://www.avparty.com/product/generators/', 'Generators'],
  ['talk', 'https://www.reddit.com/r/Generator/comments/1k1yeup/generator_for_wedding/', 'Generator for Wedding'],
  ['talk', 'https://www.facebook.com/RunningStateUSA/posts/pace-conversion-chart/122310726512191753/', 'Pace Conversion Chart 🏃 📌'],
  ['video', 'https://www.youtube.com/watch?v=VD2FAA16umI', '𝐂𝐀𝐋𝐎𝐑𝐈𝐄 𝐂𝐀𝐋𝐂𝐔𝐋𝐀𝐓𝐎𝐑 𝐢𝐧 𝐄𝐱𝐜𝐞𝐥 𝟐𝟎𝟐𝟒 / ...'],
  ['page', 'https://www.indeed.com/q-shipment-planner-jobs.html', 'Shipment planner jobs'],
  ['template', 'https://www.honeybook.com/templates/t/event-planner-invoice', 'Event Planner Invoice Template'],
  ['template', 'https://www.zoho.com/sheet/free-spreadsheet-templates/calorie-tracker.html', 'Free Calorie Tracker Spreadsheet Template | Zoho Sheet'],
  ['template', 'https://alum.mit.edu/sample-meeting-agenda', 'Sample Meeting Agenda'],
  ['list', 'https://style.mla.org/sample-papers/', 'Sample Essays: Writing with MLA Style'],
  ['list', 'https://dribbble.com/tags/claude', 'Claude designs, themes, templates and downloadable ...'],
  ['guide', 'https://www.w3schools.com/cpp/cpp_templates.asp', 'C++ Templates'],
  ['guide', 'https://accu.org/journals/overload/9/45/williams_427/', 'Introduction to C++ Templates - ACCU'],
  ['guide', 'https://doc.mapeditor.org/en/stable/manual/using-templates/', 'Using Templates — Tiled 1.12.2 documentation'],
  ['guide', 'https://support.microsoft.com/en-us/excel/manage-your-household-budget-in-excel', 'Manage your household budget in Excel'],
  ['compare', 'https://www.weber-marking.com/blog/what-is-the-difference-between-qr-code-and-data-matrix-code/', 'QR code vs Data Matrix code – What is the difference?'],
  ['app', 'https://www.boostcamp.app/', 'Boostcamp: Free Workout Tracker & Program App, Every Level'],
  ['app', 'https://sorenson.com/captioncall/captioncall-mobile/', 'Mobile Captioning | Captions App for Iphone or Android'],
  ['talk', 'https://www.trustpilot.com/review/resume.io', 'Read Customer Service Reviews of resume.io'],
  ['app', 'https://apps.apple.com/us/app/qr-reader-for-iphone/id368494609', 'QR Reader for iPhone - App Store - Apple'],
  ['guide', 'https://support.apple.com/guide/iphone/find-your-password-for-a-website-or-app-iph0db74c881/ios', 'Find your password for a website or app on iPhone'],
  ['guide', 'https://www.investopedia.com/terms/p/profitmargin.asp', 'Understanding Profit Margin: Definition, Types, and ...'],
  ['shop', 'https://www.kendrascott.com/collections/bridal-jewelry/', 'Bridal and Wedding Jewelry'],
  ['fact', 'https://en.wikipedia.org/wiki/Profit_margin', 'Profit margin'],
];

describe('what a result is', () => {
  for (const [kind, url, title] of SEEN) test(`${kind}: ${title}`, () => expect(kindOf({ url, title })).toBe(kind));

  test('a tool may be named after two things it compares; two tools compared are an article', () => {
    expect(kindOf({ url: 'https://a.example/rent-vs-buy-calculator', title: 'Rent vs Buy Calculator' })).toBe('tool');
    expect(kindOf({ url: 'https://a.example/one-vs-two-ai-detector', title: 'One vs Two AI Detector' })).toBe('compare');
  });

  test('a question is a tool only when it is about my own number and the page names one', () => {
    expect(kindOf({ url: 'https://a.example/afford', title: 'How Much House Can I Afford? | Affordability Calculator' })).toBe('tool');
    expect(kindOf({ url: 'https://a.example/what-is-a-qr-code', title: 'What Is a QR Code? | QR Code Generator' })).toBe('guide');
  });

  test('"online" and "free" make a tool only of what a page can do', () => {
    expect(kindOf({ url: 'https://a.example/make-money', title: 'Make Money Online for Free' })).toBe('page');
    expect(kindOf({ url: 'https://a.example/merge', title: 'Merge PDF Files Online for Free' })).toBe('tool');
  });

  test('an address nobody can read, or no title at all, still gets an answer', () => {
    expect(kindOf({ url: 'not an address', title: 'Late Fee Calculator' })).toBe('tool');
    expect(kindOf({ url: 'https://a.example/%E0%A4%A' })).toBe('page');
    expect(kindOf({ url: 'https://a.example/', title: null })).toBe('home');
  });
});

describe('what a search asks for', () => {
  const ASKS: Array<[Sign, string]> = [
    ['work-out', 'how to calculate late fees'],
    ['calculator', 'Late  Fee Calculator'],
    ['converter', 'heic to jpg'],
    ['checker', 'backlink checker'],
    ['generator', 'qr code generator'],
    ['template', 'invoice template word'],
    ['versus', 'stripe vs paypal'],
    ['number', 'how much does a logo cost'],
    ['cost', 'logo design price'],
    ['best', 'best invoicing app'],
    ['how', 'how to write an invoice'],
    ['plain', 'invoice terms'],
  ];
  test.each(ASKS)('%s: %s', (sign, q) => expect(signOf(q)).toBe(sign));
  test('another language reads as plain: the rules are for English words', () => {
    expect(signOf('rechnung vorlage')).toBe('plain');
  });
});

describe('counting page ones', () => {
  const tool = { url: 'https://a.example/tools/fee-calculator', title: 'Fee Calculator' };
  const post = { url: 'https://b.example/blog/fees', title: 'How late fees work' };

  test('three of the first ten make a kind; the eleventh result is not on page one', () => {
    const three = countPageOne(kindsOf([tool, tool, tool, ...Array(7).fill(post)]));
    expect([three.tools3, three.templates3, three.kinds]).toEqual([1, 0, { tool: 3, guide: 7 }]);
    expect(countPageOne(kindsOf([tool, tool, ...Array(8).fill(post), tool])).tools3).toBe(0);
  });

  test('counts add up', () => {
    const a = countPageOne(kindsOf([tool, tool, tool]));
    const b = countPageOne(kindsOf([post, tool]));
    expect(addCounts(a, b)).toEqual({ searches: 2, tools3: 1, templates3: 0, kinds: { tool: 4, guide: 1 } });
  });
});

describe('the study the engine carries', () => {
  test('it adds up: ten results a search, every kind and every sign known', () => {
    let searches = 0;
    let results = 0;
    for (const s of SIGN_IDS) {
      const c = STUDY.by[s];
      searches += c.searches;
      results += Object.values(c.kinds).reduce((a, n) => a + n, 0);
      expect(Object.keys(c.kinds).every((k) => k in PAGE_KINDS)).toBe(true);
      expect(Math.max(c.tools3, c.templates3)).toBeLessThanOrEqual(c.searches);
    }
    expect([searches, results]).toEqual([STUDY.searches, STUDY.results]);
    expect(results).toBeLessThanOrEqual(searches * PAGE_ONE);
  });

  test('no part of the tool pages is larger than the whole', () => {
    for (const part of [TOOL_PAGES.open, TOOL_PAGES.next, TOOL_PAGES.labels, TOOL_PAGES.filled, TOOL_PAGES.example, TOOL_PAGES.method]) {
      expect(part.pass).toBeLessThanOrEqual(part.of);
      expect(part.of).toBeLessThanOrEqual(TOOL_PAGES.read);
    }
    expect(TOOL_PAGES.named.both).toBeLessThanOrEqual(TOOL_PAGES.named.what);
    expect(TOOL_PAGES.before.half).toBeLessThanOrEqual(TOOL_PAGES.before.most);
  });
});
