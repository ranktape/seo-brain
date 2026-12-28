import { describe, expect, test } from 'bun:test';
import { holeCard } from './blindcard';
import { inventedIn } from './blind';
import { brokenPages, stopwatch } from './broken.testing';
import { bestChances, linksOutOf, mayLink, readLetter, readSorted, spotFor, type LinkChance } from './linkers';
import { alike, factsFor, filled, meansOther, nobodySays, notesFor, onThePage, openingLine, openingOf, openness, readAbout, readAnswers, readNeeds, readPage, readPicks, readSeeds, typedQuestions, widestFirst, type Need, type Opening } from './unanswered';

const words = 'Send it the same day the work is done, and keep a copy for yourself in the same folder as the quote. ';
const PAGES = [
  { url: 'https://bank.example/iban', title: 'What an IBAN is', markdown: `# What an IBAN is\n\nAn IBAN has up to 34 letters and numbers and names one account.\n\n${words.repeat(3)}` },
  { url: 'https://tips.example/invoice', title: 'How to write an invoice', markdown: `# How to write an invoice\n\nPut your bank details at the bottom, under the total.\n\n## Is it safe?\n\nWe will tell you whether that is safe in this guide.\n\n${words.repeat(3)}` },
];
const NEEDS: Need[] = [
  { ask: 'where do bank details go on an invoice', like: 'Put them at the bottom.' },
  { ask: 'Is it safe to send my account number by email?', like: 'Yes, nobody can take money with it alone.' },
];

describe('what people type', () => {
  test('questions and long phrases stay, each need once; what only another site can give goes', () => {
    expect(typedQuestions(['invoice', 'how to write an invoice', 'write an invoice how', 'invoice login page for sole traders', 'free invoice app for sole traders', 'is it ok', 'how to fix invoice reddit'])).toEqual(['how to write an invoice', 'free invoice app for sole traders']);
  });

  test('an AI’s list of subjects: no numbers, no quotes, no sentences', () => {
    expect(readSeeds('1. "Late invoice"\n- shopify seo\n* shopify seo\nThis is a long sentence about what the website does for people.\n')).toEqual(['late invoice', 'shopify seo']);
  });

  test('picks lie apart: one search in eight other words is one page one', () => {
    const typed = ['free invoicing software for contractors', 'free invoicing software for sole traders', 'how to get invoices paid faster', 'free invoicing software for freelancers', 'what is a late fee on an invoice', 'can i charge interest on unpaid bills'];
    expect(alike(typed[0]!, typed[1]!)).toBe(true);
    expect(readPicks('1, 2, 3, 4, 5, 6, 99', typed)).toEqual([typed[0], typed[2], typed[4], typed[5]] as string[]);
    // Three at least, or there would be nothing to compare.
    expect(readPicks('1,2,4', typed)).toHaveLength(3);
    expect(readPicks('none of them', typed)).toEqual([]);
  });
});

describe('what the asker needs', () => {
  test('the question itself comes first, then what stands behind it', () => {
    const got = readNeeds('#1 how to write an invoice\n- answer | Put your name on top.\n- Where do bank details go? | At the bottom.\n- **Is it safe to email it?** | "Yes."\n#2 late fee\n- Charge 2% a month. | It is usual.\n- How much may I charge? | At most 8%.', ['how to write an invoice', 'what is a late fee']);
    expect(got[0]).toEqual([{ ask: 'how to write an invoice', like: 'Put your name on top.' }, { ask: 'Where do bank details go?', like: 'At the bottom.' }, { ask: 'Is it safe to email it?', like: 'Yes.' }]);
    // The example answer written out where "answer" should stand is no need.
    expect(got[1]!.map((n) => n.ask)).toEqual(['what is a late fee', 'How much may I charge?']);
    expect(got[1]![0]!.like).toContain('Charge 2% a month.');
  });

  test('an answer nobody can read gives nothing to look for, not one lonely need', () => {
    expect(readNeeds('I am sorry, I cannot help with that.', ['a question here', 'another one here'])).toEqual([[], []]);
  });
});

