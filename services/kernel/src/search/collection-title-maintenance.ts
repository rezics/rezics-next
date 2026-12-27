import type { Pool } from 'pg';
import { maintainCollectionTitles } from '../library/collection-title-index.ts';
import { withRequestDeadline } from '../request/deadline.ts';
import { openTitleProjector } from './collection-title-projector.ts';
import type { OpenSearch } from './opensearch.ts';

/** Library owns the durable due order. This worker supplies one bounded turn at
 * a time, including cleanup when the physical title index is unavailable. */
export function startCollectionTitleMaintenance(pool: Pool, search: OpenSearch, prefix: string) {
  let stopped = false;
  let running: Promise<void> | undefined;
  let timer: ReturnType<typeof setTimeout>;
  let backoff = 250;

  async function turn() {
    const deadline = Date.now() + 3_000;
    let projector: ReturnType<typeof openTitleProjector> | undefined;
    try {
      const more = await withRequestDeadline(deadline, () =>
        maintainCollectionTitles({
          pool,
          deadline,
          projector: () => (projector ??= openTitleProjector({ pool, search, prefix, deadline })),
        }),
      );
      backoff = 250;
      // Slow further claims behind demand, without waiting for an empty queue
      // before making progress on a withdrawal.
      schedule(more ? (pool.waitingCount > 0 ? 250 : 25) : 1_000);
    } catch {
      // A native error can contain a private title or source identifier.
      console.warn(JSON.stringify({ event: 'search.collection_title.failed', delayMs: backoff }));
      schedule(backoff);
      backoff = Math.min(10_000, backoff * 2);
    }
  }

  function schedule(delay: number) {
    if (stopped) return;
    timer = setTimeout(() => {
      running = turn();
    }, delay);
  }

  schedule(1_000);
  return {
    async stop() {
      stopped = true;
      clearTimeout(timer);
      await running;
    },
  };
}
