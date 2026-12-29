import { spawn } from 'node:child_process';
import { readFileSync } from 'node:fs';
import { VERSION, orElse } from '@ranktape/engine';
import { usePdfMaker } from '@ranktape/report';
import { blindCommand } from './commands/blind';
import { mapCommand } from './commands/blindmap';
import { linksCommand } from './commands/links';
import { answerCommand, unansweredCommand } from './commands/unanswered';
import { agentCommand, dataCommand, deployCommand, leaveCommand, privateCommand } from './commands/agent';
import { connectCommand } from './commands/connect';
import { earthCommand, installCommand, payCommand, reportsSent, setupCommand, readsCommand, statusCommand } from './commands/site-setup';
import { guardCommand, themeCommand } from './commands/design';
import { gapsCommand } from './commands/gaps';
import { gateCommand, type Agent } from './commands/gate';
import { jobCommand, startHook } from './commands/job';
import { growCommand } from './commands/grow';
import { howCommand } from './commands/how';
import { runCommand } from './commands/run';
import { brandCommand, compareCommand, disconnectCommand, feedCommand, fixesCommand, keywordsCommand, publishCommand, rivalsCommand, sitesCommand, tasksCommand } from './commands/reports';
import { brainCommand, doctorCommand, initCommand, skillCommand } from './commands/setup';
import { testCommand } from './commands/test';
import { domainCommand } from './commands/domain';
import { roadCommand } from './commands/road';
import { performanceCommand } from './commands/performance';
import { madeCommand } from './commands/made';
import { paceCommand } from './commands/pace';
import { toolCommand } from './commands/tool';
import { weekCommand } from './commands/week';
import { writeCommand } from './commands/write';
import { pdfMaker } from './pdf-maker';
import { downloadedAs, downloadedFrom, fromEnv, newerCopy } from './project';
import { beQuiet, bold, CliError, dim, flag, forShell, has, note, parseArgs, say } from './ui';

