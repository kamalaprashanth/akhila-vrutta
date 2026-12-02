/**
 * A time limit on something that might never answer (2 Dec 2026: on a freshly installed phone app the first
 * unlock waited forever for the cloud, with "Unlocking…" on the button and no message).
 */
export class TimedOut extends Error {
  code = "timeout";
  constructor(what: string, ms: number) { super(`${what} didn't answer in ${Math.round(ms / 1000)} seconds`); }
}
/** `p`, or a TimedOut error after `ms`. */
export function withTimeout<T>(p: Promise<T>, ms: number, what: string): Promise<T> {
  let t = 0;
  return Promise.race([p, new Promise<never>((_, rej) => { t = setTimeout(() => rej(new TimedOut(what, ms)), ms) as unknown as number; })])
    .finally(() => clearTimeout(t));
}
