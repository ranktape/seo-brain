import { expect, test } from 'bun:test';
import { asMeant } from './headline';
import { parsePage } from './html';

const AT = 'https://a.example/';
const heads = (html: string) => parsePage(`<html><body>${html}</body></html>`, AT, { status: 200, ms: 1, xRobots: '', contentType: 'text/html', finalUrl: AT, depth: 0 }).headings.map((h) => h.text);

test('a headline is read as the page means it, not as it is drawn', () => {
  // cal.com and render.com, 25 December 2026.
  expect(heads('<h1 aria-label="Where people find the time to meet"><span aria-hidden="true">Where people</span><div aria-hidden="true"><p>Intro call</p>30m</div> find the time to meet</h1>')).toEqual(['Where people find the time to meet']);
  expect(heads('<h2><span>Click, click, done.</span><span aria-hidden="true">Click, click, done.</span></h2>')).toEqual(['Click, click, done.']);
  expect(heads('<h1>Watch it <video>Your browser can not play this</video></h1>')).toEqual(['Watch it']);
  // A question that opens when pressed: its words are inside a button, and they are the heading.
  expect(heads('<h3><button>Is it free?</button><span aria-hidden="true">+</span></h3>')).toEqual(['Is it free?']);
  // Everything marked as only for show: then that is all there is to read.
  expect(heads('<h2><span aria-hidden="true">Only drawn</span></h2>')).toEqual(['Only drawn']);
});

test('a label is believed when the page shows some of it', () => {
  expect(asMeant('Get paid faster', 'Get', 'Get p a i d')).toBe('Get paid faster');
  expect(asMeant('Main heading', 'Get paid faster', 'Get paid faster')).toBe('Get paid faster');
  expect(asMeant('Main heading', '', '')).toBe('');
});
