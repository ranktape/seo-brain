import { OUTSIDE_WORDS } from './rules';
import { likely, type ToolIdea } from './tools';

/**
 * The whole request for the owner's AI: one small tool, or one template, from the searches it answers to the five cases
 * it must get right. Written once here, so the dashboard, the command line and an AI app hand over the same words.
 */

const DAY_NAME = (at: number) => new Date(at).toLocaleDateString('en-GB', { day: 'numeric', month: 'long', timeZone: 'UTC' });
const n0 = (n: number) => Math.round(n).toLocaleString('en-US');
/** Somebody else's words on one line, in curly quotes. */
const quoted = (s: string, most = 90) => {
  const line = s.replace(/[\u0000-\u001f\u007f\u200b-\u200f\u2028-\u202e\ufeff]/g, ' ').replace(/[“”"]/g, "'").replace(/\s+/g, ' ').trim();
  return `“${line.length > most ? `${line.slice(0, most - 1).trimEnd()}…` : line}”`;
};

/** "late fee calculator" → "/late-fee-calculator" */
export const pathFor = (name: string): string => `/${name.normalize('NFKD').replace(/\p{M}+/gu, '').toLowerCase().replace(/[^\p{L}\p{N}]+/gu, '-').replace(/^-+|-+$/g, '').slice(0, 60)}`;

const KEEP = "Build it in my site's own design: its fonts, colours and buttons. Use only true facts about my product, and ask me when you don't know one. Work on a local branch and don't deploy until I've looked at it.";
const ONE = 'One page for all of these searches. Never a second page with a word swapped, and never a second website for it: Google counts both as spam.';
const CARE = "If a wrong answer could cost somebody money or harm them (tax, law, health, safety), take the rule from the official source, put its name and date on the page, and tell me who should check it before it goes live.";

function facts(i: ToolIdea): string {
  const [top, ...others] = i.searches;
  const lines = [`What people type: ${quoted(top!.q)}${others.length ? `, and ${others.length === 1 ? 'one more way of saying it' : `${others.length} more ways of saying it`}: ${others.slice(0, 6).map((s) => quoted(s.q)).join(', ')}` : ''}.`];
  const typed = i.volume ? i.searches.find((s) => s.volume === i.volume) : undefined;
  if (typed) lines.push(`About ${n0(i.volume!)} people a month type ${quoted(typed.q)} (Google Ads' own number).`);
  if (i.shown) lines.push(`Google showed my site ${n0(i.shown)} ${i.shown === 1 ? 'time' : 'times'} for these in 4 weeks${i.place ? `, around place ${Math.round(i.place)}` : ''}.`);
  if (i.rival) lines.push(`Found for it already: ${i.rival.host}, place ${i.rival.place} for ${quoted(i.rival.q)}.`);
  lines.push(i.page ? `Where it goes: on ${i.page}, above the text. Google already shows that page for it, so don't make a new one.` : `Where it goes: one new page, ${pathFor(i.name)}.`);
  if (i.seen) lines.push(`Google's first page for ${quoted(i.seen.q)} on ${DAY_NAME(i.seen.at)}: ${i.seen.n} of ${i.seen.of} are ${i.make === 'tool' ? 'tools' : 'templates'}${i.smaller ? `, ${i.smaller} of them on smaller websites than mine` : ''}. The first of them:\n${i.seen.first.filter((r) => r.kind === i.make).slice(0, 3).map((r) => `- ${r.url} ${quoted(r.title, 80)}`).join('\n')}`);
  else lines.push(`Nobody has looked at Google's first page for it yet.${likely(i) ? ` For ${i.usual.n} of ${i.usual.of} searches with words like these, at least three of the first ten were ${i.make === 'tool' ? 'tools' : 'templates'}.` : ''}`);
  return lines.join('\n');
}

export function toolJob(i: ToolIdea): string {
  const look = i.seen ? '' : `Search for ${quoted(i.searches[0]!.q)} first and look at the first ten results. If fewer than three are ${i.make === 'tool' ? 'tools people can use on the page' : 'templates people can take'}, tell me and stop: Google gives those people something else. `;
  const tool = [
    `1. ${look}Open the first three and use them. Write down what each asks for, what it answers, and what is slow, missing or behind a sign-up. Say in two lines what mine would do better for my customers. If you find nothing, tell me and stop.`,
    '2. Before you build, show me the smallest version: at most four fields, the answer on the page at once, no sign-up and no e-mail address. Write out the rule it works by, and the page the rule comes from. Wait for my yes.',
    '3. Put the heading, the fields, one worked example and two sentences on how it is worked out in the HTML itself, not only in a script. Every field has a label and arrives with a real example in it. The tool stands above the text.',
    "4. If nothing private is typed in, keep what people chose in the page's address, so a result can be sent to somebody.",
    '5. Work out five cases by hand, with a zero, a very big number and a wrong entry among them, and show me that the tool gets each one right. Try it on a phone.',
    '6. Under the answer, one quiet line about what my product does next for this person. Link to the tool from two or three of our pages people already visit.',
    `7. When it runs, check the page with RankTape (\`check_tool_page\`, or \`ranktape tool <address> --for "${i.name}"\`) and mend what it names.`,
  ];
  const template = [
    `1. ${look}Open the first three. Write down what each gives, in which formats, and what is missing, ugly or behind a sign-up. Say in two lines what mine would do better for my customers. If you find nothing, tell me and stop.`,
    '2. Before you build, show me the smallest honest version: the one we use ourselves, or would, filled in with one true example. Wait for my yes.',
    '3. Show the whole template on the page itself, as real text and tables, before any button. No sign-up and no e-mail address.',
    '4. Under it, the ways to take it: copy it, and the formats people named in their searches. Open each file and check that it looks right.',
    '5. Say in two sentences when to use it and when not to.',
    '6. One quiet line about what my product does with it next. Link to the page from two or three of our pages people already visit.',
  ];
  return [
    i.make === 'tool' ? `Make one small tool on my site: ${quoted(i.name)}.` : `Make one free template on my site: ${quoted(i.name)}.`,
    facts(i),
    (i.make === 'tool' ? tool : template).join('\n'),
    `${ONE} ${CARE}`,
    `${KEEP} When it is live, tell RankTape (its \`ship\` tool with live: true), so what it did is measured.`,
    OUTSIDE_WORDS,
  ].join('\n\n');
}
