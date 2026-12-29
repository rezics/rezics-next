import { useQuery } from '@tanstack/react-query';
import { Link, useRouter } from '@tanstack/react-router';
import { useLayoutEffect, useRef, type MouseEvent } from 'react';
import { AchievementUnlockNotices } from '../achievements/summary';
import { m } from '../../paraglide/messages.js';
import { rememberHistoryReturnFocus, restoreHistoryReturnFocus } from '../../shell/history-return-focus';
import { readAchievementUnlockNotices } from './actions';
import { useAchievementViewer, type AchievementViewer } from './viewer';

type InboxOrigin = { rememberOrigin?: (() => void) | undefined };

function InboxNotices({ viewer, rememberOrigin }: { viewer: AchievementViewer } & InboxOrigin) {
  const { data, isError } = useQuery({
    queryKey: [...viewer.prefix, 'inbox'],
    queryFn: ({ signal }) => viewer.read(() => readAchievementUnlockNotices({ signal })),
    gcTime: 0,
    retry: false,
  });
  const router = useRouter();
  const notices = useRef<HTMLElement>(null);
  const owner = JSON.stringify(viewer.prefix);
  useLayoutEffect(() => {
    if (notices.current) restoreHistoryReturnFocus(router, 'account-activity', notices.current, owner);
  }, [data, isError, owner, router]);
  if (!data || isError) return null;
  function onOpen(event: MouseEvent<HTMLAnchorElement>) {
    if (rememberHistoryReturnFocus(router, 'account-activity', event, owner)) rememberOrigin?.();
  }
  return (
    <section ref={notices} className="mx-auto grid w-full min-w-0 max-w-3xl gap-3 px-4 pb-8 sm:px-6">
      <AchievementUnlockNotices
        notices={data}
        renderProofLink={({ key, version, proofId, title }) => (
          <Link
            aria-label={`${title} · ${m.rwproofreturn_heading()}`}
            className="inline-flex ui-control min-w-0 items-center font-medium text-primary underline underline-offset-4"
            data-history-return-key={proofId}
            onClick={onOpen}
            search={{ key, version: String(version), proofId }}
            to="/achievements"
            preload={false}
          >
            {title}
          </Link>
        )}
      />
      <Link
        className="inline-flex ui-control w-fit items-center text-sm font-medium text-primary underline underline-offset-4"
        to="/achievements"
        search={{}}
        preload={false}
        data-history-return-heading=""
        data-history-return-key="all"
        onClick={onOpen}
      >
        {m.rwproofreturn_all()}
      </Link>
    </section>
  );
}

export function InboxAchievementNotices({ rememberOrigin }: InboxOrigin) {
  const viewer = useAchievementViewer();
  return viewer ? <InboxNotices viewer={viewer} rememberOrigin={rememberOrigin} /> : null;
}
