import type { PoolClient } from 'pg';
import type { AchievementActiveWindow, AchievementSource } from './contract.ts';
import evidencePrefix from './evidence-prefix.sql';

type StoredAchievementDates = Readonly<{ startsOn: string | null; endsOn: string | null }>;

export function achievementActiveWindow({
  startsOn,
  endsOn,
}: StoredAchievementDates): AchievementActiveWindow | undefined {
  return startsOn !== null && endsOn !== null ? { startsOn, endsOn } : undefined;
}

export function readAchievementEvidencePrefix(
  client: PoolClient,
  accountId: string,
  source: AchievementSource,
  items: number,
  { startsOn, endsOn }: StoredAchievementDates,
) {
  return evidencePrefix.run(client, {
    account_id: accountId,
    source,
    items,
    starts_on: startsOn ?? '-infinity',
    ends_on: endsOn ?? 'infinity',
  });
}
