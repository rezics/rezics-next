import { QueryClientContext, useQuery } from '@tanstack/react-query';
import { Link } from '@tanstack/react-router';
import { useContext } from 'react';
import { AchievementUnlockNotices, ProfileAchievements } from '../achievements';
import { m } from '../../paraglide/messages.js';
import { localizeHref } from '../../paraglide/runtime.js';
import { readAchievementBadges, readAchievementUnlockNotices } from './actions';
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

function InboxNotices({ viewer }: { viewer: AchievementViewer }) {
  const { data, isError } = useQuery({
    queryKey: [...viewer.prefix, 'inbox'],
    queryFn: ({ signal }) => viewer.read(() => readAchievementUnlockNotices({ signal })),
    gcTime: 0,
    retry: false,
  });
  if (!data || isError) return null;
  return (
    <section className="mx-auto grid w-full min-w-0 max-w-3xl gap-3 px-4 pb-8 sm:px-6">
      <AchievementUnlockNotices
        notices={data}
        renderProofLink={({ key, version, proofId, title }) => (
          <Link
            aria-label={`${title} · ${m.rwproofreturn_heading()}`}
            className="inline-flex ui-control min-w-0 items-center font-medium text-primary underline underline-offset-4"
            search={{ key, version: String(version), proofId }}
            to="/achievements"
            preload={false}
          >
            {title}
          </Link>
        )}
      />
      <a
        className="inline-flex ui-control w-fit items-center text-sm font-medium text-primary underline underline-offset-4"
        href={localizeHref('/achievements')}
      >
        {m.rwproofreturn_all()}
      </a>
    </section>
  );
}

export function InboxAchievementNotices() {
  const viewer = useAchievementViewer();
  return viewer ? <InboxNotices viewer={viewer} /> : null;
}
