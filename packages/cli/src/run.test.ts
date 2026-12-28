import { describe, expect, test } from 'bun:test';
import type { RunSheet } from '@ranktape/engine';
import { runLines } from './commands/run';

const plain = (lines: string[]) => lines.map((l) => l.replace(/\u001b\[[0-9;]*m/g, ''));

const sheet = (over: Partial<RunSheet> = {}): RunSheet => ({
  run: 'r1',
  site: 'clipten.com',
  owner: 'The owner of clipten.com pressed Run in RankTape and sees each result there the moment it arrives.',
  jobs: [
    { job: 'google', title: "Google's numbers", how: 'Only if you have a tool that reads Google Search Console for clipten.com: …', left: [], done: 0, of: 1 },
    { job: 'searches', title: 'Where the site stands', how: 'For each one: search the web for it exactly as written…', left: ['copyq alternative', 'clipboard manager for mac'], done: 1, of: 3 },
    { job: 'questions', title: 'What AI answers say', how: 'For each one: answer it the way you would for a buyer…', left: [], done: 2, of: 2 },
  ],
  rules: ['Send only what you really got.', 'This run only looks. Change nothing on the site.'],
  then: 'When you have sent everything, run `ranktape run` once more: it says what came back, or what was added.',
  ...over,
});

describe('ranktape run, as an AI reads it in a terminal', () => {
  test('what is left is listed under how to send it; a job with nothing left takes one line', () => {
    expect(plain(runLines(sheet()))).toEqual([
      'Run for clipten.com',
      'The owner of clipten.com pressed Run in RankTape and sees each result there the moment it arrives.',
      '',
      "Google's numbers",
      '  Only if you have a tool that reads Google Search Console for clipten.com: …',
      '',
      'Where the site stands  1 of 3 sent',
      '  For each one: search the web for it exactly as written…',
      '    - copyq alternative',
      '    - clipboard manager for mac',
      '',
      'What AI answers say  2 of 2 sent',
      '  All sent.',
      '',
      'Rules',
      '  - Send only what you really got.',
      '  - This run only looks. Change nothing on the site.',
      '',
      'When you have sent everything, run `ranktape run` once more: it says what came back, or what was added.',
    ]);
  });

  test('when everything is in, it says what came back and leaves the rules out', () => {
    const done = sheet({
      jobs: [{ job: 'searches', title: 'Where the site stands', how: '…', left: [], done: 3, of: 3 }],
      came_back: ['In the first ten for 2 of 3 searches in Claude web search.', 'Named in 1 of 2 AI answers.'],
      then: 'Nothing is left. Tell the owner what came back in two or three lines, in plain words.',
    });
    expect(plain(runLines(done))).toEqual([
      'Run for clipten.com',
      'The owner of clipten.com pressed Run in RankTape and sees each result there the moment it arrives.',
      '',
      'Where the site stands  3 of 3 sent',
      '  All sent.',
      '',
      'What came back',
      '  In the first ten for 2 of 3 searches in Claude web search.',
      '  Named in 1 of 2 AI answers.',
      '',
      'Nothing is left. Tell the owner what came back in two or three lines, in plain words.',
    ]);
  });

  test('a run closed before everything came back says so, never "all sent"', () => {
    const stopped = sheet({
      jobs: [
        { job: 'searches', title: 'Where the site stands', how: '…', left: [], done: 1, of: 3 },
        { job: 'questions', title: 'What AI answers say', how: '…', left: [], done: 2, of: 2 },
      ],
      came_back: ['In the first ten for 1 of 1 search in Claude web search.'],
      then: 'This run is over: it was closed before everything came back. Tell the owner what came back in two or three lines, in plain words. For a new run now, run `ranktape run --again`.',
    });
    expect(plain(runLines(stopped))).toEqual([
      'Run for clipten.com',
      'The owner of clipten.com pressed Run in RankTape and sees each result there the moment it arrives.',
      '',
      'Where the site stands  1 of 3 sent',
      '  The run was closed before the rest came back.',
      '',
      'What AI answers say  2 of 2 sent',
      '  All sent.',
      '',
      'What came back',
      '  In the first ten for 1 of 1 search in Claude web search.',
      '',
      'This run is over: it was closed before everything came back. Tell the owner what came back in two or three lines, in plain words. For a new run now, run `ranktape run --again`.',
    ]);
  });
});
