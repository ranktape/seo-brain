import { describe, expect, test } from 'bun:test';
import { bestLines, byLuck, closeness, countUp, hideNames, lineBehind, nameInAddress, pour, readQuestions, readRewrite, readRound, roundsOf, sameQuestion, siteNames, whyNot, type BlindPage } from './blind';
import { leastOf } from './broken.testing';
import { passagesOf } from './passages';
import { claimOf, counts } from './rulebook';

const PHOTO = `# Moments by Mira

Our passion is capturing the moments that matter. Every couple is unique.

## What does a wedding photographer cost?

Most couples pay $2,400 for eight hours with one photographer. A second photographer adds $600.

- Engagement shoot: $350
- Printed album: $280

| Package | Hours | Price |
| --- | --- | --- |
| Small | 4 | $1,300 |
| Full day | 8 | $2,400 |

## About Mira

Mira has photographed 212 weddings in Oregon since 2014.`;

describe('cutting a page into the pieces an answer lifts', () => {
  test('each piece keeps its heading, and a table keeps the names of its columns', () => {
    const p = passagesOf(PHOTO);
    expect(p.map((x) => [x.head, x.kind, x.first])).toEqual([
      ['Moments by Mira', 'text', true],
      ['What does a wedding photographer cost?', 'text', true],
      ['What does a wedding photographer cost?', 'list', false],
      ['What does a wedding photographer cost?', 'table', false],
      ['About Mira', 'text', true],
    ]);
    expect(p[3]!.text).toBe('Package | Hours | Price ; Small | 4 | $1,300 ; Full day | 8 | $2,400');
    expect([p[0]!.at, p.at(-1)!.at]).toEqual([0, 1]);
  });

  test('a long paragraph is cut at a sentence, never inside one, and nothing is lost', () => {
    const long = Array.from({ length: 30 }, (_, i) => `Sentence number ${i} says one plain thing about ovens.`).join(' ');
    const p = passagesOf(long);
    expect(p.length).toBeGreaterThan(1);
    for (const x of p) {
      expect(x.words).toBeLessThanOrEqual(110);
      expect(x.text).toMatch(/^Sentence.*ovens\.$/);
    }
    expect(p.map((x) => x.text).join(' ')).toBe(long);
  });

  test('a draft with its paragraph right under the heading', () => {
    expect(passagesOf('## How long does it take?\nTwo hours for a flat with three rooms.').map((x) => [x.head, x.text])).toEqual([['How long does it take?', 'Two hours for a flat with three rooms.']]);
  });

  test('an empty page has no pieces', () => {
    expect(passagesOf('')).toEqual([]);
    expect(bestLines('anything', '')).toBe('');
  });
});

describe('the lines that go in front of the AI', () => {
  test('the ones about the question, not the ones on top', () => {
    const got = bestLines('how much does a wedding photographer cost', PHOTO);
    expect(got).toContain('$2,400 for eight hours');
    expect(got).not.toContain('212 weddings');
  });

  test('a page that never uses the question’s words is judged by how it opens', () => {
    expect(bestLines('best tax software', PHOTO)).toStartWith('Moments by Mira: Our passion');
  });

  test('a rare word of the question counts for more than one that is everywhere', () => {
    const p = passagesOf('## A\n\nPrice of the plan and price again for you here.\n\n## B\n\nPrice with a refund inside thirty days for everybody.\n\n## C\n\nPrice lists are sent by post every single year.');
    const near = closeness('refund price', p);
    expect(near[1]!).toBeGreaterThan(near[0]!);
    expect(near[1]!).toBeGreaterThan(near[2]!);
  });
});

describe('names off', () => {
  test('the name in an address', () => {
    expect(nameInAddress('https://www.freshbooks.com/pricing')).toBe('freshbooks');
    expect(nameInAddress('https://shop.marks.co.uk/')).toBe('marks');
    expect(nameInAddress('draft.md')).toBe('');
    expect(nameInAddress('http://127.0.0.1:3000/')).toBe('');
  });

  test('however it is written', () => {
    expect(hideNames('FreshBooks, Fresh Books and freshbooks.com. Write to hi@freshbooks.com or https://freshbooks.com/x', ['freshbooks'])).toBe('[name], [name] and [name]. Write to [email] or [link]');
  });

  test('a name that is also a word stays when it is used as a word', () => {
    expect(hideNames('Wave sends a wave of reminders. WAVE is free.', ['wave'])).toBe('[name] sends a wave of reminders. [name] is free.');
    expect(hideNames('Waves and microwaves', ['wave'])).toBe('Waves and microwaves');
  });

  test('a competitor named on your page keeps its name: people ask about it', () => {
    const [g] = pour('is it cheaper than Xero', [{ url: 'https://wave.com', markdown: 'Wave costs half of what Xero costs for the same thing.' }]);
    expect(g!.text).toBe('[name] costs half of what Xero costs for the same thing.');
  });
});

