import { describe, expect, test } from 'bun:test';
import { blocksOf, checkDraft, sentencesOf, type TestId } from './draft';

const verdict = (r: ReturnType<typeof checkDraft>, id: TestId) => r.tests.find((t) => t.id === id)!;

describe('reading a draft', () => {
  test('sentences split on full stops, not on decimals, versions or common short forms', () => {
    expect(sentencesOf('It costs $1.50 a month. Version 2.1 is out, e.g. for Mac. Dr. Lee agreed! Is it?')).toEqual(['It costs $1.50 a month.', 'Version 2.1 is out, e.g. for Mac.', 'Dr. Lee agreed!', 'Is it?']);
  });

  test('markdown and HTML both become headings and paragraphs, with their line numbers', () => {
    const md = blocksOf('# Title\n\nFirst para\nstill first.\n\n## How much?\n\n- a list item\n');
    expect(md.map((b) => [b.kind, b.text, b.line])).toEqual([
      ['heading', 'Title', 1],
      ['para', 'First para still first.', 3],
      ['heading', 'How much?', 6],
      ['para', 'a list item', 8],
    ]);
    const html = blocksOf('<h1>Title</h1><p>One <b>bold</b> line.</p><h2>Why?</h2><p>Because.</p>');
    expect(html.map((b) => [b.kind, b.text])).toEqual([
      ['heading', 'Title'],
      ['para', 'One bold line.'],
      ['heading', 'Why?'],
      ['para', 'Because.'],
    ]);
  });

  test('a markdown table becomes one block per cell; a pipe inside code stays in its cell', () => {
    const t = blocksOf('| Command | What |\n| --- | --- |\n| `a | b` | Runs it. |\n| x \\| y | Two. |\n');
    expect(t.map((b) => [b.text, b.line, b.part])).toEqual([
      ['Command', 1, 'cell'],
      ['What', 1, 'cell'],
      ['a | b', 3, 'cell'],
      ['Runs it.', 3, 'cell'],
      ['x | y', 4, 'cell'],
      ['Two.', 4, 'cell'],
    ]);
  });

  test('a long table is not one 600-word sentence, and needs no heading every 350 words', () => {
    const rows = Array.from({ length: 40 }, (_, i) => `| Claim number ${i} sounds right to many owners | False. Google says otherwise in its own guide, page ${i}. |`).join('\n');
    const r = checkDraft({ text: `# Myths\n\nMost of these cost money and change nothing.\n\n| Claim | Verdict |\n| --- | --- |\n${rows}\n` });
    expect(verdict(r, 'compress').findings.filter((f) => f.fix.includes('words in one sentence'))).toEqual([]);
    expect(verdict(r, 'passages').verdict).toBe('pass');
    expect(verdict(r, 'openers').findings).toEqual([]);
  });
});

describe('rhythm skips lists that are meant to look alike', () => {
  test('ten one-line items of the same length do not make a page flat; the same lines as prose do', () => {
    const line = (i: number) => `Step ${i} opens the settings page and saves it`;
    const prose = 'Setup is short. ' + Array.from({ length: 10 }, (_, i) => line(i) + '.').join(' ');
    expect(verdict(checkDraft({ text: prose }), 'rhythm').verdict).toBe('fix');
    const list = 'Setup is short.\n\n' + Array.from({ length: 10 }, (_, i) => `- ${line(i)}.`).join('\n');
    expect(verdict(checkDraft({ text: list }), 'rhythm').verdict).toBe('unmeasured');
  });
});

