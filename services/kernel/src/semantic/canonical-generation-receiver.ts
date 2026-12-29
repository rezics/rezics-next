import type { Pool } from 'pg';
import { Value } from 'typebox/value';
import { type CommandTransaction, noEffect, runCommand } from '../command/command.ts';
import type { CloudEvent } from '../events/log.ts';
import {
  nativeHome,
  validGeneration,
  type CanonicalGenerationDelivery,
  type CanonicalGenerationWitness,
} from './canonical-generation-envelope.ts';
import { CANONICAL_GENERATION_DELIVERED, CANONICAL_GENERATION_REBUILD_CONTINUED, SEMANTIC_EVENTS } from './events.ts';

export type CanonicalGenerationReceiver = (
  tx: CommandTransaction,
  generation: CanonicalGenerationDelivery,
  event: CloudEvent,
) => Promise<CanonicalGenerationWitness>;

/** Run one receiving page under the native home command. A full page commits a continuation
 * with the original notification intact. A terminal page and its checked watermark commit
 * together, so a failed receiver or a bad witness leaves both unchanged.
 */
export async function deliverCanonicalGenerationEvent(
  pool: Pool,
  event: CloudEvent,
  receive: CanonicalGenerationReceiver,
): Promise<void> {
  const home = nativeHome(event);
  const original = event.type === CANONICAL_GENERATION_REBUILD_CONTINUED ? event.data : event;
  if (!Value.Check(SEMANTIC_EVENTS[CANONICAL_GENERATION_REBUILD_CONTINUED], original))
    throw new TypeError('Invalid committed canonical generation event');
  const { partition, generation } = original.data;
  if (home !== partition || nativeHome(original) !== partition || !validGeneration(generation))
    throw new TypeError('Canonical generation event does not belong to its native home');
  await runCommand(pool, { maintenance: true, partition }, async (tx) => {
    const row = (
      await tx.query<{ generation: string; delivered: string }>(
        `SELECT canonical_generation::text AS generation,canonical_delivered_generation::text AS delivered
       FROM semantic.partition_subjects WHERE partition_no=$1 FOR UPDATE`,
        [partition],
      )
    ).rows[0];
    if (!row || BigInt(row.generation) < BigInt(generation))
      throw new Error('Canonical generation has not committed at its home');
    if (BigInt(row.delivered) >= BigInt(generation)) return noEffect(null);

    const witness = await receive(tx, { partition, generation }, original);
    if (
      !witness ||
      witness.partition !== partition ||
      witness.canonicalGeneration !== row.generation ||
      !validGeneration(witness.revision) ||
      typeof witness.complete !== 'boolean'
    )
      throw new Error('Invalid whole-home canonical generation witness');
    if (!witness.complete)
      return { value: null, events: [{ type: CANONICAL_GENERATION_REBUILD_CONTINUED, data: original }] };

    // A rebuild can cover a newer committed generation. This event acknowledges only its original generation.
    await tx.query('UPDATE semantic.partition_subjects SET canonical_delivered_generation=$2 WHERE partition_no=$1', [
      partition,
      generation,
    ]);
    return { value: null, events: [{ type: CANONICAL_GENERATION_DELIVERED, data: { partition, generation } }] };
  });
}
