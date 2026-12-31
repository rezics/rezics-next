import type { Pool } from 'pg';
import type { SpotAccessPort } from '../economy/spot-routes.ts';
import { signalSpotMatch } from '../economy/storage/spot-store.ts';

type SpotBookBinding = Readonly<{ bookId: string; node: string }>;
const maxPendingWakes = 32;

/** Schedule a post-commit hint without making an accepted order depend on a second checkout. */
export function withCommittedSpotWake(spot: SpotAccessPort, binding: SpotBookBinding, pool: Pool): SpotAccessPort {
  const pending = new Set<string>();
  return {
    ...spot,
    async place(input) {
      const result = await spot.place(input);
      if (result.kind === 'ok' && pending.size < maxPendingWakes) {
        const sequence = result.value.sequence.toString();
        const key = input.instrumentId + ':' + sequence;
        if (!pending.has(key)) {
          pending.add(key);
          void signalSpotMatch(pool, binding, input.instrumentId, sequence)
            .catch(() => {
              // The committed matching sequence remains on the ordinary sweep's ready index.
            })
            .finally(() => pending.delete(key));
        }
      }
      return result;
    },
  };
}
