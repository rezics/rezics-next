import type { Pool } from 'pg';
import { withConnection } from '../../../src/database/pool.ts';
import type { Envelope } from '../../../src/events/log.ts';
import type { ComposedWork } from '../../../src/work/registry.ts';

/** A point fixture dispatches committed envelopes without advancing unrelated
 * relay checkpoints. Admit the exact original receipts before enqueue. */
export async function dispatchContentEffects(pool: Pool, effects: ComposedWork['effects'], envelopes: Envelope[]) {
  await withConnection(pool, async (tx) => {
    await tx.query('BEGIN');
    try {
      await effects.admit!(tx, envelopes);
      await tx.query('COMMIT');
    } catch (error) {
      await tx.query('ROLLBACK');
      throw error;
    }
  });
  await effects.enqueue(envelopes);
}
