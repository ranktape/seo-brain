import { describe, expect, test } from 'bun:test';
import { openForms } from './forms';
import type { Fetcher } from './http';
import { runTest } from './index';

const login = (form: string, email = '', button = '<button>Sign in</button>') =>
  `<!doctype html><html><body><form ${form}><input type="email" name="email" ${email}><input type="password" name="password">${button}</form></body></html>`;

describe('a form that puts what people type in the address', () => {
  test('a sign-in form with no method: the password, then the email', () => {
    expect(openForms(login('class="space-y-4"'))).toEqual([{ what: 'password', fields: ['password', 'email'] }]);
    expect(openForms(login('method="get"'))).toHaveLength(1);
    // A word the browser doesn't know is the old way too.
    expect(openForms(login('method="put"'))).toHaveLength(1);
    expect(openForms(login('action="/login"'))).toHaveLength(1);
  });

  test('code that has to be fetched first comes too late', () => {
    expect(openForms(`${login('')}<script src="/app.js"></script><script>self.__next_f=[]</script>`)).toHaveLength(1);
  });

  test('a waitlist with one field and no button: Enter sends it', () => {
    expect(openForms('<form><input type="email" name="email"></form>')).toEqual([{ what: 'email', fields: ['email'] }]);
    // Two fields and no button: the browser does nothing on Enter.
    expect(openForms('<form><input name="who"><input type="email" name="email"></form>')).toEqual([]);
  });

  test('a plain text field that says what it is for', () => {
    expect(openForms('<form><input type="text" name="Email"><button>Go</button></form>')).toEqual([{ what: 'email', fields: ['Email'] }]);
    expect(openForms('<form><input name="user" autocomplete="username email"><button>Go</button></form>')).toEqual([{ what: 'email', fields: ['user'] }]);
    expect(openForms('<form><input type="tel" name="phone"><button>Call me</button></form>')).toEqual([{ what: 'phone', fields: ['phone'] }]);
  });

  test('a button outside the form, tied to it by name', () => {
    expect(openForms('<form id="in"><input type="password" name="p"></form><button form="in">Go</button>')).toHaveLength(1);
    expect(openForms('<form id="in"></form><input type="password" name="p" form="in"><button form="in">Go</button>')).toHaveLength(1);
  });

  // Each of these can't leak, by the HTML standard. Saying it could would be a false alarm.
  const safe: Array<[string, string]> = [
    ['sent by post', login('method="POST"')],
    ['the button sends by post', login('', '', '<button formmethod="post">Sign in</button>')],
    ['a dialog', login('method="dialog"')],
    ['React takes it over', login(`action="javascript:throw new Error('React form unexpectedly submitted.')"`)],
    ['its own code is in the tag', login('onsubmit="return go(event)"')],
    ['its own code is in the page', `${login('id="in"')}<script>document.getElementById('in').addEventListener('submit', (e) => e.preventDefault())</script>`],
    ['the button waits for the script', login('', '', '<button type="submit" disabled>Sign in</button>')],
    ['the whole group waits', `<form><fieldset disabled><input type="password" name="p"><button>Go</button></fieldset></form>`],
    ['the fields have no name', '<form><input type="email" id="email"><input type="password" id="password"><button>Go</button></form>'],
    ['the only button sends nothing, two fields', login('', '', '<button type="button">Sign in</button>')],
    ['a search box', '<form action="/search"><input type="search" name="q"><button>Search</button></form>'],
    ['drawn by a script later', '<template><form><input type="password" name="p"><button>Go</button></form></template>'],
    ['only for people without scripts', '<noscript><form><input type="password" name="p"><button>Go</button></form></noscript>'],
    ['no form around it', '<input type="password" name="p"><button>Go</button>'],
    ['written about, not there', '<pre>&lt;form&gt;&lt;input type="password" name="p"&gt;&lt;/form&gt;</pre>'],
  ];
  for (const [why, html] of safe) test(`left alone: ${why}`, () => expect(openForms(html)).toEqual([]));

  test('the worst comes first, and each form is said once', () => {
    const page = `<form><input type="email" name="news"><button>Join</button></form>${login('')}`;
    expect(openForms(page).map((f) => f.what)).toEqual(['password', 'email']);
  });

  test('a page of a hundred thousand fields is read in one walk', () => {
    const page = `<body>${'<form><input name="a"><input type="email" name="email"><button>x</button></form>'.repeat(33_000)}</body>`;
    const t = performance.now();
    expect(openForms(page)).toHaveLength(33_000);
    expect(performance.now() - t).toBeLessThan(6000);
  });
});

describe('in a whole test of a site', () => {
  const site = (form: string): Fetcher => async (url) => {
    const give = (status: number, text: string) => ({ status, url, headers: new Headers({ 'content-type': 'text/html' }), text, ms: 5, redirected: false });
    const path = new URL(url).pathname;
    const wrap = (body: string) => `<html lang="en"><head><title>Vanbill</title></head><body>${body}</body></html>`;
    if (path === '/') return give(200, wrap('<h1>Invoices for plumbers</h1><p>Send an invoice from the van, and get paid the same day.</p><a href="/login">Log in</a>'));
    if (path === '/login') return give(200, wrap(`<h1>Log in</h1>${form}`));
    return give(404, '<html><body>Not here</body></html>');
  };
  const checkOf = async (form: string) => (await runTest({ url: 'https://vanbill.example', fetcher: site(form), noSearch: true, maxPages: 4 })).checks.find((c) => c.id === 'open-form');

  test('the sign-in page is named, with what would show and the one word that stops it', async () => {
    const c = (await checkOf(login('class="card"')))!;
    expect([c.status, c.title]).toEqual(['fail', 'A quick press shows the password in the address']);
    expect(c.evidence).toEqual([{ url: 'https://vanbill.example/login', saw: '?password=…&email=…' }]);
    expect(c.fix!.code!.text).toBe('<form method="post">');
  });

  test('a form sent by post, and a site with no form, hear nothing about it', async () => {
    expect(await checkOf(login('method="post"'))).toBeUndefined();
    expect(await checkOf('<p>Soon.</p>')).toBeUndefined();
  });
});
