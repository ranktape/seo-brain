import { aiFileFaults } from '../aifile';
import { copyKeeper, countTo, lovableKind, LOVABLE_UPGRADE } from '../plaincopy';
import { jsonLdCode } from '../places';
import { byCloudflare, geminiDoor, trainingWish } from '../robots';
import type { Check, PageFacts } from '../types';
import { make, pathOf, plural, some, type Ctx } from './ctx';

const SOCIAL = /^(?:https?:\/\/)?(?:www\.)?(x\.com|twitter\.com|linkedin\.com|github\.com|youtube\.com|instagram\.com|facebook\.com|tiktok\.com|producthunt\.com|crunchbase\.com|discord\.gg|discord\.com|threads\.net|mastodon\.social|bsky\.app|apps\.apple\.com|play\.google\.com|chromewebstore\.google\.com|wikipedia\.org)\//i;

export function socialLinks(pages: PageFacts[]): string[] {
  const links = pages.flatMap((p) => p.links.filter((l) => !l.internal).map((l) => l.href)).filter((h) => SOCIAL.test(h) && !/\/(share|intent|sharer|login|signup|privacy|terms|policies)\b/i.test(h));
  return [...new Set(links)].slice(0, 8);
}

const ORG_TYPES = ['Organization', 'Corporation', 'LocalBusiness', 'OnlineStore', 'NGO'];
const PAGE_TYPES = ['SoftwareApplication', 'WebApplication', 'MobileApplication', 'Product', 'Article', 'BlogPosting', 'NewsArticle', 'FAQPage', 'HowTo', 'Service', 'Course', 'Event', 'Recipe', 'LocalBusiness', 'VideoObject', 'TechArticle', 'Dataset'];

