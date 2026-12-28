/**
 * What a page is for, and whether a claim about it holds. The checks ask here before they say a page has a fault: a
 * page left out of search on purpose, page 4 of a list, or a second address of the same page has none.
 */
import { parsePage } from './html';
import type { FetchResult } from './http';
import { pageHides } from './listing';
import type { PageFacts } from './types';

const pathOf = (u: string): string => {
  try {
    return new URL(u).pathname.replace(/\/+$/, '') || '/';
  } catch {
    return u;
  }
};

/** Pages behind a door, or after a sale. Hiding these is correct. */
export const PRIVATE_PAGE = /\/(login|log-in|signin|sign-in|signup|sign-up|register|account|accounts|dashboard|admin|app|checkout|cart|thank|thanks|thank-you|success|confirm|verify|reset|unsubscribe|license|licence|activate|activation|keyhelp|search|404)(\/|$)/i;
/** The small print. Many owners keep it out of search on purpose, and nobody is meant to find the site through it. */
export const SMALL_PRINT =
  /\/(?:legal|policies)(?:\/|$)|\/(?:privacy|terms|eula|imprint|impressum|cookies?|gdpr|dpa|refunds?|returns?|shipping|disclaimer|acceptable-use|subprocessors|contact|support)(?:[-_](?:and|of|for|the|our|your|policy|policies|notice|statement|services?|use|usage|conditions|terms|privacy|refunds?|returns?|shipping|cookies?|dpa|agreement|us|settings))*(?:\.html?)?$/i;
/** Page 2 and on of a list, and lists by tag, author or date. */
export const LIST_PAGE = /\/(page|p)\/\d+$|\/\d{1,3}$|[?&](page|p)=\d+|\/(tags?|categor(y|ies)|authors?|archives?|topics?)(\/|$)|\/t\/[^/]+$/i;

/** The page says another address on this site is the real one: this one is only a second way in. */
export function secondWayIn(p: Pick<PageFacts, 'canonical' | 'finalUrl'>): boolean {
  if (!p.canonical) return false;
  try {
    const to = new URL(p.canonical, p.finalUrl);
    const at = new URL(p.finalUrl);
    return to.host.replace(/^www\./, '') === at.host.replace(/^www\./, '') && pathOf(to.href) !== pathOf(at.href);
  } catch {
    return false;
  }
}

/** Should people find this page by itself? Only of such a page do we ask a title of its own or a place in the sitemap. */
export function meantToBeFound(p: Pick<PageFacts, 'canonical' | 'finalUrl' | 'url'>): boolean {
  const path = pathOf(p.finalUrl || p.url);
  return !secondWayIn(p) && !PRIVATE_PAGE.test(path) && !SMALL_PRINT.test(path) && !LIST_PAGE.test(path);
}

/** An address only machines ask for: a list, a log, a script's door. When one shows a page, it is the site's "not found". */
export const FILE_ADDRESS = /\.(?:xml|txt|json|ya?ml|env|log|sql|bak|ini|conf|map|ico|css|png|jpe?g|gif|svg|webp|avif|pdf|zip|gz|woff2?)$|\/\.(?!well-known)|\/wp-(?:login|admin|includes|content|json|config)|\/xmlrpc\.php$/i;

/**
 * Is there a page at this address, by itself? Opened and answered, not forwarded elsewhere (by the server or by the page),
 * not hidden, not a second way in to another page. Only such a page belongs in a sitemap.
 */
export function standsByItself(res: Pick<FetchResult, 'status' | 'url' | 'text' | 'headers'>, url: string): boolean {
  if (res.status !== 200 || pathOf(res.url) !== pathOf(url) || pageHides(res.text, res.headers)) return false;
  if (/<meta[^>]+http-equiv=["']?refresh["']?[^>]*url=/i.test(res.text)) return false;
  const facts = parsePage(res.text, url, { status: res.status, ms: 0, xRobots: '', contentType: 'text/html', finalUrl: res.url, depth: 0 });
  return !FILE_ADDRESS.test(pathOf(url)) && meantToBeFound(facts);
}

/** "/fr/pricing" and "/zh-CN": the same page in another language. */
export function sameInAnotherLanguage(a: string, b: string): boolean {
  const bare = (p: string) => pathOf(p).replace(/^\/[a-z]{2}(-[a-zA-Z]{2,4})?(?=\/|$)/, '') || '/';
  return pathOf(a) !== pathOf(b) && bare(a) === bare(b);
}

/**
 * Is this link really dead? A server that asks who you are, or refuses a robot, has a page there; an address our own
 * check can't use (Cloudflare's hidden email, a sign-in route) works in a person's browser.
 */
const ONLY_IN_A_BROWSER = /\/cdn-cgi\/|\/api\/|\/auth\/|\/oauth/i;
export function surelyDead(url: string, status: number): boolean {
  if (ONLY_IN_A_BROWSER.test(url)) return false;
  // A sign-up page that fails without cookies (typst.app, 28 Dec 2026: forwards in a circle, then 502) opens for a person.
  return status === 404 || status === 410 || ([500, 502, 504].includes(status) && !PRIVATE_PAGE.test(pathOf(url)));
}
