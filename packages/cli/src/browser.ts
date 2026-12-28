import { spawn, spawnSync } from 'node:child_process';
import { existsSync, mkdtempSync, rmSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { tell } from '@ranktape/engine';

/**
 * A real browser, when you have one. It makes the test sharper, and nothing depends on it.
 * We don't download one: that would turn a small test into a 300 MB install.
 */
export function findBrowser(): string | null {
  if (process.env.CHROME_PATH && existsSync(process.env.CHROME_PATH)) return process.env.CHROME_PATH;
  const paths: Record<string, string[]> = {
    darwin: ['/Applications/Google Chrome.app/Contents/MacOS/Google Chrome', '/Applications/Chromium.app/Contents/MacOS/Chromium', '/Applications/Microsoft Edge.app/Contents/MacOS/Microsoft Edge', '/Applications/Brave Browser.app/Contents/MacOS/Brave Browser'],
    win32: ['C:\\Program Files\\Google\\Chrome\\Application\\chrome.exe', 'C:\\Program Files (x86)\\Google\\Chrome\\Application\\chrome.exe', 'C:\\Program Files (x86)\\Microsoft\\Edge\\Application\\msedge.exe'],
    linux: [],
  };
  for (const p of paths[process.platform] ?? []) if (existsSync(p)) return p;
  if (process.platform === 'linux' || process.platform === 'darwin') {
    for (const name of ['google-chrome', 'google-chrome-stable', 'chromium', 'chromium-browser', 'microsoft-edge']) {
      const found = spawnSync('which', [name], { encoding: 'utf8' });
      if (found.status === 0 && found.stdout.trim()) return found.stdout.trim();
    }
  }
  return null;
}

function run(browser: string, args: string[], timeoutMs: number): Promise<{ ok: boolean; out: string }> {
  return new Promise((resolve) => {
    const profile = mkdtempSync(join(tmpdir(), 'ranktape-'));
    const child = spawn(browser, ['--headless=new', '--disable-gpu', '--no-first-run', '--no-default-browser-check', '--disable-extensions', '--hide-scrollbars', '--mute-audio', `--user-data-dir=${profile}`, ...args], { stdio: ['ignore', 'pipe', 'ignore'] });
    let out = '';
    child.stdout.on('data', (d) => {
      if (out.length < 8_000_000) out += String(d);
    });
    const finish = (ok: boolean) => {
      clearTimeout(timer);
      try {
        rmSync(profile, { recursive: true, force: true });
      } catch (e) {
        // The computer clears temporary files in the end.
        tell('[browser] removing the temporary browser profile', profile, e);
      }
      resolve({ ok, out });
    };
    const timer = setTimeout(() => {
      child.kill('SIGKILL');
      finish(false);
    }, timeoutMs);
    child.on('error', () => finish(false));
    child.on('close', (code) => finish(code === 0));
  });
}

export async function renderPage(browser: string, url: string): Promise<string | null> {
  const r = await run(browser, ['--virtual-time-budget=8000', '--timeout=25000', '--dump-dom', url], 40_000);
  return r.ok && r.out.length > 50 ? r.out : null;
}

export async function screenshotPage(browser: string, url: string, path: string): Promise<boolean> {
  const r = await run(browser, ['--window-size=1280,800', '--force-device-scale-factor=1.5', '--virtual-time-budget=6000', '--timeout=25000', `--screenshot=${path}`, url], 40_000);
  return r.ok && existsSync(path);
}
