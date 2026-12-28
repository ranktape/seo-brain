import { existsSync, readFileSync, writeFileSync } from 'node:fs';
import { join } from 'node:path';
import {
  bestChances, covers, defaultFetcher, kindOf, LETTER_WRITER, letterPrompt, linksOutOf, mayLink, nobodySays, notesFor, pool, READER, readAbout, readAnswers, readLetter, readPrompt, readSorted, shortAddress, SORTER, sortPrompt, spotFor,
  type Fetcher, type LinkChance, type LinksOut, type Need, type OneMore, type Stands,
} from '@ranktape/engine';
import { patientFetch } from '../api';
import { bareDomain, defaultApp, reportsDir } from '../project';
import { findTaster, writerFor, type Taster } from '../taster';
import { bold, CliError, dim, flag, green, has, note, onOneLine, progress, say, yellow, type Args } from '../ui';
import type { Domain } from './domain';
import { chosen, cut, draftFor, formFor, here, lastLook, ownersFacts, pageOne, slug } from './unanswered';

/** Pages an AI looks through at once, and in all. */
const A_TABLE = 9;
const MOST = 27;
const SHOWN = 8;
/** A page that hasn't half of the question's words is about something else, or in another language. */
const SAME_LANGUAGE = 0.5;
/** Pages that link to nobody are shown only when fewer than this many others are left. */
const ENOUGH = 3;
const LETTERS = 3;
/** Passages of one page for each need, the last time it is looked at. */
const ONCE_MORE = 10;

type Ask = (site: string, from: string) => Promise<Domain | null>;
/** RankTape's free address, the one `ranktape domain` asks. A place it can't tell is left out, never guessed. */
const askMap: Ask = async (site, from) => {
  const res = await patientFetch(`${defaultApp()}/api/strength?site=${encodeURIComponent(bareDomain(site))}&from=${encodeURIComponent(bareDomain(from))}`, { headers: { Accept: 'application/json' } }).catch((e: Error) => (note(yellow(`  The map didn’t answer for ${from}: ${e.message}`)), null));
  return res?.ok ? ((await res.json().catch(() => null)) as Domain | null) : null;
};

/**
 * ranktape links [1 | "the question"] [--page https://yoursite.com/the-page] [--site x] [--ai claude] [--json]
 * Who has a reason to link to your page: the pages that write about it and leave out what yours says.
 */
