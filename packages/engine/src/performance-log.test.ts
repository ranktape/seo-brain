import { describe, expect, test } from 'bun:test';
import { LogCount, readLine, wayOf } from './performance-log';

const DAY = 86_400_000;
const END = Date.UTC(2026, 11, 27, 12);
const CHROME = 'Mozilla/5.0 (Macintosh; Intel Mac OS X 10_15_7) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/143.0.0.0 Safari/537.36';
const MONTHS = ['Jan', 'Feb', 'Mar', 'Apr', 'May', 'Jun', 'Jul', 'Aug', 'Sep', 'Oct', 'Nov', 'Dec'];
const two = (x: number) => String(x).padStart(2, '0');
const nginx = (ip: string, daysAgo: number, path = '/', o: { from?: string; ua?: string; status?: number; method?: string } = {}) => {
  const d = new Date(END - daysAgo * DAY);
  return `${ip} - - [${two(d.getUTCDate())}/${MONTHS[d.getUTCMonth()]}/${d.getUTCFullYear()}:${two(d.getUTCHours())}:${two(d.getUTCMinutes())}:${two(d.getUTCSeconds())} +0000] "${o.method ?? 'GET'} ${path} HTTP/2.0" ${o.status ?? 200} 512 "${o.from ?? '-'}" "${o.ua ?? CHROME}"`;
};
/** A page, and the style a browser loads with it. */
const visit = (ip: string, daysAgo: number, o: { from?: string; path?: string; ua?: string } = {}) => [nginx(ip, daysAgo, o.path ?? '/', o), nginx(ip, daysAgo, '/app.css', { ua: o.ua })];
const count = (lines: string[], own = 'mine.example') => {
  const c = new LogCount(own);
  for (const l of lines) c.add(l);
  return c.result();
};

describe('one line', () => {
  test('of nginx and Apache, in their own time zone', () => {
    expect(readLine('203.0.113.9 - - [27/Dec/2026:10:00:00 +0530] "GET /a?b=1 HTTP/1.1" 200 12 "https://www.google.com/" "Mozilla/5.0"')).toEqual({ ip: '203.0.113.9', at: Date.UTC(2026, 11, 27, 4, 30), method: 'GET', path: '/a?b=1', status: 200, from: 'https://www.google.com/', ua: 'Mozilla/5.0' });
  });
  test('of Caddy', () => {
    const l = readLine(JSON.stringify({ level: 'info', ts: 1798360000.25, request: { client_ip: '203.0.113.9', method: 'GET', host: 'mine.example', uri: '/x', headers: { 'User-Agent': ['Mozilla/5.0'], Referer: ['https://chatgpt.com/'] } }, status: 200 }));
    expect(l).toEqual({ ip: '203.0.113.9', at: 1798360000250, method: 'GET', path: '/x', status: 200, from: 'https://chatgpt.com/', ua: 'Mozilla/5.0' });
  });
  test('of a host that lays everything flat', () => {
    expect(readLine(JSON.stringify({ ClientIP: '1.2.3.4', ClientRequestURI: '/y', ClientRequestMethod: 'GET', ClientRequestUserAgent: 'Mozilla/5.0', EdgeResponseStatus: 200, EdgeStartTimestamp: 1798360000000000000 }))).toMatchObject({ ip: '1.2.3.4', path: '/y', at: 1798360000000 });
  });
  test('that is no request is nothing', () => {
    expect(readLine('Server started on port 3000')).toBeNull();
    expect(readLine('{"broken":')).toBeNull();
    expect(readLine('{"msg":"hello"}')).toBeNull();
  });
});

