import { ownAddress } from '../hosts';
import { hidesFromGoogle } from '../listing';
import { copyKeeper, lovableKind, LOVABLE_UPGRADE } from '../plaincopy';
import { metaCode, sitemapCode } from '../places';
import { allowed } from '../robots';
import type { Check, PageFacts } from '../types';
import { LIST_PAGE, meantToBeFound, PRIVATE_PAGE, sameInAnotherLanguage, SMALL_PRINT, surelyDead } from '../sure';
import { make, pathOf, plural, some, type Ctx } from './ctx';


const isHidden = (p: PageFacts) => hidesFromGoogle(p.robots) || hidesFromGoogle(p.xRobots);
const lookup = (p: PageFacts) => p.status >= 200 && p.status < 300 && !isHidden(p);

/** What to do when the first page doesn't open, by the reason. "Repair the secure address" is something a person can do; a status is not. */
function openAgain(said: string): { what: string; how: string } {
  if (/certificate|\bSSL\b|\bTLS\b|self.signed/i.test(said)) return { what: "Repair your site's secure address (https)", how: 'Browsers show a warning instead of your page. In the domain settings of your host, renew the certificate, or take the domain out and add it again.' };
  if (/ENOTFOUND|NXDOMAIN|getaddrinfo|couldn't find/i.test(said)) return { what: 'Point your domain at your website', how: 'Nothing answers at this name. Check the spelling first. Then copy the DNS records your host shows for the domain to the place where you bought it.' };
  return { what: 'Make your home page open', how: 'Open it in a private window. If it fails there too, check the latest deploy, your DNS and your host status page.' };
}

/** Can Google and Bing find and list your pages? */
export function foundChecks(c: Ctx): Check[] {
  const { crawl, stack, places, local } = c;
  const out: Check[] = [];
  const add = (id: string, weight: number, status: Check['status'], title: string, why: string, extra: Parameters<typeof make>[6] = {}) => out.push(make('found', id, weight, status, title, why, extra));

  // Reachable
  if (crawl.challenged) {
    add('reachable', 5, 'unknown', 'Your site didn\'t let our test in', 'It answered this test with "not now", so we could not read it. People and search engines may well get in. Run the test again later, or let it through your firewall.', {
      evidence: [{ url: crawl.origin, saw: `Status ${crawl.homeStatus}` }],
    });
    return out;
  } else if (crawl.homeStatus >= 200 && crawl.homeStatus < 300 && crawl.home) {
    add('reachable', 5, 'pass', `Your home page opens${crawl.home.ms < 800 ? ' quickly' : ''}`, 'Nothing else counts if this fails.', { evidence: [{ url: crawl.home.finalUrl, saw: `Status ${crawl.homeStatus} in ${crawl.home.ms} ms` }] });
  } else {
    add('reachable', 5, 'fail', crawl.homeStatus ? `Your home page answers with an error (${crawl.homeStatus})` : `Your home page did not open (${crawl.homeError || 'no answer'})`, 'If this page does not open, nothing else on the site can be found.', {
      evidence: [{ url: crawl.requested, saw: crawl.homeError || `Status ${crawl.homeStatus}` }],
      fix: { ...openAgain(crawl.homeError), effort: 'hours', speed: 'today', who: 'you', impact: 3 },
    });
    return out;
  }
  const pages = crawl.pages;
  const live = pages.filter(lookup);
  // Page 4 of a list, the small print, a second way in: nobody has to find those by themselves.
  const forPeople = live.filter(meantToBeFound);

  // Secure address
  if (!local) {
    if (!crawl.origin.startsWith('https:')) {
      add('https', 3, 'fail', 'Your site is not on a secure address', 'Browsers warn people away from http sites, and Google prefers https.', { fix: { what: 'Turn on https', how: 'Most hosts have one switch for this (Vercel, Netlify and Cloudflare do it automatically). Then redirect every http address to https.', effort: 'hours', speed: 'today', who: 'you', impact: 3 } });
    } else if (crawl.http.checked && !crawl.http.redirectsToHttps) {
      add('https', 3, 'warn', 'The insecure address does not forward to the secure one', 'People and search engines can land on two copies of your site.', { evidence: [{ url: `http://${crawl.host}/`, saw: `Status ${crawl.http.status}` }], fix: { what: 'Send http to https with a permanent redirect', how: `Set it in ${places.redirect}.`, effort: 'minutes', speed: 'days', who: 'agent', impact: 2 } });
    } else if (crawl.http.checked) {
      add('https', 3, 'pass', 'Your site is on a secure address', 'The insecure address forwards correctly.');
    } else {
      add('https', 3, 'pass', 'Your site is on a secure address', 'We reached it over https.');
    }

    // www
    if (crawl.www.checked) {
      if (crawl.www.status === 0) {
        add('www', 2, 'info', `${crawl.www.variant} does not exist`, 'That is fine as long as nobody links to it. Some people still type www, so a redirect is a small win.');
      } else if (crawl.www.sameSite) {
        add('www', 2, 'pass', 'www and non-www lead to one address', 'Search engines see one site, not two.');
      } else if (crawl.www.named) {
        add('www', 2, 'pass', `${crawl.www.variant} opens too, and names ${crawl.host} as the real one`, 'Search engines count both as one site.');
      } else if (crawl.www.status >= 400) {
        add('www', 2, 'warn', `${crawl.www.variant} shows an error (${crawl.www.status})`, 'People do still type www. They get an error page instead of you.', { fix: { what: `Forward ${crawl.www.variant} to ${crawl.host}`, how: `Add the domain to your host and redirect it. Set it in ${places.redirect}.`, effort: 'minutes', speed: 'today', who: 'you', impact: 1 } });
      } else {
        add('www', 2, 'warn', `${crawl.host} and ${crawl.www.variant} both show your site`, 'Two addresses for one site splits your signals in two.', { fix: { what: `Forward ${crawl.www.variant} to ${crawl.host}`, how: `Pick one and permanently redirect the other. Set it in ${places.redirect}.`, effort: 'minutes', speed: 'days', who: 'you', impact: 2 } });
      }
    }
  }

  // robots.txt
  // Asked as Google reads it: its own rules first, the longest one wins, and "/$" is the front page alone.
  const shut = (path: string) => crawl.robots !== null && !allowed(crawl.robots, 'Googlebot', path);
  const open = forPeople.map((p) => pathOf(p.url));
  const shutOut = open.filter(shut);
  if (!shut('/') && shutOut.length >= 3 && shutOut.length * 2 > open.length) {
    add('robots', 5, 'warn', `Your robots.txt keeps Google out of ${shutOut.length} of the ${open.length} pages we read`, 'It lets the front page in, and little else. If that is on purpose, all is well.', {
      evidence: [{ url: `${crawl.origin}/robots.txt`, saw: some(shutOut, 5) }],
      fix: { what: 'Let search engines read the pages people should find', how: `Edit ${places.robots}: a "Disallow" with a short path closes everything under it.`, effort: 'minutes', speed: 'days', who: 'agent', impact: 3 },
    });
  } else if (shut('/')) {
    add('robots', 5, 'fail', 'Your robots.txt tells every search engine to stay out', 'This one line keeps the whole site out of Google. It is often left over from a test site.', {
      evidence: [{ url: `${crawl.origin}/robots.txt`, saw: 'User-agent: *\nDisallow: /' }],
      fix: { what: 'Remove "Disallow: /" from robots.txt', how: `Edit ${places.robots}.`, code: { lang: 'text', file: places.robots, text: `User-agent: *\nAllow: /\n\nSitemap: ${crawl.origin}/sitemap.xml` }, effort: 'minutes', speed: 'today', who: 'agent', impact: 3 },
    });
  } else if (!crawl.robots) {
    // Google: a site without one is read in full. So it is a tip, never a fault.
    add('robots', 2, 'info', 'You have no robots.txt', 'That is allowed: search engines then read everything. It is the usual place to point them to your sitemap.', {
      evidence: [{ url: `${crawl.origin}/robots.txt`, saw: `Status ${crawl.robotsStatus}` }],
      fix: { what: 'Add a robots.txt', how: `Create ${places.robots}.`, code: { lang: 'text', file: places.robots, text: `User-agent: *\nAllow: /\n\nSitemap: ${crawl.origin}/sitemap.xml` }, effort: 'minutes', speed: 'days', who: 'agent', impact: 2 },
    });
  } else {
    add('robots', 2, 'pass', 'Your robots.txt lets search engines in', 'It does not block the site.');
  }

  // Sitemap
  const paths = live.map((p) => pathOf(p.url));
  if (!crawl.sitemap.found && crawl.sitemap.compressed) {
    add('sitemap', 5, 'unknown', 'Your sitemap is compressed, and this test did not read it', 'Google reads .xml.gz files. Nothing is wrong with that.');
  } else if (!crawl.sitemap.found) {
    const noted = crawl.sitemap.errors[0];
    // Google: a small site whose pages link to each other is found without one; a new site nobody links to may need it.
    add('sitemap', pages.length >= 20 ? 4 : 2, 'warn', 'You have no sitemap', `A list of your pages for search engines. ${pages.length >= 20 ? 'With this many pages, some wait a long time to be found without it.' : 'Google finds a small site through its links too, but a new site that few others link to is found sooner with one.'}`, {
      evidence: noted ? [{ saw: noted }] : [{ url: `${crawl.origin}/sitemap.xml`, saw: 'Not found' }],
      fix: { what: 'Add a sitemap and list it in robots.txt', how: `Use ${places.sitemap}. Then add "Sitemap: ${crawl.origin}/sitemap.xml" to robots.txt, and submit it in Google Search Console.`, code: sitemapCode(stack, crawl.origin, paths), effort: 'minutes', speed: 'days', who: 'agent', impact: 3 },
    });
  } else {
    add('sitemap', 5, crawl.sitemap.errors.length ? 'warn' : 'pass', `Your sitemap lists ${plural(crawl.sitemap.urls.length, 'page')}`, crawl.sitemap.errors.length ? `Part of it is broken: ${crawl.sitemap.errors[0]}.` : 'Search engines have a clear list to start from.', { evidence: [{ url: crawl.sitemap.sources[0], saw: `${crawl.sitemap.urls.length} addresses` }] });
    if (crawl.robots && !crawl.robots.sitemaps.length) {
      add('sitemap-robots', 1, 'warn', 'Your robots.txt does not point to your sitemap', 'One line, and every crawler knows where the list is, including the ones you will never submit it to by hand.', { fix: { what: 'Add one line to robots.txt', how: `Edit ${places.robots}.`, code: { lang: 'text', file: places.robots, text: `Sitemap: ${crawl.sitemap.sources[0]}` }, effort: 'minutes', speed: 'days', who: 'agent', impact: 1 } });
    }
    // A page that was too slow for us, or told us "not so fast" (429), was not seen: nothing is said about it.
    const sample = crawl.sitemapSample.filter((s) => (s.status >= 200 && s.status < 400) || surelyDead(s.url, s.status));
    const bad = sample.filter((s) => s.status >= 400);
    const moved = sample.filter((s) => s.status < 400 && s.redirected && !PRIVATE_PAGE.test(pathOf(s.finalUrl)));
    const hidden = sample.filter((s) => s.status < 400 && s.noindex && !s.redirected);
    if (sample.length) {
      const problems = bad.length + moved.length + hidden.length;
      if (!problems) {
        add('sitemap-health', 4, 'pass', `All ${sample.length} sitemap pages we checked work`, 'What you tell search engines matches what is really there.');
      } else {
        const lines = [...bad.map((b) => `${pathOf(b.url)} → error ${b.status}`), ...moved.map((m) => `${pathOf(m.url)} → moved to ${pathOf(m.finalUrl)}`), ...hidden.map((h) => `${pathOf(h.url)} → says "don't list me"`)];
        add('sitemap-health', 4, bad.length + hidden.length > 0 ? 'fail' : 'warn', `${problems} of the ${sample.length} sitemap pages we checked have a problem`, 'A sitemap with dead or redirected addresses teaches search engines not to trust it.', {
          evidence: lines.slice(0, 8).map((saw) => ({ saw })),
          fix: { what: 'List only live, final addresses in the sitemap', how: `Remove dead pages, swap each redirect for its final address, and take out anything marked "noindex". Fix it in ${places.sitemap}.`, effort: 'minutes', speed: 'days', who: 'agent', impact: 3 },
        });
      }
    }
    // Linked pages the sitemap doesn't mention
    const inMap = new Set(crawl.sitemap.urls.map((u) => pathOf(u).replace(/\/$/, '') || '/'));
    const missing = [...new Set(forPeople.map((p) => pathOf(p.finalUrl).replace(/\/$/, '') || '/'))].filter((p) => p !== '/' && !inMap.has(p));
    if (missing.length && crawl.sitemap.urls.length < 19_000) {
      add('sitemap-missing', 2, missing.length > 1 ? 'warn' : 'info', `${plural(missing.length, 'page')} you link to ${missing.length === 1 ? 'is' : 'are'} missing from the sitemap`, 'These are the pages search engines are least likely to find quickly.', {
        evidence: [{ saw: some(missing, 8) }],
        fix: { what: 'Add them to the sitemap', how: `Update ${places.sitemap}. Better still, generate it from your routes so this can't happen again.`, code: sitemapCode(stack, crawl.origin, missing), effort: 'minutes', speed: 'days', who: 'agent', impact: 2 },
      });
    } else if (crawl.sitemap.urls.length) {
      add('sitemap-missing', 3, 'pass', 'Every page you link to is in the sitemap', 'Nothing is left out.');
    }
  }

  // Noindex
  const allHidden = pages.filter(isHidden);
  // The small print is often kept out on purpose, and nobody is meant to find the site through it.
  const hidden = allHidden.filter((p) => p === crawl.home || (!PRIVATE_PAGE.test(pathOf(p.url)) && !PRIVATE_PAGE.test(pathOf(p.finalUrl)) && !SMALL_PRINT.test(pathOf(p.url)) && !(LIST_PAGE.test(pathOf(p.url)) && !/nofollow/i.test(p.robots))));
  const homeHidden = hidden.some((p) => p === crawl.home);
  // A host's free address, pointed at the domain its owner connected: hidden on purpose, page by page.
  const own = c.own?.host;
  const back = c.own?.state === 'back';
  const lost = back || c.own?.state === 'dead';
  const forwards = `${own} only forwards to the free address. In your host’s domain settings, connect it to the app itself: set the DNS records shown there, and take the forwarding away where you bought the domain.`;
  if (own && homeHidden && lost) {
    add('noindex', 5, 'fail', `This address hides itself for ${own}, which ${back ? 'sends people back here' : 'doesn’t open'}`, 'Your host keeps this free address out of Google so your own domain is listed instead. That one leads nowhere, so Google has no address to show.', {
      evidence: [{ url: crawl.home!.finalUrl, saw: crawl.home!.robots || `X-Robots-Tag: ${crawl.home!.xRobots}` }, { url: `https://${own}/`, saw: back ? `Went back to ${pathOf(crawl.home!.finalUrl) === '/' ? new URL(crawl.home!.finalUrl).host : crawl.home!.finalUrl}` : 'Didn’t open, twice' }],
      fix: { what: `Make ${own} open your app`, how: back ? forwards : `Connect ${own} to your app again: check that the domain is still yours, then set the DNS records your host shows. If you don’t want it any more, take it off the app.`, effort: 'minutes', speed: 'days', who: 'you', impact: 3 },
    });
  } else if (own && homeHidden) {
    add('noindex', 5, 'pass', `This free address stays out of Google, so ${own} is the one listed`, 'Your host hides it on purpose: the same site twice would compete with itself.');
  } else if (hidden.length) {
    add('noindex', 5, homeHidden ? 'fail' : 'warn', homeHidden ? 'Your home page asks to be left out of search' : `${plural(hidden.length, 'page')} ${hidden.length === 1 ? 'asks' : 'ask'} to be left out of search`, 'A "noindex" tag means Google will drop the page, however good it is. Fine for a thank-you page, a disaster for a home page.', {
      evidence: hidden.slice(0, 8).map((p) => ({ url: p.url, saw: p.robots || `X-Robots-Tag: ${p.xRobots}` })),
      fix: { what: 'Remove "noindex" from pages people should find', how: `Look in ${places.head}, and in your host's headers for X-Robots-Tag. It is often left on from a preview build.`, effort: 'minutes', speed: 'days', who: 'agent', impact: 3 },
    });
  } else {
    add('noindex', 5, 'pass', `None of the public pages we read hide from search`, allHidden.length ? `${plural(allHidden.length, 'page')} (${some(allHidden.map((p) => pathOf(p.url)), 3)}) stay${allHidden.length === 1 ? 's' : ''} out, as such pages may.` : 'No "noindex" tags on them.');
  }

  // Pages that arrived empty say nothing about their own title, description or heading: an app of that kind sends one set of
  // tags for every address. The home page's own tags are still what a shared link shows.
  const read = live.filter((p) => !p.unseen || p === crawl.home);
  const others = read.length < live.length ? ' The other pages draw themselves in the browser, so we never saw theirs.' : '';

  // Titles
  const noTitle = read.filter((p) => !p.title);
  const longTitle = read.filter((p) => p.title.length > 65);
  const byTitle = new Map<string, string[]>();
  // The same page in another language, page 4 of a list or a second way in may share a title.
  for (const p of read) if (p.title && (p === crawl.home || meantToBeFound(p)) && !(byTitle.get(p.title) ?? []).some((had) => sameInAnotherLanguage(`${crawl.origin}${had}`, p.finalUrl))) byTitle.set(p.title, [...new Set([...(byTitle.get(p.title) ?? []), pathOf(p.finalUrl)])]);
  const dupTitles = [...byTitle.entries()].filter(([, ps]) => ps.length > 1);
  const home = crawl.home;
  if (noTitle.length || dupTitles.length) {
    const dupPages = dupTitles.reduce((a, [, ps]) => a + ps.length, 0);
    add('titles', 4, noTitle.length || dupPages > 4 ? 'fail' : 'warn', noTitle.length ? `${plural(noTitle.length, 'page')} ${noTitle.length === 1 ? 'has' : 'have'} no title` : `${dupPages} pages share the same title`, 'The title is the blue line in search results and the strongest words on the page. Each page needs its own.', {
      evidence: [...noTitle.slice(0, 4).map((p) => ({ url: p.url, saw: 'No title' })), ...dupTitles.slice(0, 3).map(([t, ps]) => ({ saw: `"${t}" on ${some(ps, 4)}` }))],
      fix: { what: 'Give every page its own title', how: `Set it in ${places.head}. Start with what the page is about, in the words people search, then your name.`, code: metaCode(stack, `What this page is about | ${c.brand.name}`, 'One or two sentences on what the reader gets here.'), effort: 'hours', speed: 'days', who: 'agent', impact: 3 },
    });
  } else if (longTitle.length) {
    // Google sets no limit and ranks a long title the same: only the end of it isn't shown.
    add('titles', 4, 'info', `${plural(longTitle.length, 'page title')} ${longTitle.length === 1 ? 'is' : 'are'} longer than Google usually shows`, 'It often cuts near 60 characters. Nothing is wrong as long as the first words say what the page is.', {
      evidence: longTitle.slice(0, 5).map((p) => ({ url: p.url, saw: `${p.title.length} characters: "${p.title}"` })),
      fix: { what: 'Keep titles under 60 characters', how: `Put what matters first. Edit ${places.head}.`, effort: 'minutes', speed: 'days', who: 'agent', impact: 1 },
    });
  } else {
    add('titles', 4, 'pass', others ? 'Your home page has a title that fits' : 'Every page has its own title', others ? `It is short enough to show in full.${others}` : 'Each one is short enough to show in full.');
  }

  // Descriptions
  const noDesc = read.filter((p) => !p.description && (p === home || meantToBeFound(p)));
  if (noDesc.length) {
    const homeMissing = home ? noDesc.includes(home) : false;
    add('descriptions', 3, homeMissing ? 'fail' : noDesc.length > Math.max(2, read.length / 4) ? 'warn' : 'info', `${plural(noDesc.length, 'page')} ${noDesc.length === 1 ? 'has' : 'have'} no description`, 'This is the sentence Google may show under your title in search results. Leave it out and Google writes one from the page, which may not say what you would.', {
      evidence: [{ saw: some(noDesc.map((p) => pathOf(p.url)), 8) }],
      fix: { what: 'Write a description for each page', how: `One or two sentences: what they get, and who it's for. Put the reason to click first, because long ones are cut. Set it in ${places.head}.`, code: metaCode(stack, home?.title || c.brand.name, 'What this page gives the reader, in the words they would search.'), effort: 'hours', speed: 'days', who: 'agent', impact: 2 },
    });
  } else {
    add('descriptions', 3, 'pass', others ? 'Your home page has a description' : 'Every page has a description', `You choose the words shown in search results.${others}`);
  }

  // H1
  const noH1 = read.filter((p) => !p.h1.length);
  const manyH1 = read.filter((p) => p.h1.length > 1);
  if (noH1.length) {
    add('h1', 2, home && noH1.includes(home) ? 'warn' : 'info', `${plural(noH1.length, 'page')} ${noH1.length === 1 ? 'has' : 'have'} no main heading`, 'The main heading tells search engines and AI what the page is about, in one line.', {
      evidence: [{ saw: some(noH1.map((p) => pathOf(p.url)), 8) }],
      fix: { what: 'Give each page one main heading (h1)', how: 'Often the heading is already there, styled as a div. Change just the tag: the design stays the same.', effort: 'minutes', speed: 'days', who: 'agent', impact: 2 },
    });
  } else if (manyH1.length) {
    add('h1', 3, 'info', `${plural(manyH1.length, 'page')} ${manyH1.length === 1 ? 'has' : 'have'} more than one main heading`, 'Google copes with this, so we don\'t mark it down. One is still clearer.', { evidence: manyH1.slice(0, 4).map((p) => ({ url: p.url, saw: p.h1.slice(0, 3).join(' / ') })) });
  } else {
    add('h1', 3, 'pass', 'Every page has one main heading', 'Search engines can see what each page is about.');
  }

  // Canonical
  const noCanon = read.filter((p) => !p.canonical && !p.fromCopy);
  const wrong = read.filter((p) => {
    if (!p.canonical || (own && ownAddress(p.finalUrl, p.canonical) === own)) return false;
    try {
      return new URL(p.canonical, p.finalUrl).host.replace(/^www\./, '') !== new URL(p.finalUrl).host.replace(/^www\./, '');
    } catch {
      return true;
    }
  });
  if (own && lost && !homeHidden) {
    // Hidden as well is said above, once.
    add('canonical', 3, 'fail', `Your pages name ${own} as the real address, and it ${back ? 'sends people back here' : 'doesn’t open'}`, 'A canonical tag tells Google which address to list. This one leads nowhere, so Google has to guess.', {
      evidence: [{ url: crawl.home!.finalUrl, saw: crawl.home!.canonical }],
      fix: {
        what: back ? `Make ${own} open your site` : 'Name an address that works',
        how: back ? forwards : `If ${own} is yours, connect it in your host’s domain settings. If you never bought it, the line was made up while the site was built: put this address there until you have a domain.`,
        code: { lang: 'html', file: places.layout, text: `<link rel="canonical" href="${crawl.origin}/">` },
        effort: 'minutes',
        speed: 'days',
        who: back ? 'you' : 'agent',
        impact: 3,
      },
    });
  } else if (wrong.length) {
    add('canonical', 3, 'fail', `${plural(wrong.length, 'page')} ${wrong.length === 1 ? 'tells' : 'tell'} Google the real version is on another site`, 'A canonical tag pointing elsewhere hands your page\'s credit to that address.', {
      evidence: wrong.slice(0, 5).map((p) => ({ url: p.url, saw: p.canonical })),
      fix: { what: 'Point each canonical tag at the page itself', how: `Fix it in ${places.head}. Preview-site addresses left in the code are the usual cause.`, effort: 'minutes', speed: 'days', who: 'agent', impact: 3 },
    });
  } else if (noCanon.length > read.length / 2) {
    // Google picks one by itself when none is named, so this is a tip.
    add('canonical', 2, 'info', `${plural(noCanon.length, 'page')} ${noCanon.length === 1 ? 'has' : 'have'} no canonical tag`, 'Without one, an address with ?utm= on the end can count as a separate page.', {
      fix: { what: 'Add a canonical tag to every page', how: `Set it in ${places.layout} so all pages get it, and make it each page's own address.`, code: { lang: 'html', file: places.layout, text: `<link rel="canonical" href="${crawl.origin}/the-page-address">` }, effort: 'minutes', speed: 'weeks', who: 'agent', impact: 1 },
    });
  } else if (read.some((p) => !p.canonical && p.fromCopy)) {
    add('canonical', 2, 'unknown', 'Not checked: which address each page calls its main one', 'Your pages arrive empty, so we read the plain copy your host keeps. This is left out of such a copy.');
  } else {
    add('canonical', 2, 'pass', own ? `Pages name ${own} as their main address` : 'Pages name their own main address', own ? 'So Google counts both addresses as one site.' : 'Tracking links can\'t split your pages into copies.');
  }

  // Broken links
  if (crawl.broken.length) {
    add('broken-links', 4, 'fail', `${plural(crawl.broken.length, 'link')} on your site ${crawl.broken.length === 1 ? 'is' : 'are'} broken`, 'Each one is a dead end for a person and a wasted visit from a crawler.', {
      evidence: crawl.broken.slice(0, 8).map((b) => ({ url: b.from, saw: `"${b.text || 'link'}" → ${pathOf(b.url)} → ${b.status}` })),
      fix: { what: 'Fix or remove these links', how: `Point each one to the right page, or add a redirect in ${places.redirect} if it moved.`, effort: 'minutes', speed: 'today', who: 'agent', impact: 2 },
    });
  } else if (crawl.checkedLinks) {
    add('broken-links', 4, 'pass', `All ${crawl.checkedLinks} links we checked work`, 'No dead ends on your site.');
  }

  // One page made many times
  const { made } = c;
  if (made.verdict === 'mass' || made.verdict === 'look') {
    const mass = made.verdict === 'mass';
    add('copies', mass ? 5 : 3, mass ? 'fail' : 'warn', `${made.copies} of ${made.read} pages are one page with a word swapped`, 'Google calls pages like these scaled content or doorways, and can take them out of its results. It makes no difference whether a person, a template or an AI wrote them.', {
      evidence: made.groups.slice(0, 4).map((g) => ({ url: g.pages[0]!.url, saw: `${plural(g.pages.length, 'page')}: "${g.shared}"\nIn the gap: ${some(g.pages.map((p) => p.swap), 6)}` })),
      fix: { what: 'Give each page something only it has, or keep the best one', how: 'Something true only there: a price, a photo, a customer, a number. If there is nothing to add, keep the page people use most and send the others to it with a permanent (301) redirect.', effort: 'days', speed: 'weeks', who: 'you', impact: mass ? 3 : 2 },
    });
  } else if (made.verdict === 'fine' && made.read >= 5) {
    add('copies', 3, 'pass', 'Every page says something of its own', `We compared ${made.read} pages word by word. None is another one with a word swapped.`);
  }

  // Soft 404
  const maker = copyKeeper(crawl.homeHtml, crawl.host);
  if (crawl.notFound.status === 200 && maker === 'Base44') {
    add('soft-404', 3, 'unknown', 'Not checked: what Google gets for a page that isn’t there', 'Base44 answers robots apart from people, so what we get for a made-up address says nothing about what Google gets.');
  } else if (crawl.notFound.signIn) {
    add('soft-404', 3, 'unknown', 'Not checked: a made-up address asks people to sign in first', 'So we can’t see what a missing page answers.');
  } else if (crawl.notFound.status === 200) {
    add('soft-404', 3, 'fail', 'Pages that don\'t exist still say "OK"', 'Search engines can fill up with empty addresses. It is common in apps that serve one page for every address.', {
      evidence: [{ saw: `A made-up address answered 200, with the title "${crawl.notFound.title}"` }],
      fix: lovableKind(crawl.homeHtml, crawl.host) === 'older' ? { ...LOVABLE_UPGRADE, effort: 'hours', speed: 'weeks', who: 'agent', impact: 2 } : { what: 'Answer missing pages with status 404', how: stack.id === 'vite-react' ? 'Your host serves index.html for everything. Prerender your real pages and let the rest fall through to a 404 page (vercel.json, netlify _redirects).' : 'Make your catch-all route return a 404 status when nothing matches.', effort: 'hours', speed: 'weeks', who: 'agent', impact: 2 },
    });
  } else if (crawl.notFound.status > 0) {
    add('soft-404', 3, 'pass', 'Missing pages say "not found" properly', `A made-up address answered ${crawl.notFound.status}.`);
  }

  // Depth and orphans
  // chartmogul.com draws its menu in the browser: what it links to is one press away, and we can't see it.
  const menuSeen = !home || !home.scripts.length || home.links.some((l) => l.internal && l.place !== 'main');
  const deep = live.filter((p) => p.depth > 3);
  // Said only when every page was read: a link may well be on one we didn't open.
  const orphans = crawl.sitemap.urls.length > pages.length ? [] : live.filter((p) => p.depth === -1);
  if (!menuSeen && (orphans.length || deep.length)) {
    add('depth', 2, 'unknown', 'Not checked: your menu is drawn in the browser', 'So we can’t see which pages it leads to. Links in the page’s own HTML are the surest way to be found.');
  } else if (orphans.length) {
    add('depth', 2, 'warn', `${plural(orphans.length, 'page')} in your sitemap ${orphans.length === 1 ? 'isn\'t' : 'aren\'t'} linked from any page we read`, 'Links tell search engines what matters. A page nobody links to looks unimportant.', {
      evidence: [{ saw: some(orphans.map((p) => pathOf(p.url)), 6) }],
      fix: { what: 'Link to these pages from somewhere relevant', how: 'A footer link, or a line in a related page, is enough.', effort: 'minutes', speed: 'weeks', who: 'agent', impact: 2 },
    });
  } else if (deep.length) {
    add('depth', 2, 'warn', `${plural(deep.length, 'page')} ${deep.length === 1 ? 'is' : 'are'} more than three clicks from the home page`, 'The further away a page is, the less often it gets visited and the less it counts.', { evidence: [{ saw: some(deep.map((p) => pathOf(p.url)), 6) }], fix: { what: 'Link to them from closer to the home page', how: 'Add them to a hub page or the footer.', effort: 'minutes', speed: 'weeks', who: 'agent', impact: 1 } });
  } else {
    add('depth', 2, 'pass', 'Every page is close to the home page', 'Each one takes three clicks or fewer.');
  }

  // Server speed
  const times = live.map((p) => p.ms).sort((a, b) => a - b);
  const median = times[Math.floor(times.length / 2)] ?? 0;
  if (median > 1500) {
    add('server-speed', 2, 'warn', `Pages take ${(median / 1000).toFixed(1)} seconds just to start arriving`, 'That is before anything shows on screen. It was measured from where you ran this test, so check it from your customers\' region too.', { fix: { what: 'Cache your pages closer to people', how: 'Use your host\'s CDN or static generation for pages that rarely change.', effort: 'hours', speed: 'days', who: 'agent', impact: 2 } });
  } else if (times.length) {
    add('server-speed', 2, 'pass', `Pages start arriving in about ${median} ms`, 'Measured from where this test ran.');
  }

  // Speed for real people
  if (c.psi) {
    const { score, lcpMs, cls, inpMs, field } = c.psi;
    const label = field ? 'Real Chrome users' : 'Google\'s lab test';
    const lcpBad = lcpMs != null && lcpMs > 2500;
    add('speed', 4, score >= 90 ? 'pass' : score >= 50 ? 'warn' : 'fail', `Google scores your phone speed ${score} out of 100`, `${label}: main content appears after ${lcpMs != null ? (lcpMs / 1000).toFixed(1) : '?'} s (good is under 2.5 s).`, {
      evidence: [{ saw: `Largest paint ${lcpMs ?? '?'} ms, layout shift ${cls ?? '?'}, response ${inpMs ?? '?'} ms` }],
      fix: score < 90 ? { what: lcpBad ? 'Make the main image or heading load first' : 'Cut what runs before the page is usable', how: 'Compress and preload the top image, and delay chat widgets and other third-party scripts until after load.', effort: 'hours', speed: 'weeks', who: 'agent', impact: 2 } : undefined,
    });
  } else {
    add('speed', 4, 'unknown', 'Phone speed not checked', c.hasPsiKey ? 'Google\'s speed service did not answer this time.' : 'Google\'s speed test needs a free key. Set PAGESPEED_API_KEY to include it.');
  }

  // Phone and language
  const noVp = live.filter((p) => !p.viewport);
  if (noVp.length) {
    add('mobile', 4, 'fail', `${plural(noVp.length, 'page')} ${noVp.length === 1 ? 'isn\'t' : 'aren\'t'} set up for phones`, 'Google looks at the phone version of your site first.', {
      evidence: [{ saw: some(noVp.map((p) => pathOf(p.url)), 6) }],
      fix: { what: 'Add the viewport tag', how: `Put it in ${places.layout}.`, code: { lang: 'html', file: places.layout, text: '<meta name="viewport" content="width=device-width, initial-scale=1">' }, effort: 'minutes', speed: 'days', who: 'agent', impact: 3 },
    });
  } else {
    add('mobile', 4, 'pass', 'Pages are set up for phones', 'The viewport tag is there.');
  }
  if (home && !home.lang) {
    add('lang', 1, 'warn', 'Your pages don\'t say what language they\'re in', 'Screen readers use it to speak your words in the right language. Google reads the language from the words themselves, so this one is for people, not rankings.', { fix: { what: 'Set the language on the page', how: `Change the html tag in ${places.layout}.`, code: { lang: 'html', file: places.layout, text: `<html lang="${c.context.language ?? 'en'}">` }, effort: 'minutes', speed: 'days', who: 'agent', impact: 1 } });
  }

  // Alt text
  const totalImg = live.reduce((a, p) => a + p.images, 0);
  const noAlt = live.reduce((a, p) => a + p.imagesNoAlt, 0);
  if (totalImg > 0 && noAlt / totalImg > 0.2) {
    add('alts', 1, 'warn', `${noAlt} of your ${totalImg} images have no description`, 'Google Images, screen readers and AI tools can\'t tell what they show.', {
      evidence: live.filter((p) => p.imagesNoAlt).slice(0, 5).map((p) => ({ url: p.url, saw: `${p.imagesNoAlt} images` })),
      fix: { what: 'Describe each image in a few words', how: 'Add alt="…" saying what the image shows. Leave alt="" on images that are only decoration.', effort: 'hours', speed: 'weeks', who: 'agent', impact: 1 },
    });
  } else if (totalImg > 0) {
    add('alts', 1, 'pass', 'Your images are described', 'Most of them have alt text.');
  }

  // Languages
  const withHreflang = live.filter((p) => p.hreflangs.length);
  if (withHreflang.length) {
    const self = withHreflang.filter((p) => p.hreflangs.some((h) => {
      try {
        const plain = (u: string) => pathOf(u).replace(/\/$/, '');
        return plain(new URL(h.href, p.finalUrl).toString()) === plain(p.finalUrl);
      } catch {
        return false;
      }
    }));
    add('hreflang', 2, self.length === withHreflang.length ? 'pass' : 'warn', self.length === withHreflang.length ? 'Your language versions point to each other' : 'Some language tags don\'t include the page itself', 'Each version must list all versions, including itself, or Google ignores the tags.', self.length === withHreflang.length ? {} : { fix: { what: 'Make each page list every language version, including itself', how: `Fix it in ${places.head}.`, effort: 'hours', speed: 'weeks', who: 'agent', impact: 2 } });
  }

  // Mixed content
  const insecure = live.filter((p) => p.insecure > 0);
  if (crawl.origin.startsWith('https:') && insecure.length) {
    add('mixed', 2, 'warn', `${plural(insecure.length, 'page')} ${insecure.length === 1 ? 'loads' : 'load'} insecure files`, 'Browsers may block them or show a warning.', { evidence: insecure.slice(0, 4).map((p) => ({ url: p.url, saw: `${p.insecure} files on http://` })), fix: { what: 'Change http:// to https:// in these files', how: 'Search your code for "http://" and update it.', effort: 'minutes', speed: 'today', who: 'agent', impact: 1 } });
  }

  return out;
}
