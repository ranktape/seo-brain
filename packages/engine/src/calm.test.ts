import { describe, expect, test } from 'bun:test';
import { brokenPages, stopwatch } from './broken.testing';
import { calm } from './calm';
import { parsePage } from './html';

const AT = 'https://a.example/x';
const base = { status: 200, ms: 1, xRobots: '', contentType: 'text/html', finalUrl: AT, depth: 0 };
const took = (work: () => unknown) => {
  const ms = stopwatch();
  work();
  return ms();
};

describe('a page that would hold up every reader', () => {
  test('is read in good time however it is broken, at the biggest size we open', () => {
    const slow: string[] = [];
    for (const [how, page] of Object.entries(brokenPages(1_000_000))) {
      // A hundred thousand letters of the worst of these took 3.6 seconds; ten times that, minutes.
      const ms = took(() => parsePage(page, AT, base));
      if (ms > 2500) slow.push(`${how}: ${Math.round(ms)} ms`);
    }
    expect(slow).toEqual([]);
  }, 60_000);

  test('looking for the trouble costs next to nothing itself', () => {
    const worst = Math.max(...Object.values(brokenPages(3_000_000)).map((page) => took(() => calm(page))));
    expect(worst).toBeLessThan(700);
  }, 30_000);

  test('what comes before the trouble is still read', () => {
    const page = `<html><head><title>Blue shoes</title></head><body><h1>Shoes in blue</h1><p>All sizes.</p>${'<title>'.repeat(40_000)}`;
    const f = parsePage(page, AT, base);
    expect([f.title, f.h1]).toEqual(['Blue shoes', ['Shoes in blue']]);
  });
});

describe('a page like any other is handed on exactly as it came', () => {
  const body = (what: string, times: number) => `<html><head><title>t</title></head><body>${what.repeat(times)}</body></html>`;
  const honest: Record<string, string> = {
    'a long article': body('<p>Some <b>bold</b> words and <a href="/x">a link</a>.</p>\n', 8000),
    'a list whose items are never closed, as in 1996': `<ul>${'<li>an item in a list of many'.repeat(2500)}</ul>`,
    'a table without a single end tag in its rows': `<table>${'<tr><td>1<td>2'.repeat(1500)}</table>`,
    'a drawing of thousands of small tags': body('<circle cx="1" cy="2" r="3"/><use href="#a"/><path d="M0 0">', 9000),
    'boxes ninety deep, a hundred times': body('<div>'.repeat(90) + 'x' + '</div>'.repeat(90), 100),
    'a script full of sums that look like links': body(`<script>${'for(i=0;i<a;i++)if(b<p&&c<s)x=i<b;'.repeat(300)}</script><p>x</p>`, 20),
    'text with stray signs': body('<p>5 < 6 && 7 > 3, a <- b --> c</p>', 5000),
    'a picture kept inside the page': body(`<img src="data:image/png;base64,${'iVBORw0KGgo'.repeat(40_000)}">`, 3),
    'pages in capitals': body('<DIV><P>Loud</P></DIV>', 6000),
  };
  for (const [what, page] of Object.entries(honest)) test(what, () => expect(calm(page) === page).toBe(true));

  test('code and lists of data, with pages in their text', () => {
    const list = JSON.stringify(Array.from({ length: 900 }, (_, i) => ({ id: i, text: `<p>First thing.<p>Second thing, <i>said</i> twice.<p>${'words '.repeat(60)}` })));
    expect(calm(list, 'application/json') === list).toBe(true);
    const code = 'for(var n=0;n<e.length;n++)t<r&&(r=t),o<a?i<s:u<c,x=>x>0;'.repeat(20_000);
    expect(calm(code, 'application/javascript') === code).toBe(true);
  });
});

test('a long honest page is read at once, with every link where it stands', () => {
  // An RFC, a long article: each link once had everything before it read again (4.9 seconds for one, 56 for another).
  const page = `<html><head><title>Long</title></head><body><nav><a href="/home">Home</a></nav><h1>Long</h1>${'<p>Words and <a href="/a">a link</a> and more <b>Words</b> after it, for a good while longer than that.</p>'.repeat(15_000)}<footer><a href="/end">End</a></footer></body></html>`;
  let f = parsePage('<p>x</p>', AT, base);
  expect(took(() => (f = parsePage(page, AT, base)))).toBeLessThan(2500);
  expect(f.links.length).toBe(15_002);
  expect([f.links[0]!.place, f.links[1]!.place, f.links.at(-1)!.place]).toEqual(['nav', 'main', 'footer']);
  expect(f.words).toBe(15_000 * 16 + 3);
});
