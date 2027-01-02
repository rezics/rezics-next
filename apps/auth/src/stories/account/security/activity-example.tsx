import { securityActivityKinds } from '@rezics/auth-contract';
import { useMemo } from 'react';
import type { ActivityReview, ActivitySource } from '../../../activity-read';
import { SecurityActivity } from '../../../activity-view';
import { AuthShell } from '../../../frame';
import { storyAccount } from '../../support/auth-story';

const recent: ActivitySource = async () => ({
  kind: 'ready',
  viewer: 'a'.repeat(43),
  accountId: storyAccount,
  revision: 'a9ee8240-dfa8-4d41-869b-cb7748bc6159',
  unreviewed: true,
  events: securityActivityKinds.map((kind, index) => ({
    kind,
    at: new Date(Date.UTC(2026, 10, 15 - Math.floor(index / 4), 16, 55 - index)).toISOString(),
  })),
});

export function ActivityExample({
  source = recent,
  initiallyReviewed = false,
  onReviewed,
}: {
  source?: ActivitySource;
  initiallyReviewed?: boolean;
  onReviewed?: () => void;
}) {
  const visit = useMemo(() => {
    let reviewed = initiallyReviewed;
    const load: ActivitySource = async (signal) => {
      const page = await source(signal);
      return page.kind === 'ready' && reviewed ? { ...page, unreviewed: false } : page;
    };
    const review: ActivityReview = async () => {
      reviewed = true;
      onReviewed?.();
      return 'reviewed';
    };
    return { source: load, review };
  }, [source, initiallyReviewed, onReviewed]);
  return (
    <AuthShell>
      <SecurityActivity {...visit} />
    </AuthShell>
  );
}