describe('the rounds', () => {
  const pages = ['https://a.com', 'https://b.com', 'https://c.com', 'https://d.com', 'https://e.com'].map((url, i): BlindPage => ({ url, markdown: `Note number ${i} says something plain about ovens.` }));
  const glasses = pour('which oven', pages);

  test('over as many rounds as there are pages, every page stands in every place once', () => {
    const rounds = roundsOf('which oven', glasses, 10, 7);
    for (const five of [rounds.slice(0, 5), rounds.slice(5)]) {
      for (let place = 0; place < 5; place++) expect(five.map((r) => r.order[place]!).sort()).toEqual([0, 1, 2, 3, 4]);
    }
  });

  test('the same seed deals the same rounds, another seed others', () => {
    const orders = (seed: number) => JSON.stringify(roundsOf('q', glasses, 5, seed).map((r) => r.order));
    expect(orders(3)).toBe(orders(3));
    expect(orders(3)).not.toBe(orders(4));
  });

  test('the prompt never says whose note is whose', () => {
    for (const r of roundsOf('which oven', glasses, 5)) expect(r.prompt).not.toMatch(/\.com|yours/i);
  });
});

describe('reading an answer', () => {
  const order = [3, 0, 2];
  test('letters become pages, however they are written', () => {
    expect(readRound('It costs $5 [A]. It is quick [B][C]. **Free** to try [A, C]!', order)).toEqual([
      { text: 'It costs $5', pages: [3] },
      { text: 'It is quick', pages: [0, 2] },
      { text: 'Free to try', pages: [3, 2] },
    ]);
    expect(readRound('It costs $5. [Note B]', order)).toEqual([{ text: 'It costs $5.', pages: [0] }]);
  });

  test('a letter that was never dealt is nobody, and an answer without letters is no round', () => {
    expect(readRound('It costs $5 [Z].', order)).toBeNull();
    expect(readRound('I cannot help with that.', order)).toBeNull();
  });

  test('the line of a note that a sentence was made from', () => {
    const note = 'We love ovens. A pizza oven costs $900 with the stand. Call us any time.';
    expect(lineBehind('A pizza oven with a stand is about $900', note)).toBe('A pizza oven costs $900 with the stand.');
    expect(lineBehind('Totally different subject', note)).toBeNull();
  });
});

describe('the count', () => {
  const pages: BlindPage[] = [
    { url: 'https://mine.com', markdown: 'We love ovens and people who love ovens.', yours: true },
    { url: 'https://a.com', markdown: 'A pizza oven costs $900 with the stand.' },
    { url: 'https://b.com', markdown: 'Ovens vary a lot in price and size.' },
  ];
  const glasses = pour('pizza oven cost', pages);

  test('a page counts once a round, and a round nobody could read is not counted at all', () => {
    const r = countUp('pizza oven cost', pages, glasses, [
      [{ text: 'A pizza oven costs $900', pages: [1] }, { text: 'and the stand is in it', pages: [1, 2] }],
      [{ text: 'About $900 for a pizza oven', pages: [1] }, { text: 'People love ovens', pages: [0] }],
      null,
    ]);
    expect(r.rounds).toBe(2);
    expect(r.pages.map((p) => [p.url, p.picked, p.share])).toEqual([['https://a.com', 2, (0.75 + 0.5) / 2], ['https://mine.com', 1, 0.5 / 2], ['https://b.com', 1, 0.25 / 2]]);
    expect(r.best!.line).toBe('A pizza oven costs $900 with the stand.');
    expect(r.best!.lineIn).toBe(2);
    expect(r.you!.yours).toBe(true);
  });
});

describe('was it luck', () => {
  const same = (v: number, n = 10) => Array<number>(n).fill(v);
  test('a rise in every round is not, a rise in one is, and no rise always is', () => {
    expect(byLuck(same(0), same(0.3))).toBeLessThan(0.001);
    expect(byLuck([0, 0.2, 0, 0.3, 0.1], [0.2, 0, 0.3, 0.1, 0.1])).toBeGreaterThan(0.3);
    expect(byLuck(same(0.2), same(0.2))).toBe(1);
    expect(byLuck(same(0.3), same(0.1))).toBe(1);
  });

  test('against a case small enough to count by hand', () => {
    // Two rounds without, then two with: of the six ways to draw four rounds in two pairs, one gives a gap this wide.
    expect(byLuck([0, 0], [0.5, 0.5], 20_000)).toBeCloseTo(1 / 6, 1);
  });

  test('used in nearly every round before and after, yet far more of the answer', () => {
    expect(byLuck([0.1, 0.2, 0, 0.1, 0.2, 0.1, 0, 0.1, 0.2, 0.1], [0.3, 0.4, 0.3, 0.25, 0.4, 0.3, 0.3, 0.5, 0.3, 0.4])).toBeLessThan(0.001);
  });
});