export async function linksCommand(a: Args, fetcher: Fetcher = defaultFetcher, given?: Taster, map: Ask = askMap): Promise<void> {
  const looked = lastLook(flag(a, 'site'));
  const o = chosen(looked, a._.join(' ').trim());
  const facts = ownersFacts(flag(a, 'facts') ?? formFor(o.question));
  const draft = existsSync(draftFor(o.question)) ? readFileSync(draftFor(o.question), 'utf8') : '';
  const page = flag(a, 'page');
  if (page && !/^https?:\/\//i.test(page)) throw new CliError('--page is the whole address of your page, with https:// in front.');
  const none = nobodySays(o);
  if (!none.length) throw new CliError('Everything about this is said by others already, so nobody is missing your page. Pick one with a hole: ranktape unanswered ' + looked.site);
  const taster = given ?? (await findTaster(flag(a, 'ai'), flag(a, 'model')));
  const p = progress();
  try {
    p.step('Finding pages that write about it');
    const outs = new Map<string, LinksOut>();
    const seen = (html: string, at: string) => void outs.set(at, linksOutOf(html, at));
    // The page one itself, and the pages that stand for each thing it leaves out.
    const searches = [o.question, ...none.slice(0, 2).map((n) => n.ask)];
    const found = await pool(searches, 3, (q) => pageOne(q, looked.site, taster, fetcher, seen).catch((e: Error) => (note(yellow(`  Not searched: “${q}”, ${e.message}`)), null)));
    if (!found.some(Boolean)) throw new CliError('The search gave nothing back. Try again in a minute.');
    const pages = found.flatMap((f) => f?.pages ?? []).filter((x, i, all) => all.findIndex((y) => y.url === x.url) === i && mayLink(kindOf({ url: x.url, title: x.title }), x.url) && covers(o.question, `${x.title ?? ''} ${x.markdown}`) >= SAME_LANGUAGE).slice(0, MOST);
    if (!pages.length) throw new CliError('Only shops, tools and front pages stand there. None of them has a place for a source.');

    p.step('Reading what each of them leaves out', `${pages.length} pages`);
    // What your page really says of it. Before there is a page: all of it, to see who would be waiting.
    const all = none.map((n): Need => ({ ask: n.ask, like: n.yours ?? '' }));
    const says = facts || draft || all.map((n) => n.like).join('\n');
    const yours = says.trim() ? notesFor(all, [{ url: '', markdown: says }], 4) : [];
    const filled = yours[0]?.text ? readAnswers(await taster.ask(READER, readPrompt(o.question, all, yours)), all.length, yours) : [];
    const needs = filled.some((f) => f.length) ? all.filter((_, k) => filled[k]!.length) : all;
    const tables = Array.from({ length: Math.ceil(pages.length / A_TABLE) }, (_, i) => pages.slice(i * A_TABLE, (i + 1) * A_TABLE));
    const about = looked.about ?? `${looked.site}`;
    const [rivals, ...lacking] = await Promise.all([
      taster.ask(SORTER, sortPrompt(about, pages.slice(0, 26))).then((t) => readSorted(t, pages.length)),
      ...tables.map(async (table) => {
        // The question itself stands first: a page with not one word near to the need is the one that leaves it out, and it must be on the table.
        const asked: Need[] = [{ ask: o.question, like: '' }, ...needs];
        const notes = notesFor(asked, table, 3);
        const said = await taster.ask(READER, readPrompt(o.question, asked, notes));
        const same = readAbout(said, table.length);
        const answers = readAnswers(said, asked.length, notes).slice(1);
        return table.map((_, i) => ((same && !same.includes(i)) ? [] : needs.filter((_, k) => !answers[k]!.some((x) => x.page === i)).map((n) => n.ask)));
      }),
    ]);
    const lacks = lacking.flat();
    const chances = pages.flatMap((x: Stands, i): LinkChance[] => {
      if (rivals.has(i) || !lacks[i]!.length) return [];
      // Of the things it leaves out, the one its own words come nearest to: there the reader is waiting for it.
      const near = lacks[i]!.map((ask) => ({ ask, spot: onOneLine(spotFor(needs.find((n) => n.ask === ask)!, x)) })).sort((m, n) => covers(n.ask, n.spot) - covers(m.ask, m.spot));
      return [{ url: x.url, title: onOneLine(x.title ?? ''), lacks: near.map((n) => n.ask), spot: near[0]!.spot, out: outs.get(x.url) ?? { followed: [], held: [] } }];
    });

    let done = 0;
    const hosts = [...new Set(chances.map((c) => bareDomain(c.url)))];
    const worth = new Map<string, OneMore>();
    let now: Domain | null = null;
    await pool(hosts, 3, async (host) => {
      const d = await map(looked.site, host);
      p.step('What one link from each would do', `${++done} of ${hosts.length}`);
      now ??= d;
      if (d?.link) worth.set(host, d.link as OneMore);
    });
    for (const c of chances) c.link = worth.get(bareDomain(c.url));
    // One page of a website: two mails to the same people about the same thing are one too many.
    const each = bestChances(chances).filter((c, i, all) => all.findIndex((x) => bareDomain(x.url) === bareDomain(c.url)) === i);
    const linking = each.filter((c) => c.out.followed.length || c.out.held.length);
    // "You leave this out" goes into a mail to a person, so it has to be true: each page alone, and nearly all it says about it.
    p.step('Reading each of them once more');
    const sure = await pool((linking.length >= ENOUGH ? linking : each).slice(0, SHOWN + 4), 6, async (c): Promise<LinkChance | null> => {
      const own = pages.find((x) => x.url === c.url)!;
      const open = needs.filter((n) => c.lacks.includes(n.ask));
      const notes = notesFor(open, [own], ONCE_MORE);
      if (!notes[0]!.text) return c;
      const answers = readAnswers(await taster.ask(READER, readPrompt(o.question, open, notes)), open.length, notes);
      const lacks = c.lacks.filter((ask) => !answers[open.findIndex((n) => n.ask === ask)]!.length);
      return lacks.length ? { ...c, lacks, spot: onOneLine(spotFor(open.find((n) => n.ask === lacks[0])!, own)) } : null;
    });
    const best = sure.filter((c): c is LinkChance => c !== null).slice(0, SHOWN);
    const known = [facts, draft].filter(Boolean).join('\n\n');
    if (known && best.length) {
      p.step(`${taster.name} writes the first mails`, `${Math.min(LETTERS, best.length)}`);
      const at = page ?? '(the address of your page)';
      const writer = given ?? (await writerFor(taster, flag(a, 'writer') ?? flag(a, 'model')));
      await Promise.all(best.slice(0, LETTERS).map(async (c) => {
        const said = await writer.ask(LETTER_WRITER, letterPrompt(c, facts || draft, at)).catch((e: Error) => (note(yellow(`  No mail for ${shortAddress(c.url)}: ${e.message}`)), ''));
        c.letter = readLetter(said, [known, at, c.title, c.url, c.spot, c.lacks.join(' '), looked.site].join('\n')) || undefined;
      }));
    }
    p.done();
    const file = join(reportsDir(), `links-${slug(o.question)}.json`);
    const place = (now as Domain | null)?.place ?? null;
    writeFileSync(file, JSON.stringify({ site: looked.site, question: o.question, page: page ?? null, at: new Date().toISOString(), place, read: pages.length, chances: best }, null, 2));
    if (has(a, 'json')) return void say(readFileSync(file, 'utf8').trim());

    say(`\n  ${bold(`“${o.question}”`)}`);
    say(dim(`  ${pages.length} pages write about it. ${chances.length} seem to leave out something ${filled.some((f) => f.length) ? 'yours says' : 'an answer needs'}${rivals.size ? `, and ${rivals.size} belong to somebody who sells what you sell` : ''}.`));
    say(`  ${bold(looked.site)} ${place ? `stands at #${place.toLocaleString('en-US')} of 126 million websites.` : 'has no place on the map of the web yet: nobody it knows links there.'}\n`);
    if (!best.length) return void say('  Nobody left here to write to. Look at another question, or make your fact stronger: a number nobody has.\n');
    for (const [i, c] of best.entries()) {
      const l = c.link;
      const lift = l?.is === 'new' && l.then ? `${place ? `${green(`+${(place - l.then.place).toLocaleString('en-US')}`)} places` : `brings you to ${green(`#${l.then.place.toLocaleString('en-US')}`)}`}` : l?.is === 'hides' ? dim('hides its links from the map') : dim('not on the map');
      const gives = c.out.followed.length ? `links to ${c.out.followed.length} other websites here` : c.out.held.length ? 'links out, marked as not to count' : yellow('links to nobody on this page');
      say(`  ${String(i + 1).padStart(2)}  ${bold(shortAddress(c.url))}  ${lift}  ${dim(gives)}`);
      say(`      ${c.url}`);
      say(`      leaves out: ${c.lacks[0]}`);
      if (c.spot) say(dim(`      it belongs by: “${cut(c.spot, 120)}”`));
    }
    const first = best.find((c) => c.letter);
    if (first) {
      say(`\n  ${bold(`To the writer of ${shortAddress(first.url)}`)}  ${dim('change it until it is yours')}\n`);
      say(first.letter!.split('\n').map((x) => `  ${x}`).join('\n'));
    } else if (!known) say(`\n  ${dim('With your facts filled in, it writes the first mails too:')} ${bold(`ranktape answer "${o.question}"`)}`);
    say(`\n  One person at a time, from your own address. Never pay for it, never swap it: Google calls both spam.`);
    say(dim(`  The place is our own open sum on the public map of links (Common Crawl): who links to you, how strong they are, how many`));
    say(dim(`  others they link to. Ahrefs says its Domain Rating is made of the same three. All of them: ${here(file)}`));
  } finally {
    p.done();
  }
}