describe('answer first (rater guidelines 5.2.2: the most helpful content near the top)', () => {
  test('a price question answered after a warm-up fails; the price in the first sentence passes', () => {
    const slow = checkDraft({ query: 'how much does a website cost', text: 'When it comes to building a website, there are many factors to consider before we can talk about price. A basic site costs $500.' });
    expect(verdict(slow, 'answer').verdict).toBe('fix');
    expect(verdict(slow, 'answer').findings[0]!.line).toBe(1);
    const quick = checkDraft({ query: 'how much does a website cost', text: 'A basic website costs $500 to $3,000 in 2026. A shop with payments starts near $5,000.' });
    expect(verdict(quick, 'answer').verdict).toBe('pass');
  });

  test('every question heading is checked: its first sentence must answer it', () => {
    const r = checkDraft({ text: 'Setup takes 10 minutes.\n\n## How long does it take?\n\nGreat question! Let us look at the timeline.\n\n## Is it safe?\n\nYes. Data stays in the EU and is encrypted at rest.' });
    const f = verdict(r, 'answer').findings;
    expect(f.map((x) => x.line)).toEqual([5]);
  });

  test('a table or a list right under its heading is the answer: its rows are read together', () => {
    const under = (rows: string) => verdict(checkDraft({ text: `Setup takes 10 minutes.\n\n## How much does each plan cost?\n\n${rows}\n\nPay by card.` }), 'answer');
    expect(under('| Plan | A month |\n| --- | --- |\n| Small | $10 |\n| Large | $20 |').verdict).toBe('pass');
    expect(under('- Small: $10\n- Large: $20').verdict).toBe('pass');
    const none = under('| Plan | Good for |\n| --- | --- |\n| Small | a shop |\n| Large | a chain |');
    expect(none.findings.map((f) => f.line)).toEqual([5]);
    expect(none.findings[0]!.fix).toContain('nothing in the list under it is one');
  });
});

describe('rhythm (readability, not AI detection)', () => {
  const same = Array.from({ length: 10 }, (_, i) => `The tool number ${i} saves the team some time each week.`).join(' ');
  test('ten sentences of the same length are flagged as flat', () => {
    expect(verdict(checkDraft({ text: same }), 'rhythm').verdict).toBe('fix');
  });
  test('lengths that barely move are flat even when no long run repeats one length', () => {
    const eights = 'One two three four five six seven eight.';
    const twelves = 'One two three four five six seven eight nine ten eleven twelve.';
    const text = Array.from({ length: 10 }, (_, i) => (i % 2 ? twelves : eights)).join(' ');
    const r = verdict(checkDraft({ text }), 'rhythm');
    expect(r.verdict).toBe('fix');
    expect(r.says).toMatch(/flat/);
  });
  test('a long run of same-length sentences is flagged even when the page varies elsewhere', () => {
    const run = Array.from({ length: 7 }, (_, i) => `Our plan number ${i} costs the same as the one before it.`).join(' ');
    const text = `${run} Why? Because the price list never changed once in three whole years of selling this product to teams of every size, from two people to two thousand. Odd. Still true.`;
    const r = verdict(checkDraft({ text }), 'rhythm');
    expect(r.verdict).toBe('fix');
    expect(r.findings[0]!.fix).toMatch(/^7 sentences in a row/);
  });
  test('short and long sentences mixed pass', () => {
    const mixed = 'It broke. We spent three nights tracing the bug through the payment code, the queue and two old cron jobs nobody remembered writing. The cause? A time zone. Fixing it took one line, and the refund emails that had been going out twice stopped the same evening. Users noticed. Two wrote to say thanks, which never happens. We added a test.';
    expect(verdict(checkDraft({ text: mixed }), 'rhythm').verdict).toBe('pass');
  });
  test('too short to judge says so instead of guessing', () => {
    expect(verdict(checkDraft({ text: 'One line. Two lines.' }), 'rhythm').verdict).toBe('unmeasured');
  });
});

describe('openings', () => {
  test('paragraphs that keep opening the same way are flagged, with each line', () => {
    const text = ['Additionally, the app syncs.', 'Additionally, it exports CSV.', 'Additionally, there is an API.', 'Pricing starts at $9.'].join('\n\n');
    const r = verdict(checkDraft({ text }), 'openers');
    expect(r.verdict).toBe('fix');
    expect(r.findings.map((f) => f.line)).toEqual([1, 3, 5]);
  });
  test('template openers are named even once', () => {
    const r = verdict(checkDraft({ text: "In today's fast-paced world, invoices matter.\n\nPay on time.\n\nSend a reminder after 7 days." }), 'openers');
    expect(r.verdict).toBe('fix');
  });
  test('varied openings pass', () => {
    const r = verdict(checkDraft({ text: 'Pay on time.\n\nLate fees are legal in most US states.\n\nOur reminder goes out on day 7.\n\nWhy 7? Most clients pay within a week of a nudge.' }), 'openers');
    expect(r.verdict).toBe('pass');
  });
});

