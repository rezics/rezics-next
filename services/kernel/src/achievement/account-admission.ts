import type { PoolClient } from 'pg';
import { lockNativeAchievementAccounts } from '../access/gates/achievement-admission.ts';
import { AccessUnavailableError } from '../access/unavailable.ts';

/** The private single-node installation uses the native migration's local home. */
export const defaultAchievementNode = 'b';

export async function admitAchievementAccountWrites(
  transaction: PoolClient,
  accountIds: readonly string[],
  node: string,
): Promise<boolean> {
  const result = await lockNativeAchievementAccounts(transaction, { node, accountIds });
  if (result === 'unavailable') throw new AccessUnavailableError('overloaded');
  return result === 'allowed';
}