describe('who answers it', () => {
  test('each need gets the lines that come nearest, by its own words or by those of an answer', () => {
    const [bank, tips] = notesFor(NEEDS, PAGES);
    expect(tips!.text).toContain('Put your bank details at the bottom');
    expect(bank!.text).toContain('names one account');
  });

  test('words that are not on the page do not count, whoever says they are', () => {
    const notes = notesFor(NEEDS, PAGES);
    const got = readAnswers('about: A, B\n1: [B] "Put your bank details at the bottom"; [A] "Bank details go at the top of the page"\n2: [B] "It is perfectly safe to send it by email"', 2, notes);
    expect(got).toEqual([[{ page: 1, words: 'Put your bank details at the bottom' }], []]);
  });

  test('the right words under the wrong letter are given to the page they stand on', () => {
    expect(readAnswers('1: [A] "Put your bank details at the bottom, under the total."\n2: none', 2, notesFor(NEEDS, PAGES))[0]).toEqual([{ page: 1, words: 'Put your bank details at the bottom, under the total.' }]);
  });

  test('two pieces of one page, and a word too few', () => {
    expect(onThePage('Put your bank details … under the total', PAGES[1]!.markdown)).toBe(true);
    expect(onThePage('Put your bank details … before the total', PAGES[1]!.markdown)).toBe(false);
    expect(onThePage('…', PAGES[1]!.markdown)).toBe(false);
    expect(onThePage('safe', PAGES[1]!.markdown)).toBe(false);
  });

  test('which pages mean the same thing by it', () => {
    expect(readAbout('about: A, C\n1: none', 3)).toEqual([0, 2]);
    expect(readAbout('**about:** none', 3)).toEqual([]);
    expect(readAbout('1: none', 3)).toBeNull();
  });
});

const seen = (by: number[], extra: Partial<Opening> = {}): Opening => ({
  question: 'q', needs: by.map((n, i) => ({ ask: `need ${i}?`, by: Array.from({ length: n }, (_, k) => ({ url: `https://p${k}.example/`, words: 'w' })), yours: null })),
  pages: Array.from({ length: 6 }, (_, k) => ({ url: `https://p${k}.example/`, kind: 'guide' as const })), missed: [], place: null, about: 6, open: openness(by.map((n) => ({ ask: '', by: Array.from({ length: n }, () => ({ url: '', words: '' })), yours: null }))), ...extra,
});

describe('the hole', () => {
  test('your own words never fill it for the others', () => {
    const o = openingOf('q', NEEDS, [[{ page: 1, words: 'x' }], [{ page: 2, words: 'Nobody can take money with it.' }]], [...PAGES, { url: '', markdown: '', yours: true }], { about: [0, 1, 2] });
    expect(o.pages).toHaveLength(2);
    expect(nobodySays(o)).toEqual([{ ask: NEEDS[1]!.ask, by: [], yours: 'Nobody can take money with it.' }]);
    expect(o.about).toBe(2);
    expect(openingLine(o)).toBe('None of the 2 pages says: Is it safe to send my account number by email?');
  });

  test('the question itself weighs double, one page alone is half a hole, and all said is none', () => {
    expect(openness(seen([0, 3, 3]).needs)).toBeCloseTo(0.5);
    expect(openness(seen([3, 0, 3]).needs)).toBeCloseTo(0.25);
    expect(openness(seen([3, 1, 3]).needs)).toBeCloseTo(0.1);
    expect(openness(seen([3, 3, 3]).needs)).toBe(0);
    expect(openness([])).toBe(0);
  });

  test('pages that could not be opened make a hole smaller: the answer may stand there', () => {
    const half = openingOf('q', NEEDS, [[], []], PAGES, { missed: ['x (answered 403)', 'y (answered 403)'] });
    expect([openingOf('q', NEEDS, [[], []], PAGES).open, half.open]).toEqual([1, 0.5]);
  });

  test('widest first; another meaning behind them, a failed one last', () => {
    const [small, wide, other, failed] = [seen([3, 0, 3]), seen([0, 0, 3]), seen([0, 0, 0], { about: 2 }), seen([], { failed: 'no pages' })];
    expect(meansOther(other)).toBe(true);
    expect(meansOther(seen([1], { about: null }))).toBe(false);
    expect(widestFirst([failed, other, small, wide])).toEqual([wide, small, other, failed]);
  });

  test('the picture: an empty row for what nobody says, and a long need over two lines', () => {
    const o = seen([2, 0]);
    o.needs[1]!.ask = 'Which bank details does somebody in another country need from me <before> they can pay the invoice I sent?';
    const svg = holeCard(o);
    expect(svg.match(/class="hole"/g)).toHaveLength(1);
    expect(svg.match(/class="on"/g)).toHaveLength(2);
    expect(svg.match(/class="off"/g)).toHaveLength(10);
    expect(svg).toContain('&lt;before&gt;');
    expect(svg).not.toContain('…');
  });
});

