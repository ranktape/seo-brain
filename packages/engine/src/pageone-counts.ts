import type { PageOneCount, Sign } from './pageone';

/**
 * What stood on Google's first page on 2026-12-26: 220 searches people type, 11 for each sign, read from Google's Web tab in US
 * English and sorted by pageone.ts. Written by studies/page-one/count.ts, never by hand.
 */
export const STUDY: { read: string; searches: number; results: number; by: Record<Sign, PageOneCount> } = {
  read: '2026-12-26',
  searches: 220,
  results: 2200,
  by: {
    'work-out': { searches: 11, tools3: 8, templates3: 0, kinds: { tool: 48, guide: 32, talk: 10, page: 10, video: 9, template: 1 } },
    calculator: { searches: 11, tools3: 9, templates3: 0, kinds: { tool: 82, page: 7, talk: 7, video: 7, shop: 2, guide: 2, list: 1, app: 1, home: 1 } },
    converter: { searches: 11, tools3: 8, templates3: 0, kinds: { tool: 64, shop: 15, talk: 11, video: 7, page: 6, home: 3, app: 2, list: 1, guide: 1 } },
    checker: { searches: 11, tools3: 5, templates3: 0, kinds: { tool: 41, page: 39, guide: 9, home: 7, video: 6, talk: 3, shop: 3, list: 2 } },
    generator: { searches: 11, tools3: 9, templates3: 0, kinds: { tool: 64, talk: 12, page: 8, guide: 8, home: 5, list: 4, video: 3, shop: 3, app: 2, compare: 1 } },
    planner: { searches: 11, tools3: 1, templates3: 4, kinds: { page: 31, template: 28, talk: 13, app: 7, tool: 6, home: 6, list: 6, video: 5, compare: 4, shop: 2, guide: 2 } },
    template: { searches: 11, tools3: 0, templates3: 9, kinds: { template: 49, guide: 15, talk: 14, video: 11, shop: 7, page: 4, list: 3, fact: 3, home: 2, tool: 2 } },
    versus: { searches: 11, tools3: 0, templates3: 0, kinds: { compare: 26, guide: 26, page: 19, video: 14, talk: 14, tool: 6, fact: 4, home: 1 } },
    number: { searches: 11, tools3: 1, templates3: 0, kinds: { guide: 54, talk: 19, page: 15, tool: 7, fact: 6, video: 5, list: 3, compare: 1 } },
    cost: { searches: 11, tools3: 2, templates3: 0, kinds: { page: 38, guide: 32, talk: 16, video: 9, tool: 9, shop: 4, compare: 2 } },
    best: { searches: 11, tools3: 0, templates3: 0, kinds: { list: 29, guide: 19, page: 19, video: 16, talk: 15, shop: 5, compare: 2, tool: 2, app: 2, home: 1 } },
    examples: { searches: 11, tools3: 0, templates3: 2, kinds: { list: 30, page: 29, guide: 17, template: 12, talk: 10, video: 9, shop: 2, home: 1 } },
    ideas: { searches: 11, tools3: 0, templates3: 1, kinds: { list: 52, talk: 17, video: 13, guide: 12, page: 8, shop: 3, template: 3, home: 1, fact: 1 } },
    app: { searches: 11, tools3: 2, templates3: 0, kinds: { app: 19, video: 18, page: 17, guide: 17, talk: 13, tool: 9, list: 8, home: 3, shop: 2, template: 2, fact: 1, compare: 1 } },
    free: { searches: 11, tools3: 2, templates3: 0, kinds: { home: 31, page: 27, tool: 20, talk: 8, shop: 6, guide: 6, video: 5, app: 3, list: 3, fact: 1 } },
    how: { searches: 11, tools3: 1, templates3: 0, kinds: { guide: 51, video: 27, talk: 12, page: 11, tool: 4, list: 2, fact: 2, template: 1 } },
    which: { searches: 11, tools3: 1, templates3: 0, kinds: { guide: 25, page: 20, talk: 17, video: 16, list: 11, shop: 8, tool: 7, fact: 4, compare: 2 } },
    what: { searches: 11, tools3: 0, templates3: 0, kinds: { guide: 23, page: 21, list: 17, video: 15, fact: 14, talk: 10, compare: 5, tool: 2, template: 2, home: 1 } },
    why: { searches: 11, tools3: 1, templates3: 0, kinds: { guide: 36, video: 29, talk: 25, page: 10, list: 4, tool: 3, fact: 2, home: 1 } },
    plain: { searches: 11, tools3: 0, templates3: 0, kinds: { page: 42, shop: 30, home: 12, guide: 10, fact: 5, talk: 5, video: 4, list: 2 } },
  },
};

/**
 * What the tools among them have in common, read from the HTML of each page as it arrives and tested by toolpage.ts.
 * `before`: words in front of the tool on half of them, and on three in four.
 */
export const TOOL_PAGES = {
  read: 314,
  inHtml: 239,
  before: { half: 51, most: 101 },
  open: { pass: 237, of: 241 },
  named: { what: 237, both: 188, of: 254 },
  next: { pass: 217, of: 239 },
  labels: { pass: 109, of: 214 },
  filled: { pass: 76, of: 177 },
  example: { pass: 86, of: 239 },
  method: { pass: 111, of: 239 },
};
