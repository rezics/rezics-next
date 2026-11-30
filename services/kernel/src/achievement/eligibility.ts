import { readExplicitExposureGrant } from '../access/gates/catalogue.ts';
import { readAccountCommandState } from '../access/account-data.ts';
import { routeOf } from '../route/route.ts';
import type { AchievementEligibility } from './award.ts';

export const achievementEligibility: AchievementEligibility = async (client, { accountId, occurredAt }) => {
  const route = routeOf(accountId);
  if (route === null || !(await readExplicitExposureGrant(client, 'achievements', accountId, occurredAt))) {
    return false;
  }
  const account = await readAccountCommandState(client, route, accountId);
  return (
    account?.kind === 'actor' &&
    account.state === 'active' &&
    !account.fenced &&
    (await readExplicitExposureGrant(client, 'achievements', accountId))
  );
};