describe('the swap test: replace the subject, and the page must stop being true', () => {
  test('sentences that would stay true for any city fail', () => {
    const text = 'Miami is a great place to work. Many people enjoy working in Miami. Miami offers a lot of opportunities for professionals.';
    const r = verdict(checkDraft({ text, subject: 'Miami' }), 'swap');
    expect(r.verdict).toBe('fix');
    expect(r.findings.length).toBe(3);
  });
  test('details only this subject has pass', () => {
    const text = "Miami-Dade's minimum wage is $15.69 since September 2025. A desk at a Brickell coworking space costs about $350 a month. The Metromover is free, so many workers downtown skip the car.";
    expect(verdict(checkDraft({ text, subject: 'Miami' }), 'swap').verdict).toBe('pass');
  });
  test('with no subject given, a page with no concrete detail at all still fails', () => {
    const text = Array.from({ length: 6 }, () => 'Good tools help teams work better and achieve more of their goals every single day.').join(' ');
    expect(verdict(checkDraft({ text }), 'swap').verdict).toBe('fix');
  });
});

describe('say it shorter', () => {
  test('wordy phrases come back with the short form', () => {
    const r = verdict(checkDraft({ text: 'In order to save time, we built it due to the fact that people asked. It has the ability to export.' }), 'compress');
    expect(r.verdict).toBe('fix');
    expect(r.findings.map((f) => f.fix)).toEqual(['"in order to" → "to"', '"due to the fact that" → "because"', '"has the ability to" → "can"']);
  });
  test('a sentence over 40 words is flagged', () => {
    const long = `${Array.from({ length: 42 }, (_, i) => `word${i}`).join(' ')}.`;
    expect(verdict(checkDraft({ text: long }), 'compress').findings.some((f) => /words/.test(f.fix))).toBe(true);
  });
});

describe('judgement: what to do, why, and what would change the answer', () => {
  test('a "best" page that never picks fails', () => {
    const text = 'There are many great CRMs. It depends on your needs. You may want to consider several options, and each could work well.';
    const r = verdict(checkDraft({ text, query: 'best crm for freelancers' }), 'judgement');
    expect(r.verdict).toBe('fix');
    expect(r.says).toMatch(/pick|recommend/i);
  });
  test('a pick with a reason and a condition passes', () => {
    const text = 'Pick Folk if you have under 500 contacts, because it imports from Gmail in one click and costs $20 a month. Switch to HubSpot once you need email sequences.';
    expect(verdict(checkDraft({ text, query: 'best crm for freelancers' }), 'judgement').verdict).toBe('pass');
  });
  test('heavy hedging is flagged on any page', () => {
    const text = 'This may help. It might work for some. It could possibly be useful, perhaps, in some cases. Results may vary and it generally depends.';
    expect(verdict(checkDraft({ text }), 'judgement').verdict).toBe('fix');
  });
});

describe('facts need sources (rater guidelines 5.2.3: mildly misleading is Low)', () => {
  test('a number with no source and "studies show" are flagged; a linked one is not', () => {
    const text = '73% of buyers read reviews first. Studies show that speed matters. Mobile is [58% of traffic](https://example.org/report).';
    const r = verdict(checkDraft({ text }), 'facts');
    expect(r.verdict).toBe('fix');
    expect(r.findings.map((f) => f.quote)).toEqual(['73% of buyers read reviews first.', 'Studies show that speed matters.']);
  });
  test("the page's own prices and plain counts are not claims to source", () => {
    expect(verdict(checkDraft({ text: 'Pro costs $9 a month. It has 3 plans and a 14-day trial.' }), 'facts').verdict).toBe('pass');
  });
});

