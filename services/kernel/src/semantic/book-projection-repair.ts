import { AsyncLocalStorage } from 'node:async_hooks';
import type { Pool } from 'pg';
import type { PrivacyReductionHead, PublicFilterConsumer } from './public-filter-source-contract.ts';

type Displacement = PrivacyReductionHead & Readonly<{ observation: string; execution: string }>;

export type BookProjectionRepair = {
  readonly original: Readonly<{ pool: Pool; consumer: PublicFilterConsumer; bootstrap: string }>;
  displaced?: Displacement;
  superseded?: true;
  closed?: true;
};

const repairs = new AsyncLocalStorage<BookProjectionRepair>();
export const runBookProjectionRepair = repairs.run.bind(repairs);

/** Capture before checking the retained heads. A moved head can request fresh
 * enrollment of the same population. It cannot settle the old repair. */
export function captureBookProjectionRepair() {
  const repair = repairs.getStore();
  if (!repair || repair.closed) return;
  return {
    ...repair.original,
    displace(head: Displacement) {
      if (!repair.closed) repair.displaced = head;
    },
  };
}

/** Keep the original displacement and delivery through the locked renewal.
 * Source must reject a different binding before attempting enrollment. */
export function bookProjectionRenewal() {
  const repair = repairs.getStore();
  if (!repair || repair.closed || !repair.displaced) return;
  return {
    ...repair.displaced,
    ...repair.original,
    supersede() {
      if (!repair.closed) repair.superseded = true;
    },
  };
}
