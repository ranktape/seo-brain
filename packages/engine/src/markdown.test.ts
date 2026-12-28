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

test('a broken page is no slower than any other', () => {
  for (const [how, page] of Object.entries(brokenPages(300_000))) {
    const took = stopwatch();
    asMarkdown(page, AT);
    expect([how, took() < 1500]).toEqual([how, true]);
  }
}, 60_000);