const HELP = `${bold('ranktape')} ${dim(VERSION)}  Test any website. Then let your AI agent fix what it finds.

${bold('Connect')}  ${dim('your site to your dashboard, in one command')}
  ranktape setup [site]       Everything: you approve once in your browser and choose what it may do.
                             Then it adds the tag, connects your payments, deploys if you allowed it,
                             and checks it works. Run it again any time: it only does what's missing.
                             --no-payments  --no-deploy  --deploy-command "<cmd>"  --dry-run  --json
  ranktape install            Just the tag (--dry-run shows what would change, --all-pages includes pages
                             with no tracker at all, which are otherwise left alone)
  ranktape pay [company]      Connect a payment company. Your key stays on this computer
                             --key-from keychain:<name> | op://<vault>/<item>/<field>
  ranktape status [--wait 60] Is it really working?
  ranktape reads              See when AI apps read your site: adds one small file on Vercel, Next.js, Netlify or
                             Cloudflare Pages. --dry-run shows it first. --test checks it once it's deployed
  ranktape earth              Show your live visitors on your website: our planet with real numbers on it.
                             Gives you the lines to add. --style globe|card  --theme light|dark  --corner  --off  --json

${bold('Every week')}
  ranktape week               What Google is doing, and the eight things to look at on your site this week, read live
                             from Google and Bing. --rules opens the page behind every rule again. --md  --json

${bold('What do people type that few have made?')}
  ranktape gaps ["<what you sell>" | site]   What people type about it, and how many websites have made that page:
                             counted in 2.4 billion web addresses, on this computer. No key, no account.
                             --check keywords.txt asks both about a list you or your AI has already
                             --many 15  --has "dentists, vets"  --picture  --country IN  --json

${bold('What has nobody answered?')}
  ranktape unanswered <site>  Questions people type that no page standing there answers, the widest hole first. It reads
                             those pages line by line: a hole is a hole, not a guess from their links.
                             --about "late fees"  --questions file.txt  --many 8  --country IN  --ai claude  --json
  ranktape answer [1]         The page that fills it: asks what only you know, writes it from your facts, and sets it
                             blind among the pages that stand there, up to three tries.
                             --facts file.md  --site x  --out page.md  --tries 3  --json
  ranktape links [1]          Who has a reason to link to it: pages that write about this and leave out what yours says,
                             the line where it belongs, and what one link from each would do for your domain.
                             --page https://yoursite.com/the-page  --site x  --json

${bold('Is your domain growing?')}
  ranktape dp [site]          Domain Performance: how many people it brings by itself, as one number. 10 people in 28 days
                             are 10, 100 are 20, 1,000 are 30. With what moved it: search, AI, links, your name.
                             --log access.log reads your server's log here and sends nothing
                             --people 1200 --before 800  from numbers you have  --json

${bold('Would an AI use your words?')}
  ranktape blind <page> ["question"]   Your lines among the lines of the pages that answer the same thing, names off,
                             shuffled, ten rounds. Your own AI writes the answer and we count whose lines it used.
                             --rewrite writes yours again from facts on your page and tests it  --with new.md
                             --against url,url  --rounds 10  --ai claude|codex|gemini|ollama  --model x  --json
  ranktape blind <site> --map          The whole site: eight questions its next customers ask, the page that answers each,
                             and whether an AI uses it. Run it again and it asks the same ones.
                             --questions file.txt  --many 8  --fresh  --json

${bold('Make your AI a senior SEO')}
  ranktape brain              One command, once in your site's folder. Your AI gets the guides, the steps for the job at
                             hand when you ask for something, and can't say "done" while its change would cost you
                             your place on Google. Claude Code, Codex, Gemini CLI, Cursor.   ranktape brain off
  ranktape job "<your words>"  The steps for exactly that job, what never to do, and how to see that it worked.
                             30 jobs: a page that isn't in Google, a move, a shop, a drop, AI answers…
                             --rules shows the exact words of Google's own page behind every step  --json
  ranktape gate               Would this change cost you your place on Google? Pages that vanish, a noindex left in,
                             one main address for all, made-up stars. --base main  --json  --github
  ranktape gate install       Only these two, without the guides. --for claude,codex,gemini,cursor
                             --action looks at every pull request on GitHub
  ranktape gate ok <what> "why"   You want exactly this: kept, on your word.   ranktape gate off   takes it out
  ranktape gate log           What your AI was sent back for so far

${bold('Test')}
  ranktape test <site>        Run the full test. Writes a PDF, Markdown for your AI, and JSON.
                             --pages 30  --brand X  --category "…"  --rivals a.com,b.com
                             --local  --no-search  --no-browser  --no-pdf  --json
  ranktape fixes              Every fix, with the exact change to make
  ranktape brand              Your name, and the ways people get it wrong
  ranktape keywords           What people really search, and which pages answer it
  ranktape rivals             You and your competitors
  ranktape made <site>        Pages that are one page with a word swapped, which Google takes out of its results.
                             --pages 200  --json
  ranktape domain <site>      Its place among 126 million websites, who makes it strong, and what one more link
                             would do. No account.  --from github.com  --json
  ranktape road <site>        How many links is it from Hacker News, through whom, and who would make it shorter.
                             No account.  --from wikipedia.org  --like rival.com  --json
  ranktape compare            What changed between your last two tests
  ranktape tasks              Searches for an AI agent to finish
  ranktape feed "<q>" --results '[…]'   Give the test your agent's search results

${bold('Build')}
  ranktape init               A short interview. Makes every later test sharper
  ranktape theme [folder|url] Write down your design, so new pages match it
  ranktape guard [files]      Check new pages: your design only, no AI tells, no made-up proof
  ranktape write <file|url>   Check a draft before it goes live: answer first, facts with sources, something
                             new, a real call. --query "…"  --subject X  --rivals url,url  --before old.md  --json
  ranktape tool <url|file>    Check a calculator, checker or generator you built against the ones on Google's first
                             page: what they all have, and where most are weaker. --for "late fee calculator"  --json
  ranktape pace [new pages]   How many new pages may go live today and this week, from this folder's git
                             history (or --site https://…). Never the burst that reads as mass-made
  ranktape skill install      The guides alone, for Copilot and anything that reads AGENTS.md

${bold('Grow')}  ${dim('with a RankTape account')}
  ranktape run                Everything looked at again. Prints the searches to look up and the questions to ask;
                             each result you send counts on the dashboard at once. --cannot google  --again  --json
  ranktape grow plan          What's happening in search, and what to do next, biggest blocker first
  ranktape grow pages         Every page: where it stands, why, and the next move. Most to win first
  ranktape grow page /pricing Everything measured about one page
  ranktape grow rankings      Your place in each search that was looked up, and who is above you
  ranktape grow gaps          What your competitors have a page for and you don't. Works on the first day
  ranktape grow keywords "<idea>"   Every way people type an idea
  ranktape grow brief "<search>"    What the top pages cover, and what yours is missing
  ranktape grow track "<search>"    Follow a search's position over time
  ranktape grow research      Open every page, read what ranks, look for the site elsewhere
  ranktape grow help          All of them, and how your AI sends in what it reads

${bold('Track')}  ${dim('with a RankTape account')}
  ranktape connect            Link this computer to your dashboard
  ranktape disconnect         Forget that link, and the key it left here
  ranktape publish            Send your latest test to your dashboard
  ranktape deploy             Mark that you just went live
  ranktape agent start|log|file|note|ask|inbox|end
                             Your agent's work, live in your dashboard
  ranktape leave [/page]      Why people leave a page, from real visits
  ranktape private            Your admin area: who opened it, and what a stranger gets there.
                             ranktape private check /admin  tries an address from outside
  ranktape data clicks|pageviews   Raw rows, as JSON

  ranktape how "<question>"   How to do anything in your dashboard, press by press: "connect razorpay", "invite my team".
                             With a link that rings the button to press on your own screen, and one with pictures.
                             On its own it lists them all. --open opens it in your browser  --json
  ranktape doctor             What's set up, and what would make the test sharper
`;

