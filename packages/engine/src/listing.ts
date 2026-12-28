/**
 * Does a page ask Google not to list it? One reader for every place that says so: asking for "noindex" anywhere in the
 * words called pages hidden that only limit a preview ("max-image-preview: none") or shut out another robot
 * ("otherbot: noindex"), and missed the ones that say "none", which hides a page too.
 */
export function hidesFromGoogle(directives: string): boolean {
  let forGoogle = true;
  const said = directives
    .slice(0, 4000)
    .toLowerCase()
    .replace(/\s+/g, ' ')
    .replace(/ ?: ?/g, ':')
    .replace(/(?:max-[a-z-]+|unavailable_after):[^ ,]*/g, ' ');
  for (const part of said.split(/[ ,]+/)) {
    // A robot's name before a colon says who the words after it are for.
    const named = /^([a-z*][\w*-]*):(.*)$/.exec(part);
    if (named) forGoogle = ['googlebot', 'robots', '*'].includes(named[1]!);
    const word = named ? named[2] : part;
    if (forGoogle && (word === 'noindex' || word === 'none')) return true;
  }
  return false;
}

const NAME = /[\s"'/]name\s*=\s*["']?\s*(?:robots|googlebot)\s*["'\s/>]/i;
const CONTENT = /[\s"'/]content\s*=\s*(?:"([^"]*)"|'([^']*)'|([^\s"'>]+))/i;

/** The words of a page's own robots tags. What is inside a comment or a script is no tag. */
export function robotsWords(html: string): string {
  const out: string[] = [];
  const next = /<!--|<script(?=[\s/>])|<meta(?=[\s/>])/gi;
  for (let m = next.exec(html); m; m = next.exec(html)) {
    const what = m[0].toLowerCase();
    if (what !== '<meta') {
      const end = what === '<!--' ? html.indexOf('-->', m.index + 4) : html.slice(m.index).search(/<\/script/i) + m.index;
      if (end <= m.index) break;
      next.lastIndex = end + 1;
      continue;
    }
    const tag = html.slice(m.index, m.index + 1200).split('>', 1)[0] + '>';
    if (!NAME.test(tag)) continue;
    const c = CONTENT.exec(tag);
    if (c) out.push(c[1] ?? c[2] ?? c[3] ?? '');
  }
  return out.join(' ');
}

/** The same question of a whole answer: its page and its X-Robots-Tag header. */
export const pageHides = (html: string, headers: Headers): boolean => hidesFromGoogle(headers.get('x-robots-tag') ?? '') || hidesFromGoogle(robotsWords(html));
