import { useQuery } from '@tanstack/react-query';
import { Link } from '@tanstack/react-router';
import { useId } from 'react';
import type { AchievementNoticeProofTarget } from '../achievements/contracts';
import { AchievementNoticeProofPage, type AchievementNoticeProofState } from '../achievements/notice-proof';
import { useSession } from '../../session';
import { readAchievementNoticeProof } from './actions';
import { AchievementReadError, useAchievementViewer, type AchievementViewer } from './viewer';

function ProofNavigation() {
  return (
    <nav aria-label="Achievement proof" className="flex flex-wrap gap-x-4 text-sm font-medium text-primary">
      <Link
        className="inline-flex min-h-11 items-center underline underline-offset-4"
        to="/inbox"
        search={{ selection: 'all' }}
      >
        Back to Inbox
      </Link>
      <Link className="inline-flex min-h-11 items-center underline underline-offset-4" to="/achievements" search={{}}>
        All achievements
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
      navigation={<ProofNavigation />}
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
