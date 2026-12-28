import { asMarkdown } from '../../packages/engine/src/markdown';

export interface Question {
  q: string;
  model: string;
  /** the day it was asked */
  at: string;
  /** `place`: its place in the AI's own list. `quoted`: how many times the answer pointed at it. */
  pages: Array<{ url: string; place: number; quoted: number }>;
}

/** Websites that turn every reader away or need a sign-in. */
export const NO_ENTRY = /(?:^|\.)(?:youtube|youtu|reddit|twitter|x|facebook|instagram|tiktok|linkedin|pinterest|quora|threads|vk|scribd|researchgate|sciencedirect|jstor|ssrn)\.(?:com|be|net|org|ru)$/;
export const hostOf = (url: string): string => new URL(url).hostname.replace(/^www\./, '');
export const fileOf = (url: string): string => Bun.hash(url).toString(36);

export async function pageOf(folder: string, url: string): Promise<{ html: string; markdown: string } | null> {
  const f = Bun.file(`${folder}/pages/${fileOf(url)}.gz`);
  if (!(await f.exists())) return null;
  try {
    const html = new TextDecoder().decode(Bun.gunzipSync(new Uint8Array(await f.arrayBuffer())));
    return { html, markdown: asMarkdown(html, url) };
  } catch {
    return null;
  }
}

/** The middle and how far it may be off: 95 of 100 such studies would land inside. */
export function middle(v: number[]): { mean: number; off: number } {
  const mean = v.reduce((a, b) => a + b, 0) / v.length;
  const spread = Math.sqrt(v.reduce((a, b) => a + (b - mean) ** 2, 0) / Math.max(1, v.length - 1));
  return { mean, off: (1.96 * spread) / Math.sqrt(v.length) };
}

/**
 * Inside one question, each quoted page against each page left out: how often does the quoted one have more of it? One half
 * is a coin. Null when the question has only one kind.
 */
export function pairs(more: number[], quoted: boolean[], out: boolean[] = quoted.map((x) => !x)): number | null {
  let won = 0;
  let n = 0;
  quoted.forEach((yes, i) => {
    if (!yes) return;
    out.forEach((no, j) => {
      if (!no) return;
      won += more[i]! > more[j]! ? 1 : more[i] === more[j] ? 0.5 : 0;
      n++;
    });
  });
  return n ? won / n : null;
}

export const percent = (x: number): number => Math.round(x * 1000) / 10;
