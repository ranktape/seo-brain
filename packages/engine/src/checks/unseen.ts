import type { Crawl } from '../crawl';
import { copyKeeper } from '../plaincopy';
import type { Check } from '../types';

/**
 * A page can arrive empty: its words come later, with JavaScript, and its host has no copy to give us. Then we haven't
 * seen the page. "There's no clear button" about a page we never saw is not a finding, and "your first lines say something
 * real" isn't either. So what rests on its words is left as not checked, like anything else we couldn't measure.
 */

/** What rests on the words and buttons a person sees, and what each one looks at. */
const PEOPLE: Record<string, string> = {
  h1: 'your main heading',
  alts: 'your pictures’ descriptions',
  'category-words': 'whether your page says what you are',
  specialty: 'whether your page says what you do best',
  different: 'what makes you different',
  audience: 'who it is for',
  'price-public': 'your price',
  'five-seconds': 'what people understand in five seconds',
  'one-button': 'your main button',
  proof: 'signs that others use this',
  people: 'who is behind it',
  contact: 'how to reach a person',
  legal: 'your privacy policy and terms',
  reading: 'how easy your first lines are to read',
  'empty-words': 'whether your first lines say something',
  fresh: 'the date in your footer',
};

/** What rests on the words a machine gets. An empty page gives it none, unless the host hands robots a copy we can't see. */
const MACHINES: Record<string, string> = {
  answers: 'questions in your headings',
  facts: 'facts a machine can quote',
  definition: 'the one sentence that says what you are',
  'org-schema': 'who you are, in a form machines read',
  'page-schema': 'what kind of page it is, in a form machines read',
};

/** What a host's plain copy leaves out of a page. Found, it counts; not found, we can't tell. */
const NOT_IN_A_COPY: Record<string, string> = { 'one-button': PEOPLE['one-button']!, 'org-schema': MACHINES['org-schema']!, 'page-schema': MACHINES['page-schema']! };

/** The home page as we have it is an empty box: no words, and no copy of them. */
export const neverSeen = (c: Pick<Crawl, 'home' | 'challenged'>): boolean => Boolean(c.home?.unseen) && !c.challenged;

/** Checks about words we never saw, turned back into questions. Returns how many. */
export function onlyWhatWeSaw(checks: Check[], crawl: Crawl): { checks: Check[]; left: number } {
  const blind = neverSeen(crawl);
  if (!blind && !crawl.home?.fromCopy) return { checks, left: 0 };
  const unseen = !blind ? NOT_IN_A_COPY : copyKeeper(crawl.homeHtml, crawl.host) ? { ...PEOPLE, ...MACHINES } : PEOPLE;
  const why = blind ? 'Your page arrived empty, so we never saw its words. Run the test again once they are in the page itself.' : 'Your page arrives empty, so we read the plain copy your host keeps. This is left out of such a copy, and may well be on your page.';
  let left = 0;
  const out = checks.map((c): Check => {
    const what = Object.hasOwn(unseen, c.id) ? unseen[c.id] : undefined;
    if (!what || c.status === 'unknown' || (!blind && (c.status === 'pass' || (c.status === 'info' && !c.fix)))) return c;
    left++;
    const { fix: _fix, evidence: _evidence, ...rest } = c;
    return { ...rest, status: 'unknown', title: `Not checked: ${what}`, why };
  });
  return { checks: out, left: blind ? left : 0 };
}
