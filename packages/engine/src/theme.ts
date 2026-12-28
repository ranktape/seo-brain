/**
 * Reads the design your site already has, so an AI agent building a new page can match it exactly.
 * This is a list of what is there, not advice about what should be there.
 */
export interface Theme {
  source: string;
  colors: Array<{ value: string; count: number }>;
  variables: Record<string, string>;
  fonts: string[];
  fontSizes: string[];
  radii: string[];
  shadows: string[];
  /** class names used on the site's existing buttons, for example */
  buttonClasses: string[];
  /** Tailwind or similar */
  utilityCss: boolean;
  dark: boolean;
}

const COLOR = /#(?:[0-9a-f]{3,4}|[0-9a-f]{6}|[0-9a-f]{8})\b|(?:rgba?|hsla?|oklch|oklab|lab|lch)\([^)]{3,60}\)/gi;

export function normalizeColor(raw: string): string {
  const v = raw.trim().toLowerCase().replace(/\s+/g, ' ');
  const short = /^#([0-9a-f])([0-9a-f])([0-9a-f])$/.exec(v);
  if (short) return `#${short[1]}${short[1]}${short[2]}${short[2]}${short[3]}${short[3]}`;
  return v;
}

function top(m: Map<string, number>, n: number): string[] {
  return [...m.entries()].sort((a, b) => b[1] - a[1]).slice(0, n).map(([k]) => k);
}

function countValues(css: string, re: RegExp): Map<string, number> {
  const out = new Map<string, number>();
  for (const m of css.matchAll(re)) {
    const v = m[1]!.trim().replace(/\s+/g, ' ');
    if (v && !v.startsWith('var(') && !v.startsWith('inherit') && !v.startsWith('initial')) out.set(v, (out.get(v) ?? 0) + 1);
  }
  return out;
}

export function extractTheme(sources: { css: string[]; html: string; source: string }): Theme {
  const css = sources.css.join('\n');
  const inline = [...sources.html.matchAll(/<style[^>]*>([\s\S]*?)<\/style>/gi)].map((m) => m[1]).join('\n');
  const all = `${css}\n${inline}`;

  const colors = new Map<string, number>();
  for (const m of all.match(COLOR) ?? []) {
    const c = normalizeColor(m);
    colors.set(c, (colors.get(c) ?? 0) + 1);
  }
  const variables: Record<string, string> = {};
  for (const m of all.matchAll(/(--[\w-]{2,40})\s*:\s*([^;{}]{1,120})/g)) {
    if (Object.keys(variables).length >= 120) break;
    if (!(m[1]! in variables)) variables[m[1]!] = m[2]!.trim();
  }
  const fontSet = new Map<string, number>();
  for (const m of all.matchAll(/font-family\s*:\s*([^;{}]{1,200})/gi)) {
    const first = m[1]!.split(',')[0]!.trim().replace(/^['"]|['"]$/g, '');
    if (first && !first.startsWith('var(') && !/^(inherit|initial|unset)$/i.test(first)) fontSet.set(first, (fontSet.get(first) ?? 0) + 1);
  }
  for (const m of all.matchAll(/@font-face\s*{[^}]*font-family\s*:\s*['"]?([^;'"}]+)/gi)) fontSet.set(m[1]!.trim(), (fontSet.get(m[1]!.trim()) ?? 0) + 5);
  for (const m of sources.html.matchAll(/fonts\.googleapis\.com\/css2?\?family=([^"'&:]+)/gi)) fontSet.set(decodeURIComponent(m[1]!).replace(/\+/g, ' '), 5);

  const sizes = countValues(all, /font-size\s*:\s*([\d.]+(?:px|rem|em))/gi);
  const radii = countValues(all, /border-radius\s*:\s*([^;{}]{1,40})/gi);
  const shadows = countValues(all, /box-shadow\s*:\s*([^;{}]{1,120})/gi);

  const classes = new Map<string, number>();
  for (const m of sources.html.matchAll(/<(?:a|button)\b[^>]*class=["']([^"']{1,300})["'][^>]*>/gi)) {
    const v = m[1]!.trim();
    if (/\b(btn|button|cta|bg-|rounded|px-)/i.test(v)) classes.set(v, (classes.get(v) ?? 0) + 1);
  }
  return {
    source: sources.source,
    colors: [...colors.entries()].sort((a, b) => b[1] - a[1]).slice(0, 40).map(([value, count]) => ({ value, count })),
    variables,
    fonts: top(fontSet, 8),
    fontSizes: top(sizes, 12),
    radii: top(radii, 8),
    shadows: top(shadows, 6),
    buttonClasses: top(classes, 6),
    utilityCss: /\b(?:px-\d|py-\d|text-(?:sm|lg|xl)|bg-[a-z]+-\d{2,3})\b/.test(sources.html),
    dark: /prefers-color-scheme:\s*dark|\.dark\b|data-theme=/i.test(all + sources.html),
  };
}