test('how somebody came', () => {
  const w = (from: string, path = '/') => wayOf(from, path, 'mine.example');
  expect(w('https://www.google.co.in/')).toBe('search');
  expect(w('https://chatgpt.com/')).toBe('ai');
  expect(w('https://gemini.google.com/app')).toBe('ai');
  expect(w('', '/?utm_source=chatgpt.com')).toBe('ai');
  expect(w('https://mail.google.com/')).toBe('links');
  expect(w('https://news.ycombinator.com/item?id=1')).toBe('links');
  expect(w('')).toBe('name');
  expect(w('https://www.google.com/', '/?gclid=abc')).toBe('paid');
  expect(w('https://facebook.com/', '/?utm_medium=cpc')).toBe('paid');
  expect(w('https://mine.example/pricing')).toBeNull();
  expect(w('https://blog.mine.example/')).toBeNull();
  // Not ours, however much it sounds like it.
  expect(w('https://notmine.example/')).toBe('links');
});

describe('a whole log', () => {
  const people = (many: number, daysAgo: number, net: string, o: { from?: string } = {}) => Array.from({ length: many }, (_, i) => visit(`${net}.${i}`, daysAgo, o)).flat();

  test('counts each person once, by the way they first came', () => {
    const p = count([
      ...visit('10.0.0.1', 20, { from: 'https://www.google.com/' }),
      ...visit('10.0.0.1', 3),
      nginx('10.0.0.1', 3, '/pricing', { from: 'https://mine.example/' }),
      ...visit('10.0.0.2', 2, { from: 'https://chatgpt.com/' }),
      ...visit('10.0.0.3', 1),
    ]);
    expect(p.ways).toEqual({ search: 1, ai: 1, links: 0, name: 1 });
    expect(p.people).toBe(3);
  });

  test('leaves out robots, what only looks like a browser, ads, errors, and files', () => {
    const p = count([
      ...visit('10.0.0.1', 5),
      ...visit('10.0.0.2', 5, { ua: 'Mozilla/5.0 (compatible; Googlebot/2.1; +http://www.google.com/bot.html)' }),
      nginx('10.0.0.3', 5),
      ...visit('10.0.0.4', 5, { path: '/?gclid=x' }),
      nginx('10.0.0.5', 5, '/nothing', { status: 404 }),
      nginx('10.0.0.5', 5, '/app.css'),
      nginx('10.0.0.6', 5, '/api/list'),
      nginx('10.0.0.6', 5, '/app.css'),
      nginx('10.0.0.7', 5, '/form', { method: 'POST' }),
      nginx('10.0.0.8', 5, '/feed.xml'),
      nginx('10.0.0.8', 5, '/app.css'),
    ]);
    expect(p.people).toBe(1);
  });

  test('a phone called Cubot is a phone', () => {
    expect(count(visit('10.0.0.1', 1, { ua: 'Mozilla/5.0 (Linux; Android 14; CUBOT KINGKONG) AppleWebKit/537.36 Chrome/143.0 Mobile Safari/537.36' })).people).toBe(1);
  });

  test('a log without a single style or picture (a CDN serves them) still counts', () => {
    expect(count([nginx('10.0.0.1', 1), nginx('10.0.0.2', 2)]).people).toBe(2);
  });

  test('against the 28 days before', () => {
    const p = count([...visit('9.9.9.9', 56), ...people(100, 40, '10.1.0'), ...people(200, 10, '10.2.0', { from: 'https://www.google.com/' }), ...visit('9.9.9.8', 0)]);
    expect([p.people, p.dp, p.days]).toEqual([201, 23, 28]);
    expect([p.grown!.before, p.grown!.points, p.grown!.days, p.grown!.sure]).toEqual([100, 3, 28, true]);
    expect(p.grown!.parts.reduce((s, x) => s + x.points, 0)).toBeCloseTo(3, 6);
  });

  test('a short log has nothing to compare with, and a nearly empty one doesn’t break', () => {
    expect(count([...visit('10.0.0.1', 6), ...visit('10.0.0.2', 0)]).grown).toBeNull();
    expect(count([])).toMatchObject({ dp: 0, people: 0, days: 0, grown: null });
    expect(count(['hello'])).toMatchObject({ dp: 0, days: 0 });
  });
});
