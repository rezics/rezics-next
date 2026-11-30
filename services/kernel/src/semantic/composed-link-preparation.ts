import { AsyncLocalStorage } from 'node:async_hooks';
import { withPageSubjectPreparations } from '../access/global-read-preparation.ts';
import type { Pool } from 'pg';
import { requireAccessDeadline } from '../access/unavailable.ts';
import type { SessionComponent } from '../tokens/session.ts';
import type { effectiveRelease } from './definition-release-read.ts';
import { currentReadSnapshot } from './read.ts';

type Waiting<T> = { deadline: number; result: PromiseWithResolvers<T> };
type Groups<T> = WeakMap<Pool, Map<string, Waiting<T>>>;
const callers = new AsyncLocalStorage<{
  release: Groups<Awaited<ReturnType<typeof effectiveRelease>>>;
  checkpoint: Groups<boolean>;
}>();

/** Only sibling descriptors of this page may participate. Prepared permissions and leaf results remain independent. */
export function withComposedLinkPreparation<T>(read: () => T): T {
  return callers.run({ release: new WeakMap(), checkpoint: new WeakMap() }, () => withPageSubjectPreparations(read));
}

async function observe<T>(
  groups: Groups<T> | undefined,
  pool: Pool,
  key: string,
  deadline: number,
  read: (deadline: number) => Promise<T>,
): Promise<T> {
  if (!groups || currentReadSnapshot(pool)) return read(deadline);
  requireAccessDeadline(deadline);
  let pending = groups.get(pool);
  if (!pending) groups.set(pool, (pending = new Map()));
  let group = pending.get(key);
  if (group) {
    group.deadline = Math.min(group.deadline, deadline);
  } else {
    const entry = { deadline, result: Promise.withResolvers<T>() };
    group = entry;
    pending.set(key, entry);
    const batch = pending;
    setImmediate(async () => {
      // Close membership before issuing SQL. A later request must observe a fresh source.
      batch.delete(key);
      try {
        entry.result.resolve(await read(entry.deadline));
      } catch (error) {
        entry.result.reject(error);
      }
    });
  }
  try {
    const result = await group.result.promise;
    requireAccessDeadline(deadline);
    return result;
  } catch (error) {
    if (group.deadline < deadline && Date.now() >= group.deadline) {
      requireAccessDeadline(deadline);
      return read(deadline);
    }
    throw error;
  }
}

export function linkReadRelease(pool: Pool, context: string, deadline: number, read: typeof effectiveRelease) {
  return observe(callers.getStore()?.release, pool, context, deadline, (until) => read(pool, context, false, until));
}

export function observePageLinkCheckpoint(
  pool: Pool,
  subject: string,
  seen: readonly SessionComponent[],
  deadline: number,
  read: (deadline: number) => Promise<boolean>,
) {
  const groups = callers.getStore()?.checkpoint;
  if (!groups) return read(deadline);
  const key = JSON.stringify([subject, ...seen.map((c) => [c.partition, c.epoch, String(c.position)])]);
  return observe(groups, pool, key, deadline, read);
}
