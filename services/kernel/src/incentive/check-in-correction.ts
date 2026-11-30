import type { Pool } from 'pg';
import { lockNativeCheckInAdmission } from '../access/gates/contribution-admission.ts';
import { withBoundedCommandConnection } from '../database/pool.ts';
import {
  applySpaceCheckInXpCorrection,
  type SpaceCheckInXpCorrection,
  type SpaceCheckInXpCorrectionReceipt,
} from '../progression/check-in-correction.ts';

/** Apply a trusted, verified correction while holding the recipient's current Space XP grant. */
export function correctSpaceCheckInXp(
  pool: Pool,
  correction: SpaceCheckInXpCorrection,
  deadline: number,
): Promise<SpaceCheckInXpCorrectionReceipt | null> {
  return withBoundedCommandConnection(pool, deadline, async (client) => {
    await client.query('BEGIN ISOLATION LEVEL READ COMMITTED');
    try {
      const admitted = await lockNativeCheckInAdmission(client, {
        accountId: correction.accountId,
        scope: { kind: 'space', spaceId: correction.spaceId },
      });
      const receipt = admitted ? await applySpaceCheckInXpCorrection(client, correction) : null;
      await client.query('COMMIT');
      return receipt;
    } catch (error) {
      await client.query('ROLLBACK').catch(() => {});
      throw error;
    }
  });
}
