import { useQuery } from '@tanstack/react-query';
import { Link, useRouter } from '@tanstack/react-router';
import { ArrowLeft } from 'lucide-react';
import { useId } from 'react';
import { m } from '../../paraglide/messages.js';
import type { AchievementNoticeProofTarget } from '../achievements/proof-address';
import { AchievementNoticeProofPage, type AchievementNoticeProofState } from '../achievements/notice-proof';
import { useSession } from '../../session';
import { canReturnFromAchievement } from '../../inbox/achievement-return';
import { readAchievementNoticeProof } from './actions';
import { AchievementReadError, useAchievementViewer, type AchievementViewer } from './viewer';

const proofLink =
  'inline-flex ui-control min-w-0 items-center gap-2 rounded-sm underline-offset-4 hover:underline focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-ring';

export function ProofNavigation({ viewer }: { viewer?: AchievementViewer }) {
  const router = useRouter();
  return (
    <nav
      aria-label={m.rwproofreturn_heading()}
      className="sticky top-[var(--shell-header-height,0px)] z-10 flex min-w-0 flex-wrap items-center justify-between gap-x-4 border-b border-border bg-background text-sm font-medium text-primary"
    >
      <Link
        className={proofLink}
        to="/inbox"
        search={{ selection: 'all' }}
        preload={false}
        onClick={(event) => {
          if (
            !viewer ||
            event.defaultPrevented ||
            event.button !== 0 ||
            event.altKey ||
            event.ctrlKey ||
            event.shiftKey ||
            event.metaKey ||
            !canReturnFromAchievement(router, router.history.location.state.__TSR_key)
          )
            return;
          event.preventDefault();
          router.history.back();
        }}
      >
        <ArrowLeft aria-hidden className="size-4 shrink-0 rtl:rotate-180" />
        {m.inbox_notice_back()}
      </Link>
      <Link className={proofLink} to="/achievements" search={{}} activeOptions={{ exact: true }} preload={false}>
        {m.rwproofreturn_all()}
      </Link>
    </nav>
  );
}

function ViewerNoticeProof({ target, viewer }: { target: AchievementNoticeProofTarget; viewer: AchievementViewer }) {
  const admission = useId();
  const { key, version, proofId } = target;
  const query = useQuery({
    queryKey: [...viewer.prefix, 'notice-proof', key, version, proofId, admission],
    queryFn: ({ signal }) => viewer.read(() => readAchievementNoticeProof({ data: target, signal })),
    enabled: typeof window !== 'undefined',
    gcTime: 0,
    retry: false,
    refetchOnWindowFocus: false,
    refetchOnReconnect: false,
  });
  const result: AchievementNoticeProofState =
    query.isFetching || query.isPending
      ? { state: 'loading' }
      : query.isError
        ? { state: 'unavailable' }
        : { state: 'ready', proof: query.data };
  const denied = query.error instanceof AchievementReadError && query.error.state === 'denied';
  return (
    <AchievementNoticeProofPage
      result={result}
      navigation={<ProofNavigation viewer={viewer} />}
      {...(result.state === 'unavailable' && !denied ? { retry: () => void query.refetch() } : {})}
    />
  );
}

export function LiveAchievementNoticeProofPage({ target }: { target: AchievementNoticeProofTarget | null }) {
  const session = useSession();
  const viewer = useAchievementViewer();
  if (target && viewer && session.state === 'signed-in') {
    return (
      <ViewerNoticeProof
        key={JSON.stringify([viewer.id, target.key, target.version, target.proofId])}
        target={target}
        viewer={viewer}
      />
    );
  }
  const unavailable = !target || session.state === 'signed-out' || session.state === 'unavailable';
  return (
    <AchievementNoticeProofPage
      result={{ state: unavailable ? 'unavailable' : 'loading' }}
      navigation={<ProofNavigation />}
    />
  );
}
