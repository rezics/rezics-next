import { securityActivityKinds } from '@rezics/auth-contract';
import type { ActivitySource } from '../../../activity-read';
import { SecurityActivity } from '../../../activity-view';
import { AuthShell } from '../../../frame';
import { authLocale, reviewParameters, storyAccount } from '../../support/auth-story';

export default {
  title: 'Account/Security/Recent Security Activity',
  id: 'pages-account-security-activity',
  parameters: { ...reviewParameters, docs: { story: { inline: false } } },
  decorators: [authLocale],
};

function example(source: ActivitySource) {
  return {
    render: () => (
      <AuthShell>
        <SecurityActivity source={source} />
      </AuthShell>
    ),
  };
}

export const SeveralDays = example(async () => ({
  kind: 'ready',
  accountId: storyAccount,
  events: securityActivityKinds.map((kind, index) => ({
    kind,
    at: new Date(Date.UTC(2026, 10, 15 - Math.floor(index / 4), 16, 55 - index)).toISOString(),
  })),
}));
export const Empty = example(async () => ({ kind: 'ready', accountId: storyAccount, events: [] }));
export const SignedOut = example(async () => ({ kind: 'signedOut' }));
export const Unavailable = example(async () => ({ kind: 'unavailable' }));
