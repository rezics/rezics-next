import type { AuthErasureBarrier, AuthReceivingBinding } from '@rezics/auth-contract';
import type { Pool } from 'pg';
import { jsonParameter } from '../database/json.ts';
import { PARTITIONS, partitionOf, routeOf } from '../route/route.ts';
import { authErasureTransaction } from './auth-erasure-obligations.ts';
import custody from './restore-custody.sql';
import receiving from './restore-receiving.sql';

const incarnation = (value: string) =>
  typeof value === 'string' && /^[0-9a-f]{8}-[0-9a-f]{4}-4[0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$/.test(value);
const digest = (value: string) => typeof value === 'string' && /^[0-9a-f]{64}$/.test(value) && !/^0+$/.test(value);

/** Recovery-operator entry after signed installation verification and committed quarantine.
 * The database binds the verified digests to the locked image, Source and control revision. */
export async function installRestoreReceiving(
  pool: Pool,
  input: {
    partition: number;
    generation: string;
    databaseIdentity: string;
    receivingIncarnation: string;
    ownerInstallation: string;
    writerFence: string;
    accessIncarnation: string;
    deadline: number;
  },
): Promise<boolean> {
  const {
    partition,
    generation,
    databaseIdentity,
    receivingIncarnation,
    ownerInstallation,
    writerFence,
    accessIncarnation,
    deadline,
  } = input;
  if (
    !Number.isInteger(partition) ||
    partition < 0 ||
    partition >= PARTITIONS ||
    !incarnation(generation) ||
    generation !== receivingIncarnation ||
    !incarnation(accessIncarnation) ||
    accessIncarnation === generation ||
    typeof databaseIdentity !== 'string' ||
    !databaseIdentity ||
    Buffer.byteLength(databaseIdentity) > 256 ||
    !digest(ownerInstallation) ||
    !digest(writerFence)
  )
    return false;
  return authErasureTransaction(pool, deadline, async (tx) => {
    const result = await receiving.run(tx, {
      partition_no: partition,
      generation,
      access_incarnation: accessIncarnation,
      database_identity: databaseIdentity,
      owner_installation: ownerInstallation,
      writer_fence: writerFence,
    });
    return result?.installed === true;
  });
}

/** Record only verified custody digests. The original consumer and current binding
 * remain independent checks. Auth must still publish its native receiving proof. */
export async function installRestoreCustody(
  pool: Pool,
  input: {
    barrier: AuthErasureBarrier;
    binding: AuthReceivingBinding;
    physicalClosure: string;
    receivingClosure: string;
    accessIncarnation: string;
    deadline: number;
  },
): Promise<boolean> {
  const {
    barrier: { accountId, version, at },
    binding,
    physicalClosure,
    receivingClosure,
    accessIncarnation,
    deadline,
  } = input;
  const route = routeOf(accountId);
  if (
    route === null ||
    partitionOf(route) !== binding.partition ||
    !Number.isSafeInteger(version) ||
    version < 1 ||
    version > 2147483647 ||
    typeof at !== 'string' ||
    at.length > 64 ||
    !Number.isFinite(Date.parse(at)) ||
    !incarnation(accessIncarnation) ||
    !digest(physicalClosure) ||
    !digest(receivingClosure)
  )
    return false;
  const bound = jsonParameter(binding);
  if (Buffer.byteLength(JSON.stringify(bound)) > 1024) return false;
  return authErasureTransaction(pool, deadline, async (tx) => {
    const result = await custody.run(tx, {
      route,
      account_id: accountId,
      version,
      at,
      binding: bound,
      access_incarnation: accessIncarnation,
      physical_closure: physicalClosure,
      receiving_closure: receivingClosure,
    });
    return result?.installed === true;
  });
}
