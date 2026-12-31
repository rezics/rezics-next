import type { Pool } from 'pg';
import { registerSubjectOfferWork } from '../../../src/commerce/subject-offer-work.ts';
import { registerEffects, relayEffects, type NativeEffect } from '../../../src/events/effects.ts';

/** Run the production relay through the current head without starting any SDK runtime. */
export function subjectOfferRelay(pool: Pool) {
  const subscribers: NativeEffect[] = [];
  registerSubjectOfferWork({
    pool,
    addNativeEffects(effects) {
      subscribers.push(...effects);
    },
    addService() {},
  });
  const effects = registerEffects(subscribers, pool);
  return async (home: number) => {
    const head = await pool.query<{ position: string }>(
      'SELECT position::text FROM core.partition WHERE partition_no=$1',
      [home],
    );
    const through = BigInt(head.rows[0]!.position);
    for (let page = 0; page < 32; page++) {
      const batch = await relayEffects(pool, effects, home);
      if (batch.status !== 'read') throw new Error('Subject offer relay stopped');
      if (batch.position >= through) return;
    }
    throw new Error('Subject offer relay did not reach its native source');
  };
}
