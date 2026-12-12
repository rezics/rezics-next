import type { DurableInitiatorReader } from '../../../src/access/durable-initiator.ts';
import { readErasureInitiator } from '../../../src/content/erasure-initiator.ts';

/** Restore from one native snapshot of the committed operation and its receipt. */
export const readErasureInitiatorSnapshot: DurableInitiatorReader = async (client, operation, time) => {
  await client.query('BEGIN ISOLATION LEVEL REPEATABLE READ READ ONLY');
  try {
    const record = await readErasureInitiator(client, operation, time);
    await client.query('COMMIT');
    return record;
  } catch (error) {
    await client.query('ROLLBACK');
    throw error;
  }
};
