import { securityActivityKinds } from '@rezics/auth-contract';
import { useMemo } from 'react';
import type { ActivityReview, ActivitySource } from '../../../activity-read';
import { SecurityActivity } from '../../../activity-view';
import { AuthShell } from '../../../frame';
import { authLocale, reviewParameters, storyAccount } from '../../support/auth-story';

export default {
  title: 'Account/Security/Recent Security Activity',
  id: 'pages-account-security-activity',
  parameters: { ...reviewParameters, docs: { story: { inline: false } } },
  decorators: [authLocale],
};

function ActivityExample({ source }: { source: ActivitySource }) {
  const visit = useMemo(() => {
    let reviewed = false;
    const load: ActivitySource = async (signal) => {
      const page = await source(signal);
      return page.kind === 'ready' && reviewed ? { ...page, unreviewed: false } : page;
    };
    const review: ActivityReview = async () => {
      reviewed = true;
      return 'reviewed';
    };
    return { source: load, review };
  }, [source]);
  return <SecurityActivity {...visit} />;
}

function example(source: ActivitySource) {
  return {
    render: () => (
      <AuthShell>
        <ActivityExample source={source} />
      </AuthShell>
    ),
  };
}

export const SeveralDays = example(async () => ({
  kind: 'ready',
  accountId: storyAccount,
  revision: 'a9ee8240-dfa8-4d41-869b-cb7748bc6159',
  unreviewed: true,
  events: securityActivityKinds.map((kind, index) => ({
    kind,
    at: new Date(Date.UTC(2026, 10, 15 - Math.floor(index / 4), 16, 55 - index)).toISOString(),
  })),
}));
export const Empty = example(async () => ({
  kind: 'ready',
  accountId: storyAccount,
  events: [],
  revision: null,
  unreviewed: false,
}));
export const SignedOut = example(async () => ({ kind: 'signedOut' }));
export const Unavailable = example(async () => ({ kind: 'unavailable' }));
