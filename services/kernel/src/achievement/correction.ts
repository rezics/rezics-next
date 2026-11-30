import type { Pool } from 'pg';
import { AchievementConflict, AchievementNotFound, type AchievementAuthorization } from './contract.ts';
import { achievementTransaction } from './transaction.ts';
import accountLock from './account-lock.sql';
import byRequest from './correction-by-request.sql';
import award from './correction-award.sql';
import append from './correction-append.sql';
import { admitAchievementAccountWrites, defaultAchievementNode } from './account-admission.ts';

export const removedCorrectionReason = 'Correction note removed.';

export type AchievementCorrection = {
  key: string;
  accountId: string;
  status: 'revoked' | 'restored';
  reason: string;
  idempotencyKey: string;
};

export async function correctAchievementAward(
  pool: Pool,
  operatorId: string,
  input: AchievementCorrection,
  authorize?: AchievementAuthorization,
  deadline?: number,
  node = defaultAchievementNode,
): Promise<void> {
  const reason = input.reason.trim();
  const revoked = input.status === 'revoked';
  const key = { account_id: input.accountId, key: input.key };
  const request = { ...key, request_id: input.idempotencyKey };
  if (!reason || reason.length > 500) throw new AchievementConflict('A correction needs a reason');
  await achievementTransaction(
    pool,
    async (client) => {
      if (!(await admitAchievementAccountWrites(client, [input.accountId, operatorId], node)))
        throw new AchievementNotFound('Award or operator not available');
      await accountLock.run(client, { account_id: input.accountId });
      await authorize?.(client);
      const previous = await byRequest.run(client, request);
      if (previous) {
        if (previous.revoked !== revoked || previous.operatorId !== operatorId || previous.reason !== reason) {
          throw new AchievementConflict('This correction request is already recorded');
        }
        return;
      }
      const current = await award.run(client, key);
      if (!current) throw new AchievementNotFound('Award not found');
      if (current.revoked === revoked) throw new AchievementConflict('Award already has this status');
      await append.run(client, { ...request, operator_id: operatorId, reason, revoked });
    },
    deadline,
  );
}