describe('fake freshness', () => {
  const before = '# Best CRMs for 2026\n\nFolk is our pick for small teams. HubSpot suits sales teams.';
  test('only the year changed: flagged, even when the body repeats the new year', () => {
    const was = '# Best CRMs for 2026\n\nOur 2026 pick is Folk for small teams. HubSpot suits sales teams.';
    const r = verdict(checkDraft({ before: was, text: '# Best CRMs for 2027\n\nOur 2027 pick is Folk for small teams. HubSpot suits sales teams.' }), 'fresh');
    expect(r.verdict).toBe('fix');
    expect(r.says).toMatch(/same as the live page/);
  });
  test('a real update passes', () => {
    const text = '# Best CRMs for 2027\n\nAttio is our new pick for small teams: we moved 300 contacts in December and it took ten minutes. HubSpot raised its starter price to $20 in 2027. Folk dropped its free plan.';
    expect(verdict(checkDraft({ before, text }), 'fresh').verdict).toBe('pass');
  });
  test('a year in the title that the page never backs up is flagged even without the old version', () => {
    expect(verdict(checkDraft({ text: '# Best CRMs for 2027\n\nFolk is our pick for small teams.' }), 'fresh').verdict).toBe('fix');
  });
});

describe('information gain: what would the internet lose if this page vanished?', () => {
  const rival = 'A CRM helps you manage customer relationships. It stores contacts and tracks deals. Most CRMs offer a free trial so you can test them first.';
  test('a draft that repeats what already ranks fails', () => {
    const text = 'A CRM helps you manage customer relationships. It stores contacts and tracks deals. Most CRMs offer a free trial so you can test them first.';
    expect(verdict(checkDraft({ text, rivals: [rival] }), 'gain').verdict).toBe('fix');
  });
  test('first-hand numbers nobody else has pass', () => {
    const text = 'We moved 1,200 contacts from Pipedrive to Folk in 40 minutes and lost 3 notes. The import skipped any note longer than 5,000 characters.';
    expect(verdict(checkDraft({ text, rivals: [rival] }), 'gain').verdict).toBe('pass');
  });
  test('without rival pages, a page with no first-hand detail is asked the question', () => {
    const r = verdict(checkDraft({ text: 'A CRM helps you manage customer relationships. It stores contacts and tracks deals.' }), 'gain');
    expect(r.verdict).toBe('fix');
    expect(r.says).toMatch(/vanished|lose/);
  });
});

describe('passages that stand alone', () => {
  test('a section that opens with "It" or "This" is flagged: an AI answer quotes it without the heading above', () => {
    const r = verdict(checkDraft({ text: '## Folk\n\nIt is the easiest to set up.\n\n## HubSpot\n\nHubSpot is free to start.' }), 'passages');
    expect(r.findings.map((f) => f.line)).toEqual([3]);
  });
  test('a long stretch with no heading is flagged', () => {
    const para = `${Array.from({ length: 90 }, () => 'word').join(' ')}.`;
    const text = ['# Guide', para, para, para, para, para].join('\n\n');
    expect(verdict(checkDraft({ text }), 'passages').findings.some((f) => /heading/.test(f.fix))).toBe(true);
  });
});

