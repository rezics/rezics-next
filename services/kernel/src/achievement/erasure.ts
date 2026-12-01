import type { AccessClient } from '../request/access.ts';
import { routeOf } from '../route/route.ts';

export type AchievementErasurePage = Readonly<{
  status: 'pending' | 'complete';
  changed: number;
}>;

/** Trusted platform cleanup after the committed Account tombstone. This page never acknowledges the participant. */
export async function purgeAchievementAccountPage(
  client: AccessClient,
  accountId: string,
): Promise<AchievementErasurePage> {
  if (routeOf(accountId) === null) throw new TypeError('Invalid Achievement erasure account');
  const { rows } = await client.query<AchievementErasurePage>(
    'SELECT status, changed FROM achievement.purge_account_page($1::uuid)',
    [accountId],
  );
  if (!rows[0]) throw new Error('Achievement erasure requires a committed Account tombstone');
  return rows[0];
}
