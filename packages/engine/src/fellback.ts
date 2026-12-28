/**
 * Where the engine and the command line say what failed before a fallback stands in.
 *
 * The engine runs in two places. On a RankTape server the failures go to the server's log: it calls
 * `sayFailuresTo(...)` when it starts. In someone's terminal they stay out of the way (the screen already says what
 * couldn't be done), unless RANKTAPE_DEBUG is set.
 */
export type FailureSink = (what: string, who: string, e: unknown) => void;

const toTerminal: FailureSink = (what, who, e) => console.error(`${what} failed for ${who}: ${e instanceof Error ? e.message : String(e)}`);

let sink: FailureSink | null = typeof process !== 'undefined' && process.env?.RANKTAPE_DEBUG ? toTerminal : null;

/** Send every failure the engine falls back from to `to` (the server's log), or nowhere with null. */
export function sayFailuresTo(to: FailureSink | null): void {
  sink = to;
}

/** Says what failed: "[suggest] the search box failed for best crm: <the error>". */
export function tell(what: string, who: string, e: unknown): void {
  sink?.(what, who, e);
}

/** `.catch(orElse(null, '[suggest] the search box', query))`: says what failed, then answers the fallback. */
export function orElse<T>(value: T, what: string, who: string): (e: unknown) => T {
  return (e) => {
    tell(what, who, e);
    return value;
  };
}
