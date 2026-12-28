/**
 * For tests: pages broken in the ways that make a reader go over the same text again and again. Some are honest and only
 * dense (a page of nothing but links), and those must be read whole.
 */
export function brokenPages(size: number): Record<string, string> {
  const fill = (s: string) => s.repeat(Math.ceil(size / s.length));
  const out: Record<string, string> = {};
  const TAGS = ['a', 'title', 'script', 'style', 'svg', 'h1', 'h2', 'p', 'div', 'nav', 'li', 'ul', 'table', 'td', 'tr', 'button', 'form', 'noscript', 'template', 'textarea', 'select', 'option', 'iframe', 'main', 'footer', 'header', 'pre', 'code', 'head', 'body', 'url', 'loc', 'entry', 'item', 'custom-tag'];
  for (const t of TAGS) {
    out[`<${t}> never closed`] = fill(`<${t}>`);
    out[`<${t} never ended`] = fill(`<${t} `);
  }
  for (const t of ['div', 'span', 'ul', 'svg']) out[`<${t}> inside itself`] = fill(`<${t}>`) + fill(`</${t}>`);
  out['</div> only'] = fill('</div>');
  for (const [n, s] of Object.entries({ '<': '<', '</': '</', '<!': '<!', '<!--': '<!--', '<![CDATA[': '<![CDATA[', '&': '&', '&amp': '&amp', '&#': '&#', '{': '{', '[': '[', '(': '(', '"': '"', "'": "'", '=': '=', '>': '>', '-->': '-->' })) out[`${n} again and again`] = fill(s);
  for (const [n, s] of Object.entries({ spaces: ' ', 'new lines': '\n', slashes: '/', letters: 'a', digits: '1', dots: '.', commas: '1,', dashes: '-', 'word dots': 'a.', at: 'a@' })) {
    out[`${n}, then x`] = `<html><body><p>${fill(s)}x</p></body></html>`;
    out[`${n} in a link`] = `<html><head><title>t</title></head><body><a href="${fill(s)}x">t</a></body></html>`;
    out[`${n} in a tag`] = `<html><head><meta name="description" content="${fill(s)}x"><link rel="icon" href="${fill(s)}x"></head><body>x</body></html>`;
    out[`${n} in the title`] = `<html><head><title>${fill(s)}x</title></head><body><h1>${fill(s)}x</h1></body></html>`;
  }
  out['one tag of a thousand parts'] = `<script ${fill('type="application/ld+json" ')}`;
  out['one meta of a thousand parts'] = `<meta ${fill('name="description" content="x" ')}`;
  out['one link of a thousand parts'] = `<link ${fill('rel="icon" href="x" ')}`;
  out['one a of a thousand parts'] = `<a ${fill('href="x" ')}`;
  out['links'] = `<html><body>${fill('<a href="/x">x</a>')}</body></html>`;
  out['metas'] = `<html><head>${fill('<meta name="a" content="b">')}</head></html>`;
  out['headings'] = `<html><body>${fill('<h2>what is it</h2><p>it</p>')}</body></html>`;
  out['a table'] = `<table>${fill('<tr><td>1</td></tr>')}</table>`;
  out['a list'] = `<ul>${fill('<li>x')}</ul>`;
  out['ld+json, broken'] = `<script type="application/ld+json">${fill('{"a":[')}</script>`;
  return out;
}

/**
 * Milliseconds the processor gave to our work since this was called. The clock on the wall also counts what the
 * computer did for others: a photo scan on 25 Dec 2026 made a read of 49 ms "take" 499.
 */
export const stopwatch = () => {
  const from = process.cpuUsage();
  return () => {
    const { user, system } = process.cpuUsage(from);
    return (user + system) / 1000;
  };
};

/**
 * The least this work took in up to five tries, and no further than the first one under `limit`. A busy computer hands work to its
 * slow cores, and sweeps up after the tests before on others, and 47 ms are 400: that passes. A page that makes us hang does it every time, and still fails.
 */
export function leastOf(limit: number, work: () => void, tries = 5): number {
  let least = Infinity;
  for (let i = 0; i < tries && least >= limit; i++) {
    Bun.gc(true);
    const took = stopwatch();
    work();
    least = Math.min(least, took());
    if (least > limit * 10) break;
  }
  return least;
}
