import type { Pool } from 'pg';
import { lockNativeEconomyAdmission } from '../access/gates/economy-admission.ts';
import {
  createRewardCreditIssuePort,
  type RewardCreditTrialAdmission,
  type TestRewardProgramme,
} from '../economy/reward-programme/issue.ts';
import { createNativeEconomyDatabase } from './economy.ts';

export function createNativeRewardCreditIssuePort(
  pool: Pool,
  settings: TestRewardProgramme & { node: string },
  authorizeTrial?: RewardCreditTrialAdmission,
) {
  return createRewardCreditIssuePort(createNativeEconomyDatabase(pool), {
    ...settings,
    admit: (tx, accountId) => lockNativeEconomyAdmission(tx, { accountId, node: settings.node }),
    ...(authorizeTrial === undefined ? {} : { authorizeTrial }),
  });
}
