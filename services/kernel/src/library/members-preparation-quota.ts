import type { OperationalTransaction } from '../command/operational.ts';
import { nativeQueryValues, nativeSourceQuery } from '../database/native-source-query.ts';
import { ProblemError } from '../http/problem-error.ts';
import ownerLock from './members-preparation-owner-lock.sql';
import initialize from './members-preparation-quota-init.sql';
import update from './members-preparation-quota-update.sql';
import retire from './members-preparation-retire.sql';
import oldest from './members-preparation-lru.sql';

/** Queued reservations and request-driven ordering serialize on the same live owner count. */
export const LIVE_LIMIT = 32;
type Victim = Readonly<{ collectionId: string; episodeId: string }>;

export async function ensureOwnerControl(
  tx: OperationalTransaction,
  route: number,
  ownerAccountId: string,
  beforeCreate?: () => void,
) {
  const owner = { route, owner_account_id: ownerAccountId };
  let row = await nativeSourceQuery(tx, ownerLock, owner);
  if (!row) {
    beforeCreate?.();
    await tx.query(initialize.sql, nativeQueryValues(initialize, owner));
    row = await nativeSourceQuery(tx, ownerLock, owner);
  }
  if (!row || !Number.isSafeInteger(row.liveCount) || row.liveCount < 0 || row.liveCount > LIVE_LIMIT)
    throw new ProblemError('dependency_unavailable');
  return row.liveCount;
}

export async function retireHeaders(
  tx: OperationalTransaction,
  route: number,
  ownerAccountId: string,
  victims: readonly Victim[],
) {
  if (!victims.length) return [];
  const rows = await nativeSourceQuery(tx, retire, {
    route,
    owner_account_id: ownerAccountId,
    collections: victims.map((v) => v.collectionId),
    episodes: victims.map((v) => v.episodeId),
  });
  if (rows.length !== victims.length) throw new ProblemError('dependency_unavailable');
  return rows;
}

export async function retireOldest(
  tx: OperationalTransaction,
  route: number,
  ownerAccountId: string,
  need: number,
  retainedIds: readonly string[],
) {
  const victims = await nativeSourceQuery(tx, oldest, {
    route,
    owner_account_id: ownerAccountId,
    limit: need,
    retained: [...retainedIds],
  });
  if (victims.length !== need) throw new ProblemError('dependency_unavailable');
  return retireHeaders(tx, route, ownerAccountId, victims);
}

export async function setLiveCount(
  tx: OperationalTransaction,
  route: number,
  ownerAccountId: string,
  liveCount: number,
) {
  const result = await tx.query(
    update.sql,
    nativeQueryValues(update, {
      route,
      owner_account_id: ownerAccountId,
      live_count: liveCount,
    }),
  );
  if (result.rowCount !== 1) throw new ProblemError('dependency_unavailable');
}
