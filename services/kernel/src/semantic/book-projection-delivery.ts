import type { Pool } from 'pg';
import { runBookProjectionRepair, type BookProjectionRepair } from './book-projection-repair.ts';
import type { PublicFilterConsumer } from './public-filter-source-contract.ts';

/** Search observes only the outcome of its own delivery. Finish in the repair
 * callback's finally so inherited work cannot reuse an ended delivery. */
export function withBookProjectionDelivery<T>(
  pool: Pool,
  consumer: PublicFilterConsumer,
  bootstrap: string,
  deliver: (outcome: Readonly<{ displaced: boolean; superseded: boolean; finish(): void }>) => Promise<T>,
): Promise<T> {
  const repair: BookProjectionRepair = { original: { pool, consumer, bootstrap } };
  return runBookProjectionRepair(repair, deliver, {
    get displaced() {
      return !repair.closed && !!repair.displaced;
    },
    get superseded() {
      return !repair.closed && !!repair.superseded;
    },
    finish() {
      repair.closed = true;
    },
  });
}