/** Can AI assistants read you and quote you? */
export function readChecks(c: Ctx): Check[] {
  const { crawl, stack, places, bots, twin, rendered, brand } = c;
  const out: Check[] = [];
  const add = (id: string, weight: number, status: Check['status'], title: string, why: string, extra: Parameters<typeof make>[6] = {}) => out.push(make('read', id, weight, status, title, why, extra));
  const home = crawl.home;
  if (!home) return out;
  const pages = crawl.pages.filter((p) => p.status === 200);

  // AI crawlers: robots.txt
  if (bots) {
    // A crawler that only comes when a person asks doesn't decide whether you are in its answers: OpenAI says so of
    // ChatGPT-User, and Perplexity-User ignores robots.txt (openai-user-not-search, perplexity-user-ignores). Keeping
    // them out is a choice, not a fault.
    const blockedAnswers = bots.filter((b) => b.bot.purpose !== 'training' && !b.bot.onlyWhenAsked && !b.allowed);
    const blockedAsked = bots.filter((b) => b.bot.onlyWhenAsked && !b.allowed);
    const blockedTraining = bots.filter((b) => b.bot.purpose === 'training' && !b.bot.alsoAnswers && !b.allowed);
    if (blockedAnswers.length) {
      const search = blockedAnswers.some((b) => b.bot.purpose === 'search');
      add('ai-robots', 5, 'fail', `Your robots.txt keeps out ${some(blockedAnswers.map((b) => b.bot.label), 4)}`, 'These crawlers fetch pages to answer people live. Blocked, you cannot be quoted or linked in their answers.', {
        evidence: blockedAnswers.slice(0, 8).map((b) => ({ url: `${crawl.origin}/robots.txt`, saw: `${b.bot.token}: not allowed on /` })),
        fix: {
          what: 'Let the crawlers that answer people in',
          how: `Add these lines near the top of ${places.robots}. This doesn't touch model training: that's controlled separately.`,
          code: { lang: 'text', file: places.robots, text: `${blockedAnswers.map((b) => `User-agent: ${b.bot.token}`).join('\n')}\nAllow: /` },
          effort: 'minutes',
          speed: search ? 'today' : 'days',
          who: 'agent',
          impact: 3,
        },
      });
    } else {
      add('ai-robots', 5, 'pass', 'Your robots.txt lets the AI search crawlers in', blockedAsked.length ? `You keep out ${blockedAsked.map((b) => b.bot.token).join(' and ')}, which only ${blockedAsked.length === 1 ? 'comes' : 'come'} when somebody asks for a page. That doesn't take you out of the answers.` : blockedTraining.length ? `You block ${blockedTraining.length} training crawlers, which is a fair choice and does not stop you being quoted in live answers.` : 'ChatGPT, Claude, Perplexity and others can all read you.');
    }

    // Google-Extended is two things under one name: training, and answers in the Gemini app. A robots.txt that shuts
    // everybody out is said above.
    const gemini = geminiDoor(crawl.robots);
    if (gemini.door === 'open') {
      add('gemini-app', 2, 'pass', 'The Gemini app may answer with your pages', crawl.robots && trainingWish(crawl.robots) === 'no' ? 'You say no to AI training with the shared line, and let Google-Extended in by name. Both are clear.' : 'Google-Extended decides that, and your robots.txt doesn’t keep it out.');
    } else if (gemini.named || gemini.door === 'closing') {
      const theirs = byCloudflare(crawl.robots);
      const shut = gemini.door === 'shut';
      add('gemini-app', 2, 'warn', shut ? 'The Gemini app can’t answer with your pages' : 'From 2027 your no to AI training shuts the Gemini app out too', shut ? 'Your robots.txt keeps out Google-Extended. That name isn’t only about training: Google also uses it to decide whether the Gemini app may answer from your pages. Google Search stays as it is.' : 'You say no with the new shared line. Google plans to read that as a no to Google-Extended too, and that name also decides whether the Gemini app may answer from your pages.', {
        evidence: [{ url: `${crawl.origin}/robots.txt`, saw: `${shut ? 'Google-Extended: not allowed on /' : '__usage_ai-training: not allowed on /, and Google-Extended isn’t named'}${theirs ? ' (Cloudflare wrote some of these lines)' : ''}` }],
        fix: {
          what: 'Decide if you want to be in the Gemini app',
          how: `To be in its answers, add these two lines to your own robots.txt.${shut && theirs ? ' They win over the ones Cloudflare puts above them: Google follows the softer rule.' : ''} They also let Google train on your pages, so it’s your choice. To stay out, change nothing.`,
          code: { lang: 'text', file: places.robots, text: 'User-agent: Google-Extended\nAllow: /' },
          effort: 'minutes',
          speed: 'weeks',
          who: 'agent',
          impact: 1,
        },
      });
    }

    // AI crawlers: what the server really does
    const refused = bots.filter((b) => b.refused && b.allowed);
    const thin = bots.filter((b) => b.thin && b.allowed);
    const tested = bots.filter((b) => b.status !== null);
    if (refused.length && refused.some((b) => b.bot.purpose !== 'training')) {
      const answers = refused.filter((b) => b.bot.purpose !== 'training');
      // We are not Google or OpenAI, and a careful server knows it: it lets the real crawler in by its address and turns
      // away whoever only says the name. From outside, that looks the same as a wall. So this is never called a fault.
      add('ai-firewall', 5, 'unknown', 'We can’t tell whether your firewall lets AI crawlers in', 'It turned us away when we used their names. That is right if it checks where they come from, and wrong if it blocks the name. Your firewall’s log shows which.', {
        evidence: answers.slice(0, 8).map((b) => ({ saw: `${b.bot.label} (${b.bot.token}) → ${b.status}` })),
        fix: { what: 'Look whether AI crawlers get in', how: 'In Cloudflare: Security → Bots → AI Crawlers. On other hosts, look for ChatGPT-User or Googlebot in the server’s log: 200 is good, 403 is a wall.', effort: 'minutes', speed: 'today', who: 'you', impact: 2 },
      });
    } else if (thin.length) {
      add('ai-firewall', 5, 'warn', `${plural(thin.length, 'crawler')} got a page with almost nothing on it`, 'A browser gets the full page and these crawlers get a shell or a challenge. They will quote what they see, which is close to nothing.', {
        evidence: thin.slice(0, 8).map((b) => ({ saw: `${b.bot.label}: much less text than a browser` })),
        fix: { what: 'Serve the same page to crawlers', how: 'Look for bot rules that swap the page, or a client-side-only build.', effort: 'hours', speed: 'days', who: 'you', impact: 3 },
      });
    } else if (tested.length) {
      add('ai-firewall', 5, 'pass', `${tested.length} AI and search crawlers got the same page a browser does`, 'We asked as each one, for real. No firewall is turning them away.', refused.length ? { evidence: [{ saw: `Only training crawlers were refused: ${some(refused.map((b) => b.bot.token), 4)}` }] } : {});
    } else {
      add('ai-firewall', 5, 'unknown', 'Firewall not tested', 'This run skipped real-request checks.');
    }
  }

  // Without JavaScript
  // Chinese, Japanese and Thai put no spaces between words, so counting by spaces calls a full page empty.
  const homeWords = Math.max(home.words, countTo(home.text, 10_000));
  const copy = crawl.homeCopy;
  const keeper = home.unseen || copy ? copyKeeper(crawl.homeHtml, crawl.host) : null;
  const older = lovableKind(crawl.homeHtml, crawl.host) === 'older';
  if (copy) {
    const nearlyEmpty = copy.words < 60;
    const known = keeper === 'Lovable' ? 'the search engines and AI readers Lovable knows' : 'readers that ask for plain text';
    add('no-js', 5, nearlyEmpty ? 'fail' : 'warn', nearlyEmpty ? `Even the copy made for AI readers has only ${plural(copy.words, 'word')}` : `Your page arrives empty, with a copy of ${copy.words.toLocaleString('en-US')} words behind it`, nearlyEmpty ? 'Your page is empty until JavaScript runs. Your host keeps a copy for readers that can’t wait, and it is nearly empty too: words that load late are left out of it.' : `The copy goes to ${known}. Everyone else gets an empty page, and words that load late can be missing from the copy.`, {
      evidence: [{ url: home.finalUrl, saw: `${plural(copy.had, 'word')} in the page, ${copy.words} in the plain copy` }],
      fix: { what: older ? LOVABLE_UPGRADE.what : 'Send real text in the page itself', how: older ? LOVABLE_UPGRADE.how : 'Turn on server rendering or static generation for public pages. The look stays identical.', effort: older ? 'hours' : 'days', speed: 'weeks', who: 'agent', impact: nearlyEmpty ? 3 : 2 },
    });
  } else if (keeper === 'Base44') {
    add('no-js', 5, 'unknown', 'We can’t see the copy of your page that Base44 keeps', `Your page draws itself in the browser, so we got ${plural(homeWords, 'word')} of it. Base44 says it hands Google and AI crawlers a finished copy of each page, but only to them. Google can show you what it got.`, {
      evidence: [{ url: home.finalUrl, saw: `${plural(homeWords, 'word')} of readable text` }],
      fix: { what: 'Look at the copy Google got', how: 'In Google Search Console, put your address in URL Inspection and open "View crawled page". If your words aren’t there, check that SEO is switched on in Base44 (SEO & GEO), then publish again.', effort: 'minutes', speed: 'today', who: 'you', impact: 2 },
    });
  } else if (rendered) {
    const share = Math.round(rendered.jsShare * 100);
    // What counts is whether a reader without JavaScript has something to read, not the share: a page with 840 words of
    // its own and a demo of 11,000 drawn beside them is a full page.
    if (rendered.jsShare > 0.5 && rendered.renderedWords > 50 && rendered.rawWords < 80) {
      add('no-js', 5, 'fail', `${share}% of what people read only appears after JavaScript runs`, 'Most AI crawlers do not run JavaScript. To them your page is close to empty, and they cannot quote what they cannot see.', {
        evidence: [{ url: home.finalUrl, saw: `${rendered.rawWords} words in the page, ${rendered.renderedWords} after the browser runs it` }, ...(rendered.headingsOnlyInJs.length ? [{ saw: `Headings only in the browser: ${some(rendered.headingsOnlyInJs, 4)}` }] : [])],
        fix: { what: 'Send real text in the page itself', how: stack.id === 'vite-react' ? 'Prerender your public pages at build time with vite-prerender or a similar tool. The look stays identical.' : stack.id === 'nextjs' ? 'Remove "use client" from page-level components, or fetch data on the server, so the text is in the HTML.' : 'Turn on server rendering or static generation for public pages. The look stays identical.', effort: 'days', speed: 'weeks', who: 'agent', impact: 3 },
      });
    } else if (rendered.jsShare > 0.5 && rendered.renderedWords > 50 && rendered.rawWords < 250) {
      add('no-js', 5, 'warn', `${share}% of your home page only appears after JavaScript runs`, 'AI crawlers will miss that part. Anything important should be in the page itself.', {
        evidence: [{ url: home.finalUrl, saw: `${rendered.rawWords} words in the page, ${rendered.renderedWords} in the browser` }, ...(rendered.headingsOnlyInJs.length ? [{ saw: `Headings only in the browser: ${some(rendered.headingsOnlyInJs, 4)}` }] : [])],
        fix: { what: 'Move key text into the page itself', how: 'Render your main sections on the server. Interactive widgets can stay as they are.', effort: 'hours', speed: 'weeks', who: 'agent', impact: 2 },
      });
    } else {
      add('no-js', 5, 'pass', 'Your words are in the page itself', `We compared the page with what a real browser shows: ${rendered.rawWords} vs ${rendered.renderedWords} words. AI crawlers see what people see.`);
    }
  } else if (homeWords < 60) {
    add('no-js', 5, 'fail', `Your home page has only ${homeWords} words without JavaScript`, 'Most AI crawlers do not run JavaScript, so they see close to nothing here.', {
      evidence: [{ url: home.finalUrl, saw: `${homeWords} words of readable text` }],
      fix: { what: 'Send real text in the page itself', how: stack.id === 'vite-react' ? 'Prerender your public pages at build time. The look stays identical.' : 'Turn on server rendering or static generation for public pages. The look stays identical.', effort: 'days', speed: 'weeks', who: 'agent', impact: 3 },
    });
  } else {
    add('no-js', 5, 'pass', `Your home page has ${homeWords} words without JavaScript`, 'AI crawlers can read it. We could not compare it with a real browser in this run.');
  }

  // Plain-text version
  const host = copyKeeper(crawl.homeHtml, crawl.host);
  if (twin && host) {
    // Lovable makes these copies and Base44 doesn't: nothing an owner could change either way.
    if (twin.acceptWorks) add('twin', 2, 'pass', 'AI tools that ask for plain text get it', `${host} makes a plain copy of each page for them.`);
  } else if (twin) {
    if (twin.acceptWorks) {
      const faults = [!twin.vary && 'no "Vary: Accept" header', !twin.noindex && 'no "X-Robots-Tag: noindex"'].filter(Boolean) as string[];
      add('twin', 1, faults.length ? 'info' : 'pass', faults.length ? 'Your plain-text copy for AI tools is missing a header' : 'AI tools that ask for plain text get it', faults.length ? `Close, but missing: ${faults.join(', ')}. Without these a cache can serve the wrong version, or search engines may list the text copy.` : 'Your pages answer "Accept: text/markdown" correctly.', faults.length ? { fix: { what: 'Add the missing headers', how: 'Set them on the plain-text responses. See dualmark.dev/docs/spec.', code: { lang: 'text', file: 'plain-text responses', text: 'Vary: Accept\nX-Robots-Tag: noindex\nContent-Type: text/markdown; charset=utf-8' }, effort: 'minutes', speed: 'days', who: 'agent', impact: 1 } } : {});
    } else {
      add('twin', 1, 'info', 'AI tools get your full page, code and all', 'Agents and coding tools can ask for a clean plain-text copy of a page. Serving one costs them far less to read and leaves your visible site untouched. It\'s a young standard: helpful for agents and developer audiences, not a proven ranking factor.', {
        evidence: [{ url: crawl.origin, saw: `"Accept: text/markdown" answered ${twin.acceptStatus} with ${twin.contentType || 'no type'}` }],
        fix: {
          what: 'Serve a plain-text copy of each page',
          how: places.noCode ? 'If you are behind Cloudflare, Netlify or Vercel, Dualmark has an edge adapter for them. See dualmark.dev.' : 'Install the Dualmark adapter for your framework (see dualmark.dev). It adds this without touching your pages. Check it with `npx @dualmark/cli verify <url>`.',
          effort: 'hours',
          speed: 'days',
          who: 'agent',
          impact: 1,
        },
      });
    }
    const stale = twin.llms.text ? aiFileFaults(twin.llms.text, home, { dead: twin.llms.dead ?? [], moved: twin.llms.moved ?? [] }) : [];
    if (stale.length) {
      // A link that sends people on still gets them there: worth tidying, no lie.
      const onlyMoved = stale.every((f) => f.what === 'moved');
      add('llms-true', 3, stale.some((f) => f.what === 'price' || f.what === 'version') ? 'fail' : onlyMoved ? 'info' : 'warn', onlyMoved ? 'Your file for AI apps (llms.txt) links to old addresses' : 'Your file for AI apps (llms.txt) says things that are no longer true', onlyMoved ? 'They still lead somewhere, so nothing is broken.' : 'An AI that reads it repeats it to the person asking.', {
        evidence: stale.slice(0, 8).map((f) => ({ url: `${crawl.origin}/llms.txt`, saw: `“${f.says}” → ${f.really}` })),
        fix: { what: 'Bring llms.txt up to date', how: 'Change the lines named here. Better still, make the file from the same place your pages get their price and version, so it can’t fall behind.', effort: 'minutes', speed: 'today', who: 'agent', impact: 3 },
      });
    } else if (twin.llms.text) {
      add('llms-true', 1, 'pass', 'Your file for AI apps agrees with your pages', 'Price, version and links were held against your site.');
    }
    add('llms', 0, 'info', twin.llms.exists ? `You have an llms.txt with ${plural(twin.llms.links, 'link')}` : 'You have no llms.txt', 'Not scored. It\'s a proposal that no major AI company has promised to use. It costs little and helps some coding tools, but don\'t count on it for traffic.');
  }

  // Who you are
  const onHome = home.jsonLd;
  const org = onHome.find((j) => ORG_TYPES.includes(j.type));
  const socials = socialLinks(crawl.pages);
  const logo = home.ogImage || (home.favicon ? new URL(home.favicon, home.finalUrl).toString() : `${crawl.origin}/logo.png`);
  if (!org) {
    add('org-schema', 2, 'info', 'Your site doesn\'t say who you are in a form machines can read', 'Google takes your logo and your name from this, and tells you apart from others with a similar name.', {
      fix: {
        what: 'Add Organization data to your home page',
        how: `Paste this in ${places.layout}. It's invisible to visitors. ${socials.length ? 'The profile links came from your own site.' : 'Add your social profiles to sameAs, as they tie your name together across the web.'}`,
        code: jsonLdCode(stack, { '@type': 'Organization', name: brand.name, url: `${crawl.origin}/`, logo, ...(socials.length ? { sameAs: socials } : {}) }),
        effort: 'minutes',
        speed: 'days',
        who: 'agent',
        impact: 2,
      },
    });
  } else {
    const noSame = !org.data.sameAs;
    add('org-schema', 2, noSame ? 'info' : 'pass', noSame ? 'Your Organization data has no profile links' : 'Machines can read who you are', noSame ? 'sameAs ties your name to your other profiles, so Google can tell you apart from similar names.' : 'Name, address and profile links are in place.', noSame ? {
      fix: { what: 'Add sameAs links', how: `Add your real profile pages to the Organization block in ${places.layout}.`, code: { lang: 'json', file: places.layout, text: JSON.stringify({ sameAs: socials.length ? socials : ['https://github.com/you', 'https://www.linkedin.com/company/you'] }, null, 2) }, effort: 'minutes', speed: 'days', who: 'agent', impact: 2 },
    } : {});
  }

  // What the pages are
  const typed = pages.filter((p) => p.jsonLd.some((j) => PAGE_TYPES.includes(j.type)));
  const broken = pages.filter((p) => p.jsonLdErrors > 0);
  if (broken.length) {
    add('schema-valid', 3, 'fail', `${plural(broken.length, 'page')} ${broken.length === 1 ? 'has' : 'have'} broken structured data`, 'One stray comma means the whole block gets ignored.', { evidence: broken.slice(0, 4).map((p) => ({ url: p.url, saw: 'The JSON would not parse' })), fix: { what: 'Fix the JSON on these pages', how: 'Paste it into the Schema Markup Validator to find the error.', effort: 'minutes', speed: 'days', who: 'agent', impact: 2 } });
  }
  if (!typed.length) {
    const fallback = c.human.price !== 'hidden' ? 'SoftwareApplication' : 'Service';
    // 3 points until 25 Dec 2026. The largest study so far found no gain in AI answers (s-ai-no-boxes), and Google stopped
    // showing FAQ and How-to boxes: what is left is a price, stars or a date in Google's results.
    add('page-schema', 1, 'info', 'Your pages don\'t say what kind of thing they are', 'Google can show a price, stars or a date from this. It is not a way into AI answers: a 2026 study of 468,037 citations found no gain.', {
      fix: { what: 'Mark up your main pages', how: `Use only facts that are really on the page, including the real price. Example for your main product page, in ${places.layout}:`, code: jsonLdCode(stack, { '@type': fallback, name: brand.name, url: `${crawl.origin}/`, description: home.description || home.subhead || '', ...(fallback === 'SoftwareApplication' ? { applicationCategory: 'BusinessApplication', operatingSystem: 'Web' } : {}) }), effort: 'hours', speed: 'weeks', who: 'agent', impact: 1 },
    });
  } else {
    const types = [...new Set(typed.flatMap((p) => p.jsonLd.map((j) => j.type)).filter((t) => PAGE_TYPES.includes(t)))];
    add('page-schema', 1, 'pass', `${plural(typed.length, 'page')} ${typed.length === 1 ? 'says' : 'say'} what kind of thing ${typed.length === 1 ? 'it is' : 'they are'}`, some(types, 5));
  }

  // Answer-first writing
  const questions = pages.reduce((a, p) => a + p.questions, 0);
  const answered = pages.reduce((a, p) => a + p.answered, 0);
  if (!questions) {
    const q = c.category ? `What is a ${c.category}?` : `What does ${brand.name} do?`;
    // 4 points until 25 Dec 2026: a page is cited for a title and a paragraph that answer in the question's own words
    // (s-ai-match). A box marked FAQ adds nothing (s-ai-no-boxes), so the fix no longer asks for a section of them.
    add('answers', 2, 'info', 'None of your headings are questions people ask', 'In a 2026 study of 468,037 AI citations, one thing on the page counted: a title and a paragraph that answer the question in its own words.', {
      fix: { what: 'Answer real questions in your page\'s own text', how: `Pick 4-6 for your home or product page, styled like your other text. No special box is needed. Use the questions your customers ask you${c.keywords.questions.length ? `, and these real searches: ${some(c.keywords.questions, 3)}` : ''}. First sentence is the answer; 40-60 words each.`, code: { lang: 'html', text: `<h2>${q}</h2>\n<p>A one-sentence direct answer. Then one or two sentences with a real detail or number.</p>` }, effort: 'hours', speed: 'weeks', who: 'agent', impact: 2 },
    });
  } else if (answered < questions * 0.5) {
    add('answers', 2, 'info', `${answered} of ${questions} question headings are followed by a short answer`, 'AI tools look for the answer right after the question. We count 30 letters to 90 words, straight under the heading.', { fix: { what: 'Put the answer in the first sentence under each question', how: 'Keep it to 40-60 words. Details can follow.', effort: 'hours', speed: 'weeks', who: 'agent', impact: 2 } });
  } else {
    add('answers', 2, 'pass', `${answered} question headings have clear, direct answers`, 'A paragraph that answers the question in its own words is what gets a page cited.');
  }

  // Facts and sources
  const stats = pages.reduce((a, p) => a + p.stats, 0);
  const quotes = pages.reduce((a, p) => a + p.quotes, 0);
  const outbound = pages.reduce((a, p) => a + p.links.filter((l) => !l.internal && l.place === 'main' && !SOCIAL.test(l.href) && !/^(mailto|tel):/i.test(l.href)).length, 0);
  const perPage = stats / Math.max(1, pages.length);
  if (perPage < 2 && quotes === 0) {
    add('facts', 2, 'info', 'Your pages make few claims a machine can quote', 'In a 2024 lab study (KDD), numbers, sources and quotes made pages show up more in AI answers, and stuffing keywords did not. We count numbers, quotes and outbound sources here.', {
      evidence: [{ saw: `${stats} numbers, ${quotes} quotes and ${outbound} source links across ${pages.length} pages` }],
      fix: { what: 'Replace vague claims with real numbers and sources', how: 'Use only facts you can back up: "saves 4 hours a week in our 12-team pilot", not "saves time". Link to sources where you can. If you don\'t have a number yet, leave it out.', effort: 'hours', speed: 'weeks', who: 'you', impact: 2 },
    });
  } else {
    add('facts', 2, 'pass', 'Your pages include specifics a machine can quote', `${stats} numbers, ${quotes} quotes and ${outbound} source links across ${pages.length} pages.`);
  }

  // A one-sentence definition
  const nameLower = brand.name.toLowerCase();
  const defined = new RegExp(`\\b${nameLower.replace(/[.*+?^${}()|[\]\\]/g, '\\$&')}\\b[^.]{0,40}\\b(is|are|helps?|lets?|gives?|makes?)\\b`, 'i').test(`${home.description} ${home.subhead} ${home.text.slice(0, 2500)}`);
  if (!defined) {
    add('definition', 2, 'info', `Nowhere near the top does it say "${brand.name} is…"`, 'When someone asks an AI "what is this?", it looks for exactly this sentence. If you do not write it, it will guess.', {
      fix: { what: 'Add one plain sentence near the top of the home page', how: 'Fit it into existing text, such as the line under the main heading, so nothing about the design changes.', code: { lang: 'text', text: `${brand.name} is a ${c.category || '[what it is]'} that helps ${c.context.audience ?? '[who]'} ${c.context.unique?.[0] ?? '[do what]'}.` }, effort: 'minutes', speed: 'days', who: 'agent', impact: 2 },
    });
  } else {
    add('definition', 3, 'pass', `The page says what ${brand.name} is`, 'AI tools can use that sentence when people ask.');
  }

  // Authors and dates on writing
  const articles = pages.filter((p) => /\/(blog|articles?|posts?|guides?|news|learn|resources)\//i.test(pathOf(p.url)));
  if (articles.length) {
    const noDate = articles.filter((p) => !p.date);
    const noAuthor = articles.filter((p) => !p.author);
    if (noDate.length || noAuthor.length) {
      add('authors', 1, 'info', `${plural(Math.max(noDate.length, noAuthor.length), 'article')} ${Math.max(noDate.length, noAuthor.length) === 1 ? 'is' : 'are'} missing an author or a date`, 'AI tools and readers favour writing they can date and attribute. Undated pages look stale.', {
        evidence: [{ saw: `${noDate.length} without a date, ${noAuthor.length} without an author` }],
        fix: { what: 'Show a real author and a real date', how: 'Add them to your article template, and in Article structured data as `author` and `dateModified`. Only change the date when the content changes.', effort: 'hours', speed: 'weeks', who: 'agent', impact: 1 },
      });
    } else {
      add('authors', 2, 'pass', 'Your articles show who wrote them and when', 'Readers and AI tools can trust and date them.');
    }
  }

  return out;
}