describe('why', () => {
  const winner = 'Most couples pay $2,400 for eight hours with one wedding photographer. A second photographer adds $600.';
  test('says what anyone can check by reading the two', () => {
    const r = whyNot('how much does a wedding photographer cost', 'A seamless experience for your big day. Contact us for a personalised quote.', winner);
    expect(r.map((x) => x.id)).toEqual(['price', 'empty', 'ask', 'words']);
    expect(r[0]!.says).toStartWith('You were asked what it costs');
    expect(r[3]!.says).toContain('“wedding”, “photographer”');
    // No advice without a claim in the rulebook that still counts.
    for (const x of r) expect(counts(claimOf(x.because)!, '2026-12-27')).toBe(true);
  });

  test('hedging, and a year that has passed', () => {
    const r = whyNot('wedding photographer cost', 'In 2022 a wedding photographer cost maybe $2,000, but it depends and could be more.', 'In 2026 a wedding photographer cost is $2,400.', 2026);
    expect(r.map((x) => x.id)).toEqual(['hedge', 'old']);
    expect(r[0]!.says).toBe('Yours says “maybe”, “depends”, “could be” where theirs is certain.');
    expect(r[1]!.says).toBe('The newest year in your lines is 2022. Theirs is 2026.');
  });

  test('says nothing when nothing is worse', () => {
    expect(whyNot('how much does a wedding photographer cost', winner, winner)).toEqual([]);
  });
});

describe('the rewrite', () => {
  test('a number or a name that is not on the page is caught', () => {
    const r = readRewrite('Mira charges $2,400 for eight hours, and Vogue called her work 98% perfect.\n\nMISSING: how long until the photos arrive; travel outside Oregon', PHOTO);
    expect(r.invented).toEqual(['98', 'Vogue']);
    expect(r.missing).toEqual(['how long until the photos arrive', 'travel outside Oregon']);
    expect(r.text).toEndWith('98% perfect.');
  });

  test('the same number written another way is the same number', () => {
    const r = readRewrite('It is $2400.00 for 8 hours. A second photographer adds $600.\nMISSING: nothing', PHOTO);
    expect(r.invented).toEqual([]);
    expect(r.missing).toEqual([]);
  });
});

test('three questions, without the numbers and the quotes, and none that already knows your name', () => {
  expect(readQuestions('1. how much does a wedding photographer cost\n2. "wedding photographer near Portland Oregon"\n\n- who photographs small weddings\nSure!')).toEqual([
    'how much does a wedding photographer cost',
    'wedding photographer near Portland Oregon',
    'who photographs small weddings',
  ]);
  expect(readQuestions('what does Fresh Books cost\ninvoice app for freelancers', ['freshbooks'])).toEqual(['invoice app for freelancers']);
});

test('the name a site gives itself is hidden too, unless the question says it', () => {
  const names = siteNames('<head><meta content="Mira Weddings" property="og:site_name"><meta name="application-name" content="Mira"></head>');
  expect(names).toEqual(['Mira Weddings', 'Mira']);
  const mine = { url: 'https://hello.example/', markdown: 'Mira Weddings takes $1,900 for eight hours in Leeds. MiraWeddings answers within a day.', names };
  expect(pour('wedding photographer cost leeds', [mine])[0]!.text).toBe('[name] takes $1,900 for eight hours in Leeds. [name] answers within a day.');
  expect(pour('is mira weddings worth the cost', [{ ...mine, names: ['Mira Weddings'] }])[0]!.text).toContain('Mira Weddings takes $1,900');
});

test('a question with your name in it goes, however it is written, and a name that is the subject stays', () => {
  expect(readQuestions('is mira weddings any good\nwedding photographer cost leeds', ['Mira Weddings'])).toEqual(['wedding photographer cost leeds']);
  const all = 'wedding photographer cost leeds\nwedding photographer for two hours\nhow to pose for a photo';
  expect(readQuestions(all, ['weddingphotographer'])).toHaveLength(3);
});

test('one question in two ways is one question', () => {
  expect(sameQuestion('how much does a wedding photographer cost', 'cost of a wedding photographer')).toBe(true);
  expect(sameQuestion('best invoice app', 'invoice app for freelancers')).toBe(false);
});

test('a page made to waste our time doesn’t, when its name is read', () => {
  for (const bad of ['<meta '.repeat(150_000), `<meta ${' '.repeat(900_000)}`, `<meta property="og:site_name" ${'content='.repeat(100_000)}>`]) {
    expect(leastOf(400, () => siteNames(bad))).toBeLessThan(400);
  }
});
