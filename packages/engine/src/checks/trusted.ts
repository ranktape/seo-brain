import type { Check } from '../types';
import { leftoverWords, type LeftoverKind } from '../leftovers';
import { make, plural, some, type Ctx } from './ctx';

/** Would a stranger believe you in five seconds? */
export function trustedChecks(c: Ctx): Check[] {
  const { crawl, human, places, brand, category } = c;
  const out: Check[] = [];
  const add = (id: string, weight: number, status: Check['status'], title: string, why: string, extra: Parameters<typeof make>[6] = {}) => out.push(make('trusted', id, weight, status, title, why, extra));
  const home = crawl.home;
  if (!home) return out;

  // Five seconds. A fault only when the owner told us what they are: from our own guess it is a thought, and never counts.
  const told: Check['status'] = c.context.category ? 'warn' : 'info';
  if (human.whatItIs.clear) {
    add('five-seconds', 5, 'pass', 'In five seconds, people can tell what this is', `The first lines say "${category}".`, { evidence: [{ saw: human.headline }] });
  } else if (human.whatItIs.partial) {
    add('five-seconds', 5, told, 'In five seconds, people can roughly tell what this is', `Your first lines hint at it, but never plainly say "${category}". Fans get it, and a stranger has to work it out.`, {
      evidence: [{ url: home.finalUrl, saw: `Heading: ${human.headline}\nThen: ${human.subhead || 'nothing clear'}` }],
      fix: { what: `Say "${category}" in the line under your heading`, how: `Keep your heading as it is. Add the plain words to the next line, in the same style: "${brand.name} is a ${category}${c.context.audience ? ` for ${c.context.audience}` : ''}." Only the words change.`, effort: 'minutes', speed: 'today', who: 'agent', impact: 3 },
    });
  } else if ((!category || /\balternatives?$/.test(category)) && human.headline) {
    // We didn't work out what it is. That can be us, so nobody is told their page is unclear.
    add('five-seconds', 5, 'unknown', 'Read your first two lines as a stranger would', `“${human.headline}”${human.subhead ? ` “${human.subhead}”` : ''} We could not put it in one word ourselves. If a friend can say what it is after five seconds, it is fine.`);
  } else {
    add('five-seconds', 5, human.headline ? told : 'fail', human.headline ? (told === 'warn' ? 'In five seconds, people can\'t tell what this is' : 'Would a stranger see what this is in five seconds?') : 'There\'s no main heading to read', 'People decide to stay or leave almost at once. They should know what you sell from the first line, before any scrolling.', {
      evidence: [{ url: home.finalUrl, saw: `Heading: ${human.headline || 'none'}\nThen: ${human.subhead || 'nothing clear'}` }],
      fix: { what: 'Say what it is in the first two lines', how: `Keep your heading if it's working, and make the next line plain: "${brand.name} is a ${category || '[what it is]'} for ${c.context.audience ?? '[who]'}." Only the words change.`, effort: 'minutes', speed: 'today', who: 'agent', impact: 3 },
    });
  }

  // Empty words
  if (human.emptyWords.length) {
    add('empty-words', 3, human.emptyWords.length >= 3 ? 'warn' : 'info', `Your first lines use ${plural(human.emptyWords.length, 'empty word')}`, 'They sound fine and say little. People skim past them, and they\'re now a tell for text an AI wrote.', {
      evidence: [{ saw: some(human.emptyWords, 8) }],
      fix: { what: 'Swap each one for what it really means', how: 'Instead of "seamless", say what happens: "connects in one click". Instead of "powerful", name what it does.', effort: 'minutes', speed: 'today', who: 'agent', impact: 2 },
    });
  } else {
    add('empty-words', 3, 'pass', 'Your first lines say something real', 'No "seamless", "cutting-edge" or "empower".');
  }

  // Reading
  if (home.lang === '' || /^en/i.test(home.lang)) {
    if (human.headline && human.readingEase < 35) {
      add('reading', 1, 'info', 'Your first lines take some reading', `They score ${human.readingEase} out of 100 on the Flesch reading scale. Aim for over 50. A stranger skimming on a phone should get it at once.`, {
        fix: { what: 'Shorter words, shorter sentences', how: 'One idea per sentence. Read it out loud: if you\'d run out of breath, cut it.', effort: 'minutes', speed: 'today', who: 'agent', impact: 1 },
      });
    } else if (human.headline) {
      add('reading', 2, 'pass', 'Your first lines are easy to read', `${human.readingEase} out of 100 on the Flesch reading scale.`);
    }
  }

  // The button
  if (!home.heroCtas.length) {
    add('one-button', 4, 'fail', 'There\'s no clear button near the top', 'People should not have to work out what to do next.', {
      fix: { what: 'Add one clear button above the fold', how: 'Use your existing button style, and say what they get: "Start free", "Download for Mac", "See pricing".', effort: 'minutes', speed: 'today', who: 'agent', impact: 3 },
    });
  } else if (!human.buttonIsClear) {
    add('one-button', 4, 'warn', `Your first button says "${human.mainButton}"`, 'It doesn\'t say what they get by pressing it. Clear words earn more clicks.', {
      fix: { what: 'Say what they get', how: 'Use "Start free", "Download for Mac" or "See pricing" instead. Same button, new words.', effort: 'minutes', speed: 'today', who: 'agent', impact: 2 },
    });
  } else {
    add('one-button', 4, 'pass', `Your first button says "${human.mainButton}"`, 'People know what to do next.');
  }

  // Proof
  if (!human.proof.length) {
    add('proof', 3, 'warn', 'We found nothing that shows other people use this', 'Proof from others is what lets a stranger believe you. Real, small proof beats none: a single named customer works. Never make it up.', {
      fix: { what: 'Add the real proof you have', how: 'A customer quote with a name, a real number of users, a GitHub star count, a Product Hunt badge. If you have nothing yet, show the founder instead. Don\'t invent any of it.', effort: 'hours', speed: 'days', who: 'you', impact: 3 },
    });
  } else {
    add('proof', 3, 'pass', `Proof on your site: ${some(human.proof, 4)}`, human.proof.length >= 2 ? 'Strangers have a reason to believe you.' : 'That\'s a start. A second kind of proof goes a long way.');
  }

  // People
  if (!human.people) {
    add('people', 2, 'info', 'We found no sign of who is behind this', 'A real name and face is the cheapest trust you can add, and Google\'s guidance looks for it too.', {
      fix: { what: 'Add an About page with real names', how: `Create it in ${places.newPage}: who you are, why you built it, where you are. A photo helps. Link it in the footer.`, effort: 'hours', speed: 'days', who: 'you', impact: 2 },
    });
  } else {
    add('people', 3, 'pass', 'People can see who is behind this', 'You\'re not hiding behind a logo.');
  }

  // Contact
  if (!human.contact) {
    add('contact', 3, 'warn', 'We couldn\'t find a way to reach a person', 'Before paying, people check that someone will answer.', {
      fix: { what: 'Add an email address or a contact page', how: 'A plain email link in the footer is enough.', effort: 'minutes', speed: 'today', who: 'agent', impact: 2 },
    });
  } else {
    add('contact', 3, 'pass', 'People can reach you', 'There\'s a contact route on the site.');
  }

  // Legal
  if (!human.legal) {
    add('legal', 2, 'warn', 'We found no link to a privacy policy or terms', 'Buyers look for them before they pay, and app stores ask: Apple lists no app without a privacy policy.', {
      fix: { what: 'Add /privacy and /terms', how: `Create them in ${places.newPage} and link them in the footer. Have a lawyer check them if you handle payments or personal data: don't rely on generated text alone.`, effort: 'hours', speed: 'days', who: 'you', impact: 2 },
    });
  } else {
    add('legal', 2, 'pass', 'Your legal pages are there', 'Privacy and terms are linked.');
  }

  // What a form lets slip. Said only when it is there: most sites have no such form, and that is no praise.
  const open = crawl.pages.filter((p) => p.status < 300 && p.openForms.length).sort((a, b) => Number(b.openForms[0]!.what === 'password') - Number(a.openForms[0]!.what === 'password'));
  if (open.length) {
    const password = open[0]!.openForms[0]!.what === 'password';
    add('open-form', password ? 4 : 2, password ? 'fail' : 'info', `A quick press shows the ${password ? 'password' : 'email'} in the address`, `The form is on the page before the script that runs it. Someone quick, or on a slow phone, presses first, and the browser opens the page again with what they typed in its address. Your host's logs and every script on the page can read it there.`, {
      evidence: open.slice(0, 4).map((p) => ({ url: p.finalUrl, saw: `?${p.openForms[0]!.fields.map((f) => `${f}=…`).join('&')}` })),
      fix: { what: 'Add method="post" to the form', how: 'One word in the form\'s tag. Your own code keeps working as before, and a press that comes too early no longer shows anything.', code: { lang: 'html', file: 'the form', text: '<form method="post">' }, effort: 'minutes', speed: 'today', who: 'agent', impact: password ? 3 : 1 },
    });
  }

  // Freshness
  const year = new Date().getFullYear();
  const footerYear = /©\s*(?:\d{4}\s*[-–]\s*)?(\d{4})/.exec(home.text)?.[1];
  if (footerYear && Number(footerYear) < year - 1) {
    add('fresh', 2, 'warn', `Your footer says © ${footerYear}`, 'Small thing, big signal: it makes people wonder if anyone is still running this.', {
      fix: { what: 'Update the year', how: 'Better still, set it automatically in your footer.', effort: 'minutes', speed: 'today', who: 'agent', impact: 1 },
    });
  } else if (human.lastUpdated) {
    add('fresh', 2, 'pass', 'Your site looks current', `Latest date we found: ${human.lastUpdated}.`);
  }
  // Said only when there is one: most sites have no year in a title, and that is no praise.
  const old = c.aged.pages.filter((p) => p.why === 'year');
  if (old.length) {
    const said = { title: 'Title', heading: 'Heading', address: 'Address', text: 'In the text', date: 'Date' } as const;
    add('old-year', 2, old.some((p) => p.where === 'title') ? 'warn' : 'info', `${plural(old.length, 'page')} still ${old.length === 1 ? 'says' : 'say'} an old year`, 'People choosing between results read the year first, and an old one says the page is old too.', {
      evidence: old.slice(0, 5).map((p) => ({ url: p.url, saw: `${said[p.where]}: ${p.where === 'title' ? p.title : p.says}` })),
      fix: { what: 'Bring them up to date, then change the year', how: 'Check every price, picture and step on the page first. Change the year only once the page has really changed: Google warns against dates that only make a page look new. Keep its address as it is.', effort: 'hours', speed: 'weeks', who: 'agent', impact: 2 },
    });
  }

  // Sharing, and what the tool that made the site left on it
  const left = crawl.leftovers;
  const leftIs = (what: LeftoverKind) => left.some((l) => l.what === what);
  const noOg = !home.ogImage;
  const noTitle = !home.ogTitle;
  const noFav = !home.favicon && !crawl.icon;
  const miss = [noOg && 'a share image', noTitle && 'a share title', noFav && 'a browser icon'].filter(Boolean) as string[];
  const quoted = (words: string) => words.replace(/"/g, '&quot;');
  const tags = `<meta property="og:title" content="${quoted((leftIs('title') ? '' : home.title) || brand.name)}">\n<meta property="og:description" content="${quoted(leftIs('description') ? '' : home.description || '')}">\n<meta property="og:image" content="${crawl.origin}/og.png">\n<meta name="twitter:card" content="summary_large_image">`;
  const picture = 'The share image should be 1200 × 630, made from your real product screen and your own brand colours.';
  if (left.length) {
    const saw: Record<LeftoverKind, string> = { title: `Title: ${home.title}`, description: `Description: ${home.description}`, icon: `Icon: ${left[0]!.maker}'s own, the one a new site starts with`, picture: `Share picture: ${home.ogImage}` };
    const icon = leftIs('icon') || noFav;
    add('share', 2, leftIs('title') ? 'fail' : 'warn', `Your site still wears ${leftoverWords(left)}`, `People see it in the browser tab, in Google and on every link to you, and it says the site isn't finished.${miss.length ? ` It's also missing ${miss.join(' and ')}.` : ''}`, {
      evidence: [{ url: home.finalUrl, saw: left.map((l) => saw[l.what]).join('\n') }],
      fix: {
        what: 'Put your own there',
        how: `${icon ? 'Make an icon from your logo or your first letter: square, 96 × 96 or bigger, and still clear at 16. ' : ''}${leftIs('title') ? 'Write a title that says what you offer, then your name, under 60 letters. ' : ''}${picture} The tags go in ${places.layout}.`,
        code: { lang: 'html', file: places.layout, text: `${icon ? '<link rel="icon" href="/icon.png" type="image/png" sizes="96x96">\n' : ''}${tags}` },
        effort: 'minutes',
        speed: 'today',
        who: 'agent',
        impact: 2,
      },
    });
  } else if (miss.length) {
    add('share', 2, noOg ? 'warn' : 'info', `Your home page is missing ${some(miss, 3)}`, 'This is how your link looks in messages and on social media. A plain grey box gets fewer clicks.', {
      fix: { what: `Add ${some(miss, 3)}`, how: `Put these tags in ${places.layout}. ${picture}`, code: { lang: 'html', file: places.layout, text: tags }, effort: 'minutes', speed: 'today', who: 'agent', impact: 2 },
    });
  } else {
    add('share', 2, 'pass', 'Your link looks good when shared', 'Share image, title and icon are all set.');
  }

  // Dead-end page
  // A page that draws itself in the browser shows us nothing: then we don't know what a person sees there.
  if (crawl.notFound.ok && !crawl.notFound.hasLinks && crawl.notFound.words >= 5 && !crawl.notFound.drawsItself) {
    add('404-page', 1, 'warn', 'Your "not found" page is a dead end', 'Someone followed a bad link and has nowhere to go.', {
      fix: { what: 'Add links to your 404 page', how: 'Your own header, a search box or a link home will do.', effort: 'minutes', speed: 'today', who: 'agent', impact: 1 },
    });
  } else if (crawl.notFound.ok && crawl.notFound.hasLinks) {
    add('404-page', 1, 'pass', 'Your "not found" page helps people back', 'It has links to the rest of your site.');
  }

  return out;
}
