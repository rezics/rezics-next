import type { Pool } from 'pg';
import { maintainCollectionTitles, publishCollectionTitleChanges } from '../library/collection-title-index.ts';
import { withRequestDeadline } from '../request/deadline.ts';
import { openTitleProjector } from './collection-title-projector.ts';
import type { OpenSearch } from './opensearch.ts';

/** Change publication must keep moving through the shared stream while one
 * title order builds or its external analyzer is unavailable. */
export function startCollectionTitleMaintenance(pool: Pool, search: OpenSearch, prefix: string) {
  const changes = scheduleTurns(pool, 'changes', 250, (deadline) => publishCollectionTitleChanges({ pool, deadline }));
  const titles = scheduleTurns(pool, 'titles', 1_000, (deadline) => {
    let projector: ReturnType<typeof openTitleProjector> | undefined;
    return maintainCollectionTitles({
      pool,
      deadline,
      projector: () => (projector ??= openTitleProjector({ pool, search, prefix, deadline })),
    });
  });
  return {
    async stop() {
      await Promise.all([changes.stop(), titles.stop()]);
    },
  };
}

function scheduleTurns(
  pool: Pool,
  task: 'changes' | 'titles',
  idleMs: number,
  run: (deadline: number) => Promise<boolean>,
) {
  let stopped = false;
  let running: Promise<void> | undefined;
  let timer: ReturnType<typeof setTimeout>;
  let backoff = 250;

  async function turn() {
    const deadline = Date.now() + 3_000;
    try {
      const more = await withRequestDeadline(deadline, () => run(deadline));
      backoff = 250;
      // Slow further claims behind demand, without waiting for an empty queue
      // before making progress on a withdrawal.
      schedule(more ? (pool.waitingCount > 0 ? 250 : 25) : idleMs);
    } catch {
      // A native error can contain a private title or source identifier.
      console.warn(JSON.stringify({ event: 'search.collection_title.failed', task, delayMs: backoff }));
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

  schedule(idleMs);
  return {
    async stop() {
      stopped = true;
      clearTimeout(timer);
      await running;
    },
  };
}
