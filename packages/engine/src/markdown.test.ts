import { expect, test } from 'bun:test';
import { brokenPages, stopwatch } from './broken.testing';
import { asMarkdown } from './markdown';

const AT = 'https://a.example/pricing/';

test('a page in plain words: headings, lists, tables, code and links that work anywhere', () => {
  const page = `<html><head><title>t</title><style>p{}</style></head><body><nav><a href="/">Home</a></nav><main>
    <h1>Blue <em>shoes</em></h1><p>From <strong>$40</strong>. <a href="/sizes">See sizes</a>, or <a href="#x">jump</a>.</p>
    <ul><li>One<ul><li>Inside one</li></ul></li><li><button>Do they run small?</button><div>Half a size.</div></li></ul>
    <ol><li>First</li><li>Then</li></ol>
    <table><tr><th>Size</th><th>In stock</th></tr><tr><td>8</td><td>Yes | no</td></tr></table>
    <pre><code>npm i shoes\n  --save</code></pre><blockquote><p>They fit.</p></blockquote>
    <details><summary>Can I send them back?</summary><p>Yes, for 30 days.</p></details>
    <div><strong>86% fewer</strong><span>returns</span></div>
    <button>Copy</button><svg><text>drawn</text></svg><p hidden>secret</p><div aria-hidden="true">a drawing</div><script>var a</script>
  </main><footer>the foot</footer></body></html>`;
  expect(asMarkdown(page, AT)).toBe(`# Blue *shoes*

From **$40**. [See sizes](https://a.example/sizes), or jump.

- One
  - Inside one
- Do they run small? Half a size.

1. First
2. Then

| Size | In stock |
| --- | --- |
| 8 | Yes \\| no |

\`\`\`
npm i shoes
  --save
\`\`\`

> They fit.

### Can I send them back?

Yes, for 30 days.

**86% fewer** returns
`);
});

test('a term keeps its value beside it, and a menu that only jumps about the page is left out', () => {
  const page = `<body><main><details><summary>Jump to</summary><nav><a href="#a">A</a></nav></details>
    <dl><div><dt>Search</dt><dd><i style="width:80%"></i><b>26.6</b></dd></div><div><dt>AI | assistants</dt><dd>0.6</dd></div></dl>
    <dl><dt>Open</dt><dd>9 to 5</dd><dd>closed on Sunday</dd><dt>Price</dt></dl>
    <details><summary>Can I send them back?</summary><p>Yes.</p></details></main></body>`;
  expect(asMarkdown(page, AT)).toBe(`- Search: **26.6**
- AI | assistants: 0.6

- Open: 9 to 5; closed on Sunday
- Price

### Can I send them back?

Yes.
`);
});

test('two bold parts in one line each keep their own stars', () => {
  const page = '<main><p><b>Fast</b> to load, <b>safe</b> to keep and <b>2</b> clicks away.</p><p>One <b>very <em>big</em> thing</b> and <b>another</b>one.</p></main>';
  expect(asMarkdown(page, AT)).toBe('**Fast** to load, **safe** to keep and **2** clicks away.\n\nOne **very *big* thing** and **another** one.\n');
});

test('a table drawn out of plain boxes is still a table when it says so', () => {
  const page = `<main><div role="table"><p aria-hidden="true">a scale</p><div role="rowgroup"><div role="row"><span role="columnheader">Plan</span><span role="columnheader">Price</span></div></div>
    <div role="row"><span role="cell">Small</span><i aria-hidden="true">|||</i><span role="cell"><b>$10</b></span></div></div>
    <div role="grid"><div role="row"><p>no cells here, so it is read as it stands</p></div></div></main>`;
  expect(asMarkdown(page, AT)).toBe('| Plan | Price |\n| --- | --- |\n| Small | **$10** |\n\nno cells here, so it is read as it stands\n');
});

test('a broken page is no slower than any other', () => {
  for (const [how, page] of Object.entries(brokenPages(300_000))) {
    const took = stopwatch();
    asMarkdown(page, AT);
    expect([how, took() < 1500]).toEqual([how, true]);
  }
}, 60_000);
