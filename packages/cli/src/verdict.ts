/**
 * The one sentence that says where a site stands, the same for a person and for their AI. Everything the CLI prints
 * after setup or status starts from here, so it can't say "connected" in one place and "add the tag" in another.
 */

export type SiteState = 'working' | 'deploy_failed' | 'blocked' | 'first_visit' | 'deploy' | 'add_tag';

export interface Verdict {
  state: SiteState;
  say: string;
}

export interface SiteFacts {
  domain: string;
  /** visits in the last day */
  receiving: boolean;
  /** visits at any time */
  ever: boolean;
  /** is the tag on the live home page? null when we couldn't look */
  tagLive: boolean | null;
  /** is the tag in the code in this folder? */
  inCode: boolean;
  /** the live site's security header shuts the tag out */
  blocked: boolean;
  /** why the deploy we just ran failed */
  deployFailed?: string | null;
}

export function verdictOf(f: SiteFacts): Verdict {
  const site = `https://${f.domain}`;
  if (f.receiving) return { state: 'working', say: `Visits are arriving on ${f.domain}.` };
  if (f.deployFailed !== undefined && f.deployFailed !== null) return { state: 'deploy_failed', say: `The tag is ready in your code, but the deploy failed${f.deployFailed ? `: ${f.deployFailed}` : ''}. Deploy again.` };
  if (f.blocked) return { state: 'blocked', say: `The security header on ${f.domain} blocks the tag. Allow RankTape in it, then deploy.` };
  if (f.tagLive) {
    if (f.ever) return { state: 'working', say: `The tag is live on ${f.domain}. No visits in the last day.` };
    return { state: 'first_visit', say: `The tag is live on ${f.domain}. Open ${site} in a normal browser and the first visit shows. Automated browsers and AIs don't count.` };
  }
  if (f.inCode) {
    if (f.tagLive === null) return { state: 'deploy', say: `The tag is in your code. We couldn't open ${site} from here, so deploy if you haven't, then open it in a normal browser.` };
    return { state: 'deploy', say: `The tag is in your code but not on ${site} yet. Deploy, then open it in a normal browser.` };
  }
  return { state: 'add_tag', say: `The tag isn't on ${site}. Run setup in your website's folder to add it.` };
}

/** A deploy that died on the connection, not on the project: running it again usually just works. */
export const NETWORK_BLIP = /fetch failed|ECONNRESET|ETIMEDOUT|EAI_AGAIN|ENOTFOUND|socket hang up|network (error|timeout)|AbortError|TLS connection|ECONNREFUSED|502 Bad Gateway|503 Service/i;

/** The line of a deploy's output that says what went wrong. */
export function reasonOf(tail: string[]): string {
  const line = tail.find((l) => /error|failed|fatal|denied|not found|unauthori[sz]ed|forbidden|timed? ?out|abort/i.test(l)) ?? tail.at(-1) ?? '';
  return line.replace(/^[\s│|>!✗×-]+/, '').slice(0, 200);
}
