import { describe, expect, test } from 'bun:test';
import { mkdirSync, mkdtempSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { dirname, join } from 'node:path';
import { planInstall } from './install';
import { newerCopy } from './project';
import { NETWORK_BLIP, reasonOf, verdictOf, type SiteFacts } from './verdict';

const facts = (more: Partial<SiteFacts> = {}): SiteFacts => ({ domain: 'shop.example', receiving: false, ever: false, tagLive: false, inCode: false, blocked: false, ...more });
const TAG = { src: 'https://om.example/js/omh.js', site: 'shop.example' };
const PAGE = '<html><head><title>x</title></head><body></body></html>';
const TRACKED = '<html><head><script src="https://www.googletagmanager.com/gtag/js"></script></head><body></body></html>';

function project(files: Record<string, string>): string {
  const dir = mkdtempSync(join(tmpdir(), 'omh-smooth-'));
  for (const [name, text] of Object.entries(files)) {
    mkdirSync(dirname(join(dir, name)), { recursive: true });
    writeFileSync(join(dir, name), text);
  }
  return dir;
}

describe('where a site stands', () => {
  test('visits arriving beats everything', () => {
    expect(verdictOf(facts({ receiving: true, deployFailed: 'x', blocked: true })).state).toBe('working');
  });
  test('in the code but not live: deploy, never "add it"', () => {
    const v = verdictOf(facts({ inCode: true }));
    expect(v.state).toBe('deploy');
    expect(v.say).toContain('Deploy');
    expect(v.say).not.toContain('Run setup');
  });
  test('a failed deploy says why', () => {
    const v = verdictOf(facts({ inCode: true, deployFailed: 'fetch failed' }));
    expect(v.state).toBe('deploy_failed');
    expect(v.say).toContain('fetch failed');
  });
  test('live with no visit yet: a person has to open it, an AI can\'t', () => {
    const v = verdictOf(facts({ inCode: true, tagLive: true }));
    expect(v.state).toBe('first_visit');
    expect(v.say).toContain('normal browser');
    expect(v.say).toContain("don't count");
  });
  test('a security header comes before asking for a visit', () => {
    expect(verdictOf(facts({ tagLive: true, blocked: true })).state).toBe('blocked');
  });
  test('a site we could not open is not called missing', () => {
    expect(verdictOf(facts({ tagLive: null, inCode: true })).say).toContain("couldn't open");
  });
  test('nothing anywhere: add it', () => {
    expect(verdictOf(facts()).state).toBe('add_tag');
  });
});

describe('deploys', () => {
  test('a dropped connection is told apart from a broken project', () => {
    for (const line of ['Error: fetch failed', 'read ECONNRESET', 'AbortError: aborted', '502 Bad Gateway']) expect(NETWORK_BLIP.test(line)).toBe(true);
    for (const line of ['Build failed: missing module', 'Error: type mismatch']) expect(NETWORK_BLIP.test(line)).toBe(false);
  });
  test('the reason is the line that says what went wrong', () => {
    expect(reasonOf(['Uploading', '│ Error: fetch failed', 'Exiting'])).toBe('Error: fetch failed');
    expect(reasonOf(['one', 'two'])).toBe('two');
    expect(reasonOf([])).toBe('');
  });
});

describe('which pages get the tag', () => {
  test('a page the site keeps free of trackers stays free', () => {
    const dir = project({ 'index.html': TRACKED, 'about.html': TRACKED, 'pricing.html': TRACKED, 'qr.html': PAGE });
    const plan = planInstall(dir, TAG, { policies: false });
    expect(plan.kept_clean).toEqual(['qr.html']);
    expect(plan.changes.map((c) => c.file).sort()).toEqual(['about.html', 'index.html', 'pricing.html']);
  });
  test('--all-pages adds it too', () => {
    const dir = project({ 'index.html': TRACKED, 'about.html': TRACKED, 'pricing.html': TRACKED, 'qr.html': PAGE });
    expect(planInstall(dir, TAG, { policies: false, allPages: true }).changes.map((c) => c.file)).toContain('qr.html');
  });
  test('a site with no trackers yet gets the tag on every page', () => {
    const dir = project({ 'index.html': PAGE, 'about.html': PAGE, 'pricing.html': PAGE });
    const plan = planInstall(dir, TAG, { policies: false });
    expect(plan.kept_clean).toBeUndefined();
    expect(plan.changes.length).toBe(3);
  });
  test('the owner can list pages to skip', () => {
    const dir = project({ 'index.html': PAGE, 'admin/a.html': PAGE, 'about.html': PAGE });
    const plan = planInstall(dir, TAG, { policies: false, skip: ['admin/*'] });
    expect(plan.kept_clean).toEqual(['admin/a.html']);
    expect(plan.changes.map((c) => c.file)).not.toContain('admin/a.html');
  });
  test('says so when a build script writes the pages', () => {
    const script = "const fs = require('fs');\nconst page = `<head><title>x</title></head>`;\nfs.writeFileSync('site/index.html', page);\n";
    const plan = planInstall(project({ 'index.html': PAGE, 'scripts/build.js': script }), TAG, { policies: false });
    expect(plan.warnings.join(' ')).toContain('scripts/build.js');
    expect(plan.warnings.join(' ')).toContain('next build removes it');
  });
  test('quiet when the build script already has the tag', () => {
    const script = "const page = `<head><script src=\"/js/omh.js\"></script></head>`;\nfs.writeFileSync('index.html', page);\n";
    expect(planInstall(project({ 'index.html': PAGE, 'scripts/build.js': script }), TAG, { policies: false }).warnings).toEqual([]);
  });
});

describe('always the newest CLI', () => {
  const a = 'https://om.example/cli/ranktape-aaaaaaaaaa.tgz';
  const b = 'https://om.example/cli/ranktape-bbbbbbbbbb.tgz';
  test('an old copy moves to the newest', () => {
    expect(newerCopy(a, `npx --yes --prefer-offline ${b}`)).toBe(b);
  });
  test('the newest stays, and anything unclear carries on', () => {
    expect(newerCopy(a, `npx --yes ${a}`)).toBeNull();
    expect(newerCopy(a, null)).toBeNull();
    expect(newerCopy(a, 'something else')).toBeNull();
    expect(newerCopy('', `npx --yes ${b}`)).toBeNull();
  });
});