describe('facts: the edges', () => {
  test('"3 out of 4" is a statistic and needs a source; "5 in 10 minutes" is not', () => {
    expect(verdict(checkDraft({ text: 'Three out of four owners never check their rankings.' }), 'facts').verdict).toBe('fix');
    expect(verdict(checkDraft({ text: 'A new owner can write 5 in 10 minutes.' }), 'facts').verdict).toBe('pass');
    expect(verdict(checkDraft({ text: 'A basic website costs $500 to $3,000 in 2026. Most sold 40 in 2025. Pay $1,200 in 12 parts.' }), 'facts').verdict).toBe('pass');
  });

  test('a short quoted term is talked about, not claimed; a long quote still needs its source', () => {
    expect(verdict(checkDraft({ text: 'Every multiple ("3x") or "studies show" needs a link.' }), 'facts').verdict).toBe('pass');
    expect(verdict(checkDraft({ text: 'He wrote "our sales grew 300% in one month" on the page.' }), 'facts').verdict).toBe('fix');
  });

  test('a number labelled (Bet) or (Measured) passes; "(Bet)" never rescues a vague "studies show"', () => {
    expect(verdict(checkDraft({ text: 'A week may add 10% of the live pages (Bet: our own cap).' }), 'facts').verdict).toBe('pass');
    expect(verdict(checkDraft({ text: 'A week may add 10% of the live pages.' }), 'facts').verdict).toBe('fix');
    expect(verdict(checkDraft({ text: 'Studies show 40% of pages are thin (Bet).' }), 'facts').verdict).toBe('fix');
  });
});

describe('machine phrases', () => {
  test('a quoted bad example is not the page being wordy', () => {
    expect(verdict(checkDraft({ text: 'Bad: "in order to win, you must post". Good: post daily.' }), 'compress').findings).toEqual([]);
    expect(verdict(checkDraft({ text: 'We post daily in order to win.' }), 'compress').findings.map((f) => f.fix)).toEqual(['"in order to" → "to"']);
  });

  test('a phrase inside quotation marks is a quote, not the page talking', () => {
    const quoted = checkDraft({ text: 'Google says there\'s "no magical word count target", so we stopped counting.' });
    expect(verdict(quoted, 'tells').verdict).toBe('pass');
    const own = checkDraft({ text: 'There is a magical word count, and we found it.' });
    expect(verdict(own, 'tells').findings.map((f) => f.fix)).toEqual(['Cut "magical": say the plain thing instead.']);
  });

  test('known machine phrases are flagged with the line', () => {
    const r = verdict(checkDraft({ text: 'Pay on time.\n\nLet us delve into the tapestry of invoicing.' }), 'tells');
    expect(r.verdict).toBe('fix');
    expect(r.findings[0]!.line).toBe(3);
  });
});

describe('the whole report', () => {
  test('a clean, specific, sourced draft is ready', () => {
    const text = [
      '# What a website costs in 2026',
      'A basic website costs $500 to $3,000 in 2026, and a shop with payments starts near $5,000 ([Clutch survey](https://clutch.co/web-designers/pricing)).',
      '## Where the money goes',
      'Design takes half. We billed 40 hours for our last bakery site, and 22 went to photos and layout. Hosting is cheap: $5 a month on Netlify for that one.',
      '## What we would pick',
      'Pick a template if you sell fewer than 20 products, because a custom build costs ten times more and ranks no better. Go custom once your catalogue outgrows the template’s filters.',
    ].join('\n\n');
    const r = checkDraft({ text, query: 'how much does a website cost' });
    expect(r.tests.filter((t) => t.verdict === 'fix').map((t) => t.id)).toEqual([]);
    expect(r.verdict).toBe('ready');
  });

  test('a typical machine draft fails several tests at once and says which first', () => {
    const text = [
      "# The Ultimate Guide to Website Costs in 2027",
      "In today's fast-paced digital landscape, having a website is more important than ever. When it comes to pricing, there are many factors to consider.",
      'Additionally, studies show that 75% of consumers judge a business by its website. Additionally, it is important to note that costs may vary.',
      'Additionally, it depends on your needs. You may want to consider several options, and each could potentially work well for you.',
    ].join('\n\n');
    const r = checkDraft({ text, query: 'how much does a website cost' });
    expect(r.verdict).toBe('fix');
    const failed = r.tests.filter((t) => t.verdict === 'fix').map((t) => t.id);
    for (const id of ['answer', 'openers', 'facts', 'judgement', 'tells', 'fresh'] as TestId[]) expect(failed).toContain(id);
    expect(r.summary.split('\n')[0]).toMatch(/^Fix \d+ of \d+/);
  });
});
