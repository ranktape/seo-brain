import { expect, test } from 'bun:test';
import { leastOf } from './broken.testing';
import { hidesFromGoogle, pageHides, robotsWords } from './listing';

test('only words that take a page out of Google count, and only when they are meant for Google', () => {
  const hidden = ['noindex', 'NOINDEX, nofollow', 'none', 'index, follow noindex', 'googlebot: noindex', 'googlebot : none', 'robots: noindex', '*: noindex', 'max-image-preview: none, noindex', 'otherbot: noindex, googlebot: noindex', 'unavailable_after: 25 Jun 2010 15:00:00 PST, noindex'];
  const listed = ['', 'index, follow', 'all', 'max-image-preview:none', 'max-image-preview: none, max-snippet:-1', 'otherbot: noindex, nofollow', 'nofollow, noarchive', 'unavailable_after: 25 Jun 2099 15:00:00 PST', 'noindexing'];
  expect(hidden.filter((d) => !hidesFromGoogle(d))).toEqual([]);
  expect(listed.filter(hidesFromGoogle)).toEqual([]);
});

test('a page’s robots tags are read whichever way they are written, and not out of comments or scripts', () => {
  const h = (tag?: string) => new Headers(tag ? { 'x-robots-tag': tag } : {});
  const yes = ['<meta name="robots" content="noindex">', "<META content='none' NAME='robots' />", '<meta name=googlebot content=noindex>', '<!-- x --><meta property="og:x" name="robots" content="noindex, follow">'];
  const no = ['<!-- <meta name="robots" content="noindex"> -->', '<script>let t = \'<meta name="robots" content="noindex">\'</script>', '<meta name="robots" content="max-image-preview:none">', '<meta name="description" content="noindex none robots">', '<meta name="otherbot" content="noindex">', '<metadata name="robots" content="noindex">'];
  expect(yes.filter((x) => !pageHides(x, h()))).toEqual([]);
  expect(no.filter((x) => pageHides(x, h()))).toEqual([]);
  expect([pageHides('', h('noindex')), pageHides('', h('otherbot: noindex')), pageHides('', h('max-image-preview:none'))]).toEqual([true, false, false]);
});

test('a page made to waste our time doesn’t', () => {
  for (const bad of ['<!--'.repeat(200_000), '<script '.repeat(100_000), '<meta '.repeat(150_000), `<meta name="robots" content="${'max-'.repeat(200_000)}">`, `<meta ${' '.repeat(900_000)}`]) {
    const work = () => {
      hidesFromGoogle(robotsWords(bad));
      hidesFromGoogle(bad);
    };
    expect(leastOf(400, work)).toBeLessThan(400);
  }
});
