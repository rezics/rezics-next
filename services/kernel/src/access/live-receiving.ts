import type { Pool } from 'pg';
import { PARTITIONS } from '../route/route.ts';
import { authErasureTransaction } from './auth-erasure-obligations.ts';
import register from './live-receiving-register.sql';
import verify from './live-receiving-verify.sql';
import stage from './live-receiving.sql';

const incarnation = (value: string) =>
  typeof value === 'string' && /^[0-9a-f]{8}-[0-9a-f]{4}-4[0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$/.test(value);

/** Check the operator's signed target before initializing even an empty Source home. */
export async function verifyLiveAccessInstallation(
  pool: Pool,
  input: { incarnation: string; systemIdentifier: string; timeline: number; database: string; deadline: number },
): Promise<boolean> {
  const { incarnation: image, systemIdentifier, timeline, database, deadline } = input;
  if (
    !incarnation(image) ||
    typeof systemIdentifier !== 'string' ||
    !/^[1-9][0-9]{0,19}$/.test(systemIdentifier) ||
    !Number.isInteger(timeline) ||
    timeline < 1 ||
    timeline > 2147483647 ||
    typeof database !== 'string' ||
    !/^[A-Za-z0-9_][A-Za-z0-9_:./-]{0,62}$/.test(database)
  )
    return false;
  return authErasureTransaction(pool, deadline, async (tx) => {
    const result = await verify.run(tx, {
      incarnation: image,
      system_identifier: systemIdentifier,
      timeline,
      database_name: database,
    });
    return result?.verified === true;
  });
}

/** Stage the initial receiver. Retry the same generation without moving its fence.
 * The installer must still verify all installation receipts, including on active retries. */
export async function stageLiveReceiving(
  pool: Pool,
  input: { partition: number; generation: string; accessIncarnation: string; deadline: number },
): Promise<boolean> {
  const { partition, generation, accessIncarnation, deadline } = input;
  if (
    !Number.isInteger(partition) ||
    partition < 0 ||
    partition >= PARTITIONS ||
    !incarnation(generation) ||
    !incarnation(accessIncarnation) ||
    generation === accessIncarnation
  )
    return false;
  return authErasureTransaction(pool, deadline, async (tx) => {
    const source = await register.run(tx, { partition_no: partition, access_incarnation: accessIncarnation });
    if (!source) return false;
    // A separate statement sees both our own insert and a concurrent registration that won the unique key.
    const result = await stage.run(tx, {
      partition_no: partition,
      generation,
      access_incarnation: accessIncarnation,
      source_generation: source.generation,
      source_epoch: source.source_epoch,
      source_owner: source.source_owner,
    });
    return result?.staged === true;
  });
}
