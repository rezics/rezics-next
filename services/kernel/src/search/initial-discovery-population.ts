/** Populating Account copies consumes foreign claims. Each delivery changes
 * the native Account revision, so an early mixed enrollment can be invalid
 * before population finishes. Allow one short drain, never a readiness gate. */
export function initialClaimDrain(now = () => performance.now()) {
  let stop: number | undefined;
  let next = 0;
  return async (pending: () => Promise<boolean>) => {
    const at = now();
    stop ??= at + 60_000;
    if (at >= stop) return false;
    if (at < next) return true;
    next = at + 1_000;
    if (await pending()) return true;
    // A new registration after this point follows ordinary reconciliation.
    stop = at;
    return false;
  };
}
