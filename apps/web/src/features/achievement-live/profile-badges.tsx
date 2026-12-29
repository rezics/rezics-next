import { QueryClientContext, useQuery } from '@tanstack/react-query';
import { useContext } from 'react';
import { ProfileAchievements } from '../achievements/summary';
import { readAchievementBadges } from './actions';
import { useAchievementViewer, type AchievementViewer } from './viewer';

function ProfileBadges({ accountId, viewer }: { accountId: string; viewer: AchievementViewer }) {
  const { data, isError } = useQuery({
    queryKey: [...viewer.prefix, 'profile', accountId],
    queryFn: ({ signal }) => viewer.read(() => readAchievementBadges({ data: accountId, signal })),
    gcTime: 0,
    retry: false,
  });
  return data && !isError ? <ProfileAchievements badges={data} /> : null;
}

function ActiveProfileBadges({ accountId }: { accountId: string }) {
  const viewer = useAchievementViewer();
  return viewer ? <ProfileBadges accountId={accountId} viewer={viewer} /> : null;
}

/** The ordinary profile is publicly cached. Only a mounted, current trial viewer can request badges. */
export function ProfileAchievementBadges({ accountId }: { accountId: string }) {
  const client = useContext(QueryClientContext);
  return client ? <ActiveProfileBadges accountId={accountId} /> : null;
}
