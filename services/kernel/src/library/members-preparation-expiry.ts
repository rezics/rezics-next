import type { PreparationLocator } from './contract/preparation-work.ts';

type OrderedDue = PreparationLocator & Readonly<{ epoch: number }>;

// Reverse the schedule bits so each aligned run of 2^n ticks visits every
// n-bit interval once. No owner, episode, result or private cursor survives a tick.
function rotationStart(cutoff: string): string {
  const tick = Math.floor(Date.parse(cutoff) / 600_000);
  if (!Number.isSafeInteger(tick) || tick < 0) throw new Error('Invalid maintenance cutoff');
  const bits = tick.toString(2).padStart(32, '0').split('').reverse().join('');
  return Number.parseInt(bits, 2).toString(16).padStart(8, '0');
}

/** Only the common schedule cutoff crosses the SDK boundary. A failed owner
 * cannot prevent the rest of the page from reaching its own native fence.
 */
export async function expireOrderedPreparations(
  cutoff: string,
  deadline: number,
  read: (input: { cutoff: string; start: string }) => Promise<readonly OrderedDue[]>,
  drain: (row: OrderedDue, deadline: number) => Promise<void>,
): Promise<void> {
  try {
    const rows = await read({ cutoff, start: rotationStart(cutoff) });
    if (rows.length > 8) throw new Error('Invalid maintenance page');
    let failed = false;
    for (const [i, row] of rows.entries()) {
      const now = Date.now();
      if (now >= deadline) throw new Error('Maintenance deadline');
      const until = now + Math.floor((deadline - now) / (rows.length - i));
      try {
        await drain(row, until);
      } catch {
        failed = true;
      }
    }
    if (!failed) return;
  } catch {
    // SQL and driver errors can contain private bind values. Never persist the cause.
  }
  throw new Error('Ordered preparation cleanup unavailable');
}
