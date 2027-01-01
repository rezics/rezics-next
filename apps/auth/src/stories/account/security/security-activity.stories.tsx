import type { ActivitySource } from '../../../activity-read';
import { storyAccount } from '../../support/auth-story';
import { appDecorator } from '../connected-applications/app-journey';
import { ActivityExample } from './activity-example';

export default {
  title: 'Account/Security/Recent Security Activity',
  id: 'pages-account-security-activity',
  parameters: { docs: { story: { inline: false } } },
};

function example(source: ActivitySource) {
  return { render: () => <ActivityExample source={source} /> };
}

export const SeveralDays = {
  decorators: [appDecorator('/activity')],
  render: () => <ActivityExample />,
};
export const Empty = example(async () => ({
  kind: 'ready',
  viewer: 'a'.repeat(43),
  accountId: storyAccount,
  events: [],
  revision: null,
  unreviewed: false,
}));
export const SignedOut = example(async () => ({ kind: 'signedOut' }));
export const Unavailable = example(async () => ({ kind: 'unavailable' }));
export const Restricted = example(async () => ({ kind: 'denied' }));

// In America/New_York both events read 01:30, an hour apart.
export const ClockChange = example(async () => ({
  kind: 'ready',
  viewer: 'a'.repeat(43),
  accountId: 'example-account-' + 'x'.repeat(100),
  revision: 'a9ee8240-dfa8-4d41-869b-cb7748bc6159',
  unreviewed: true,
  events: [
    { kind: 'password_changed', at: '2026-11-01T06:30:00.000Z' },
    { kind: 'sign_in', at: '2026-11-01T05:30:00.000Z' },
  ],
}));
