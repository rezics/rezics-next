import { randomUUID } from 'node:crypto';
import type { Pool } from 'pg';
import { nativeSourceQuery } from '../database/native-source-query.ts';
import { withBoundedCommandConnection } from '../database/pool.ts';
import { routeOf } from '../route/route.ts';
import { openCollectionBarrier, readCollectionChanges } from '../semantic/collection-changes.ts';
import { selectedCost } from '../work/selected-runtime-cost.ts';
import { CollectionSourceLedger } from './collection-native-work.ts';
import { withCollectionReadConnection } from './collection-read-connection.ts';
import type { WorkDimensions } from './contract/index.ts';
import { unavailable } from './direct-collection-proof.ts';
import empty from './collection-title-empty.sql';
import fanout from './collection-title-fanout.sql';
import read from './collection-title-publication.sql';
import publish from './collection-title-publish.sql';

type Change = Readonly<{ id: string; stamp: string }>;
type Pending = Readonly<{ subject: string; mark: string; through: string; resume: string }>;
type Position = Readonly<{ epoch: string; lineage: string; stamp: string }>;
const limit = 100;
const min = (a: string, b: string) => (BigInt(a) < BigInt(b) ? a : b);

// The first unexhausted Subject is the sole durable fan-out cursor. It is
// independent of the mutable Semantic marker, which can move to a later stamp.
export function titlePrefix(
  start: string,
  through: string,
  changes: readonly Change[],
  resume: string | null,
  rows: readonly { pos: number | null; build: string | null }[],
) {
  if (!changes.length || changes.length > limit || rows.length > limit || BigInt(through) < BigInt(start))
    unavailable();
  let pos = 0;
  let last = resume;
  const targets = rows.map((row) => {
    if (
      !row.pos ||
      !Number.isSafeInteger(row.pos) ||
      row.pos < pos ||
      row.pos > changes.length ||
      !row.build ||
      ((row.pos === pos || resume !== null) && last && row.build <= last)
    )
      unavailable();
    pos = row.pos;
    last = row.build;
    const change = changes[pos - 1]!;
    return { subject: change.id, build: row.build, mark: change.stamp };
  });
  if (rows.length < limit) return { targets, stamp: through, pending: null };
  const change = changes[pos - 1]!;
  const pending: Pending = {
    subject: change.id,
    mark: change.stamp,
    through: min(through, change.stamp),
    resume: last!,
  };
  return { targets, stamp: pos > 1 ? min(through, changes[pos - 2]!.stamp) : start, pending };
}

/** Only this publisher reads the global base suffix for maintained titles.
 * A reader still proves its own suffix and all predicates at open and close. */
export async function publishCollectionTitleChanges({
  pool,
  deadline,
}: {
  pool: Pool;
  deadline: number;
}): Promise<boolean> {
  if (!Number.isSafeInteger(deadline) || Date.now() >= deadline) unavailable();
  const reservationId = randomUUID();
  const ledger = new CollectionSourceLedger(
    {
      reservationId,
      remaining: {
        ...selectedCost(8192, 2048, 8, 262144),
        candidateKeys: 301,
        witnessKeys: 100,
      },
    },
    deadline,
  );
  const current = await ledger.bounded(selectedCost(8, 2, 1, 4096), () =>
    withCollectionReadConnection(pool, deadline, (client) => nativeSourceQuery(client, read, { singleton: true })),
  );
  if (!current) unavailable();
  const { epoch: prior, version, stamp, lineage } = current;
  if (!current.active) {
    if (prior && version)
      await ledger.bounded(selectedCost(12, 4, 1, 4096), () =>
        withBoundedCommandConnection(pool, deadline, (client) =>
          nativeSourceQuery(client, empty, { epoch: prior, version }),
        ),
      );
    return false;
  }

  async function commit(
    next: Position,
    pending: Pending | null = null,
    targets: readonly { subject: string; build: string; mark: string }[] = [],
  ) {
    const n = targets.length;
    const result = await ledger.bounded(
      { ...selectedCost(48 + 48 * n, 16 + 12 * n, 1, 8192 + n * 256), candidateKeys: n },
      () =>
        withBoundedCommandConnection(pool, deadline, (client) =>
          nativeSourceQuery(client, publish, {
            prior,
            version,
            ...next,
            subject: pending?.subject ?? null,
            mark: pending?.mark ?? null,
            through: pending?.through ?? null,
            resume: pending?.resume ?? null,
            subjects: targets.map((t) => t.subject),
            builds: targets.map((t) => t.build),
            marks: targets.map((t) => t.mark),
          }),
        ),
    );
    if (!result) unavailable();
    return result.moved === true;
  }

  const observe = { pool, deadline, charge: (used: WorkDimensions) => ledger.take({ reservationId, used }) };
  let changes: readonly Change[], through: string, more: boolean;
  if (current.subject) {
    // Finish an admitted prefix without re-reading a global suffix per fan-out
    // page. The stored ceiling never exceeds that prefix's original barrier.
    if (
      !prior ||
      !lineage ||
      !stamp ||
      !current.mark ||
      !current.through ||
      !current.resume ||
      routeOf(current.subject) === null ||
      BigInt(current.through) > BigInt(current.mark)
    )
      unavailable();
    changes = [{ id: current.subject, stamp: current.mark }];
    through = current.through;
    more = true;
  } else {
    const barrier = await openCollectionBarrier(observe);
    if (!barrier.stamp) return false;
    const reset = { epoch: randomUUID(), stamp: barrier.stamp, lineage: barrier.lineage };
    if (!prior || !lineage || !stamp || barrier.lineage !== lineage || BigInt(barrier.stamp) < BigInt(stamp)) {
      await commit(reset);
      return true;
    }
    const batch = await readCollectionChanges({ ...observe, after: stamp, limit: limit + 1, statements: false });
    if (batch.lineage !== lineage) return true;
    if (batch.reset) {
      await commit(reset);
      return true;
    }
    // No upper filter. An overwritten key may now be past the opening fence.
    more = batch.changes.length > limit;
    changes = batch.changes.slice(0, limit);
    through = more ? min(barrier.stamp, changes[limit - 1]!.stamp) : barrier.stamp;
  }
  if (!changes.length) {
    await commit({ epoch: prior, lineage, stamp: through });
    return false;
  }
  const rows = await ledger.bounded(
    { ...selectedCost(2048, 405, 1, 32768), candidateKeys: 201, witnessKeys: 100 },
    () =>
      withCollectionReadConnection(pool, deadline, (client) =>
        nativeSourceQuery(client, fanout, {
          ids: changes.map((c) => c.id),
          resume: current.resume,
        }),
      ),
  );
  const page = titlePrefix(stamp, through, changes, current.resume, rows);
  const won = await commit({ epoch: prior, lineage, stamp: page.stamp }, page.pending, page.targets);
  return won && (more || !!page.pending);
}
