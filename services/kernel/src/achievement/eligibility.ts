import { readExplicitExposureGrant } from '../access/gates/catalogue.ts';
import type { AchievementEligibility } from './award.ts';

export const achievementEligibility: AchievementEligibility = (client, evidence) =>
  readExplicitExposureGrant(client, 'achievements', evidence.accountId);