describe('the page that fills it', () => {
  test('only passages that speak to a need are facts for it', () => {
    const site = [{ url: 'https://me.example/', title: 'Invoices', markdown: `# Invoices\n\nWe send the account number by email on every invoice, and in nine years nobody took money with it.\n\n# Our dog\n\nThe dog is called Bruno and likes the garden very much in summer.` }];
    const facts = factsFor('is it safe to send an account number by email', [], site);
    expect(facts).toContain('in nine years nobody took money');
    expect(facts).not.toContain('Bruno');
  });

  test('the page, what is missing, and what was made up', () => {
    const got = readPage('Here it is:\n# Is it safe?\n\nYes. In nine years nobody took money, says Barclays.\n\nMISSING: what to do after a fraud; nothing', 'In nine years nobody took money.');
    expect(got.markdown.startsWith('# Is it safe?')).toBe(true);
    expect(got.missing).toEqual(['what to do after a fraud']);
    expect(got.invented).toEqual(['Barclays']);
  });

  test('a number in words is a number: “within two weeks” was never said', () => {
    expect(inventedIn('It takes two weeks.', 'It takes a while.')).toEqual(['two']);
    expect(inventedIn('It takes two weeks.', 'It takes 2 weeks.')).toEqual([]);
    expect(inventedIn('There are two ways to do it.', 'Do it so, or so.')).toEqual([]);
  });

  test('a form: what was filled in, and nothing where the line was left', () => {
    expect(filled('# q\n\nintro\n\n## How long?\n\nFour days.\n\n## How much?\n\n(your answer)\n')).toBe('How long?\n\nFour days.');
  });
});

describe('who has a reason to link', () => {
  test('links in the writer’s own words; a menu, a share button and the own site are none', () => {
    const html = `<body><nav><a href="https://menu.example/">m</a></nav><article><p><a href="https://source.example/a">a</a> <a href="https://www.source.example/b">b</a> <a rel="nofollow noopener" href="https://paid.example/">p</a>
      <a href="https://x.com/share">x</a> <a href="/more">more</a> <a href="https://blog.tips.example/">ours</a> <a href="mailto:a@b.example">mail</a></p><footer><a href="https://foot.example/">f</a></footer></article></body>`;
    expect(linksOutOf(html, 'https://tips.example/invoice')).toEqual({ followed: ['source.example'], held: ['paid.example'] });
    expect(linksOutOf(`<meta name="robots" content="index, nofollow">${html}`, 'https://tips.example/').followed).toEqual([]);
  });

  test('a broken or hostile page is read in good time', () => {
    for (const [how, bad] of Object.entries(brokenPages(300_000))) {
      const took = stopwatch();
      linksOutOf(bad, 'https://tips.example/');
      expect([how, took() < 3000]).toEqual([how, true]);
    }
  }, 60_000);

  test('somebody wrote it for readers: not a shop, not a manual', () => {
    expect([mayLink('guide'), mayLink('shop'), mayLink('tool')]).toEqual([true, false, false]);
    expect([mayLink('guide', 'https://learn.microsoft.com/en-us/x'), mayLink('guide', 'https://stape.io/docs/x'), mayLink('guide', 'https://stape.io/blog/docs-tips')]).toEqual([false, false, true]);
  });

  test('pages that link to others first, then what moves you furthest; one that links already is left out', () => {
    const c = (url: string, followed: number, place: number | null, is: 'new' | 'there' | 'hides' = 'new'): LinkChance => ({ url, title: '', lacks: ['x'], spot: '', out: { followed: Array(followed).fill('a.example'), held: [] }, link: { is, ...(place ? { then: { place } } : {}) } });
    expect(bestChances([c('quiet', 0, 10), c('far', 2, 900), c('near', 1, 200), c('hidden', 3, null, 'hides'), c('has', 5, 1, 'there')]).map((x) => x.url)).toEqual(['near', 'far', 'hidden', 'quiet']);
  });

  test('the spot is a sentence somebody wrote, not a list of other posts', () => {
    const page = { url: 'u', markdown: `# T\n\n- Is it safe to send my account number by email today\n- Is it safe to send my account number by phone\n\nAn account number stands on every cheque you have ever signed, and on most invoices you send by post.` };
    expect(spotFor(NEEDS[1]!, page)).toStartWith('An account number stands on every cheque');
    expect(spotFor({ ask: 'quantum chess?', like: '' }, page)).toBe('');
  });

  test('a mail with something nobody said is thrown away', () => {
    expect(readLetter('Hi,\n\nIn nine years nobody took money.\n\n(your name)', 'In nine years nobody took money. (your name)')).toContain('nine years');
    expect(readLetter('Hi,\n\n87% of people worry.\n\n(your name)', 'In nine years nobody took money.')).toBe('');
    expect(readLetter('I can’t write that.', '')).toBe('');
  });

  test('which pages belong to a rival', () => {
    expect([...readSorted('A, C', 3)]).toEqual([0, 2]);
    expect([...readSorted('None', 3)]).toEqual([]);
  });
});
