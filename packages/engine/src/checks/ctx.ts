import type { AgedReport } from '../aged';
import type { OwnSite } from '../hosts';
import type { Crawl } from '../crawl';
import type { MadeReport } from '../made';
import type { Places } from '../places';
import type { BotProbe, PsiResult, RenderedCheck, TwinFacts } from '../probes';
import type { BrandReport, Check, Fix, HumanReview, KeywordReport, RivalsReport, SectionId, SiteContext, Stack, Status } from '../types';
import { sourcesOf } from '../rulebook';

/** Everything the checks may look at. They do no network work: all of it was gathered first. */
export interface Ctx {
  crawl: Crawl;
  context: SiteContext;
  stack: Stack;
  places: Places;
  brand: BrandReport;
  category: string;
  keywords: KeywordReport;
  rivals: RivalsReport;
  human: HumanReview;
  bots: BotProbe[] | null;
  browserStatus: number;
  twin: TwinFacts | null;
  rendered: RenderedCheck | null;
  psi: PsiResult | null;
  /** this is a host's free address: the domain it names as the real one, and whether that opens */
  own: OwnSite | null;
  /** pages that are one page with a word swapped */
  made: MadeReport;
  /** pages that still say an old year */
  aged: AgedReport;
  local: boolean;
  searched: boolean;
  suggestWorked: boolean;
  hasPsiKey: boolean;
}

export function make(section: SectionId, id: string, weight: number, status: Status, title: string, why: string, extra: { fix?: Fix; evidence?: Check['evidence'] } = {}): Check {
  const sources = sourcesOf(section, id);
  return { id, section, weight, status, title, why, ...extra, ...(sources.length ? { sources } : {}) };
}

export const pathOf = (u: string): string => {
  try {
    return new URL(u).pathname || '/';
  } catch {
    return u;
  }
};

export function some(items: string[], n = 5): string {
  const head = items.slice(0, n).join(', ');
  return items.length > n ? `${head} and ${items.length - n} more` : head;
}

export const plural = (n: number, one: string, many = /(s|sh|ch|x|z)$/.test(one) ? `${one}es` : `${one}s`): string => `${n} ${n === 1 ? one : many}`;