/** Hands over to the newest CLI when this copy is an old one. Takes a moment only when there is something newer. */
async function ranNewest(argv: string[]): Promise<boolean> {
  const mine = downloadedAs();
  if (!mine || fromEnv('FRESH')) return false;
  const res = await fetch(`${downloadedFrom()}/api/health`, { signal: AbortSignal.timeout(2500) }).catch(orElse(null, '[update] asking for the newest CLI', downloadedFrom()));
  void res?.body?.cancel();
  const newest = newerCopy(mine, res?.headers.get('x-ranktape-cli'));
  if (!newest) return false;
  note(dim('  Updating to the newest RankTape CLI…'));
  return new Promise((resolve) => {
    const child = spawn('npx', ['--yes', '--prefer-offline', newest, ...forShell(argv)], {
      stdio: 'inherit',
      shell: process.platform === 'win32',
      env: { ...process.env, RANKTAPE_FRESH: '1', npm_config_update_notifier: 'false', npm_config_loglevel: 'error' },
    });
    child.on('error', () => resolve(false));
    child.on('close', (code) => {
      process.exitCode = code ?? 1;
      resolve(true);
    });
  });
}

const JUST_WORDS = new Set([undefined, 'help', '--help', '-h', 'version', '--version', '-v']);

async function main(): Promise<void> {
  const [command, ...rest] = process.argv.slice(2);
  const args = parseArgs(rest);
  if (has(args, 'json')) beQuiet();
  usePdfMaker(pdfMaker);
  // Asking about a command never runs it: an AI reading `earth --help` must not change anything. Grow has its own help.
  if (command !== 'grow' && (has(args, 'help') || has(args, 'h'))) return void say(HELP);
  if (!JUST_WORDS.has(command) && (await ranNewest(process.argv.slice(2)))) return;
  switch (command) {
    case undefined:
    case 'help':
    case '--help':
    case '-h':
      return void say(HELP);
    case 'version':
    case '--version':
    case '-v':
      return void say(VERSION);
    case 'setup':
      return setupCommand(args);
    case 'install':
      return installCommand(args);
    case 'pay':
    case 'payments':
      return payCommand(args);
    case 'status':
      return statusCommand(args);
    case 'earth':
      return earthCommand(args);
    case 'reads':
      return readsCommand(args);
    case 'test':
      return testCommand(args);
    case 'fixes':
      return fixesCommand(args);
    case 'brand':
      return brandCommand(args);
    case 'keywords':
      return keywordsCommand(args);
    case 'rivals':
      return rivalsCommand(args);
    case 'tasks':
      return tasksCommand(args);
    case 'feed':
      return feedCommand(args);
    case 'compare':
      return compareCommand(args);
    case 'publish':
      return publishCommand(args);
    case 'init':
      return initCommand(args);
    case 'theme':
      return themeCommand(args);
    case 'brain':
      return brainCommand(args);
    case 'job':
    case 'jobs':
      return flag(args, 'hook') ? void say(startHook(flag(args, 'hook') as Agent, readFileSync(0, 'utf8'))) : jobCommand(args);
    case 'gate':
      return gateCommand(args);
    case 'guard':
      return guardCommand(args);
    case 'write':
      return writeCommand(args);
    case 'pace':
      return paceCommand(args);
    case 'blind':
      return args.flags.map === undefined ? blindCommand(args) : mapCommand(args);
    case 'gaps':
      return gapsCommand(args);
    case 'unanswered':
      return unansweredCommand(args);
    case 'answer':
      return answerCommand(args);
    case 'links':
      return linksCommand(args);
    case 'week':
      return weekCommand(args);
    case 'made':
      return madeCommand(args);
    case 'tool':
      return toolCommand(args);
    case 'domain':
      return domainCommand(args);
    case 'road':
      return roadCommand(args);
    case 'dp':
    case 'performance':
      return performanceCommand(args);
    case 'how':
      return howCommand(args);
    case 'skill':
      return skillCommand(args);
    case 'connect':
      return connectCommand(args);
    case 'disconnect':
      return disconnectCommand(args);
    case 'sites':
      return sitesCommand(args);
    case 'grow':
      return growCommand(args);
    case 'run':
      return runCommand(args);
    case 'agent':
      return agentCommand(args);
    case 'deploy':
      return deployCommand(args);
    case 'leave':
      return leaveCommand(args);
    case 'private':
      return privateCommand(args);
    case 'data':
      return dataCommand(args);
    case 'doctor':
      return doctorCommand(args);
    default:
      // `ranktape clipten.com` is the obvious thing to type.
      if (/\./.test(command) || /^https?:/.test(command)) return testCommand(parseArgs([command, ...rest]));
      throw new CliError(`Unknown command "${command}". Run: ranktape help`);
  }
}

main().then(() => reportsSent()).catch(async (e: unknown) => {
  await reportsSent(2000);
  if (e instanceof CliError) {
    process.stderr.write(`${e.message}\n`);
    process.exit(1);
  }
  process.stderr.write(`Something went wrong: ${(e as Error).stack ?? e}\n`);
  if (has(parseArgs(process.argv.slice(2)), 'debug')) process.stderr.write(`${String(e)}\n`);
  process.exit(1);
});
