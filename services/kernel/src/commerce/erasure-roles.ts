import type { Pool } from 'pg';
import { LIVE_COPY_PREFIX, retainedLiveCopyPrefix } from '../access/live-copy-erasure.ts';
import { noEffect, runCommand, type CommandTransaction } from '../command/command.ts';
import { PARTITIONS, partitionOf } from '../route/route.ts';
import state from './erasure-role-state.sql';
import inspect from './erasure-role-page.sql';
import record from './erasure-role-checkpoint.sql';
import purge from './erasure-private-purge.sql';

type Key = { route: number; account_id: string };
type RolePage = { privateHome: number | null; restricted: boolean; liveCopies: boolean };
type Step = 'more' | 'pending' | 'complete' | 'restricted';

function progressed() {
  return { value: null, events: [{ type: 'com.rezics.commerce.erasure-progressed.v1', data: {} }] };
}

/** No account connection is held while visiting a foreign home. Only a sealed
 * prefix can be checkpointed, and a changed routing generation restarts at zero. */
export async function advanceCommerceRoles(pool: Pool, key: Key): Promise<Step> {
  const cursor = await state.run(pool, key);
  if (!cursor) return 'pending';
  const { generation, nextPartition: first } = cursor;
  if (first === PARTITIONS) return cursor.restrictedRole ? 'restricted' : 'complete';
  const end = Math.min(PARTITIONS, first + (cursor.local ? LIVE_COPY_PREFIX : 1));
  const page = await runCommand<RolePage | null>(pool, { partition: first, maintenance: true }, async (tx) => {
    // Read the permanent Access seal BEFORE inspecting its live copies.
    // An insertion that won the seal race must be visible to the next statement.
    if ((await retainedLiveCopyPrefix(tx, key.account_id, first, end)) !== end) return noEffect(null);
    const found = await inspect.run(tx, { ...key, generation, first, end_partition: end });
    return noEffect(found ?? null);
  });
  const found = page.value;
  if (!found) return 'pending';

  const home = found.privateHome;
  if (home !== null && cursor.hadData) {
    // A crash here can only leave an already purged key. The account has
    // committed sticky applicability and the next page starts at the same home.
    await runCommand(pool, { partition: home, maintenance: true }, async (tx) => {
      const current = await inspect.run(tx, { ...key, generation, first: home, end_partition: home + 1 });
      if (!current || current.privateHome !== home) return noEffect(null);
      const result = await purge.run(tx, { account_id: key.account_id, home });
      if (!result || result.observed !== result.purged)
        throw new Error('Commerce private support ownership did not match its inverse');
      return result.purged ? progressed() : noEffect(null);
    });
    return 'more';
  }

  const applicable = found.restricted || found.liveCopies || home !== null;
  const next = found.liveCopies || home !== null ? first : end;
  if (next === first && cursor.hadData && (!found.restricted || cursor.restrictedRole)) return 'pending';
  await runCommand(pool, { partition: partitionOf(key.route), maintenance: true }, async (tx) => {
    const locked = await state.run(tx, key);
    if (!locked || locked.generation !== generation || locked.nextPartition !== first) return noEffect(null);
    const rows = await record.run(tx, {
      ...key,
      generation,
      first,
      next_partition: next,
      applicable,
      restricted: found.restricted,
    });
    return rows?.applied ? progressed() : noEffect(null);
  });
  return 'more';
}

/** Used only after locking the owner progress in the receiving transaction. */
export async function verifyCommerceRoles(tx: CommandTransaction, key: Key) {
  const current = await state.run(tx, key);
  return current?.nextPartition === PARTITIONS && !current.restrictedRole;
}
