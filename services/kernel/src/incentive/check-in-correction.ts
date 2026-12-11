import type { Pool } from 'pg';
import { lockNativeCheckInAdmission } from '../access/gates/contribution-admission.ts';
import { withBoundedCommandConnection } from '../database/pool.ts';
import {
  applyRealmCheckInXpCorrection,
  type RealmCheckInXpCorrection,
  type RealmCheckInXpCorrectionReceipt,
} from '../progression/check-in-correction.ts';

/** Apply a trusted, verified correction while holding the recipient's current Realm XP grant. */
export function correctRealmCheckInXp(
  pool: Pool,
  correction: RealmCheckInXpCorrection,
  deadline: number,
): Promise<RealmCheckInXpCorrectionReceipt | null> {
  return withBoundedCommandConnection(pool, deadline, async (client) => {
    await client.query('BEGIN ISOLATION LEVEL READ COMMITTED');
    try {
      const admitted = await lockNativeCheckInAdmission(client, {
        accountId: correction.accountId,
        scope: { kind: 'realm', realmId: correction.realmId },
      });
      const receipt = admitted ? await applyRealmCheckInXpCorrection(client, correction) : null;
      await client.query('COMMIT');
      return receipt;
    } catch (error) {
      await client.query('ROLLBACK').catch(() => {});
      throw error;
    }
  });
}
