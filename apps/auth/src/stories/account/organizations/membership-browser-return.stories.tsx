import { RosterEntry } from './membership.fixture';

export default {
  title: 'Account/Organizations/Membership Browser Return',
  id: 'pages-account-membership-browser-return',
};

export const Unsent = {
  render: () => <RosterEntry role="owner" history={['unsent']} scenario="empty" />,
};
export const Unknown = {
  render: () => <RosterEntry role="owner" history={['unresolved']} scenario="offline" />,
};
export const Acknowledged = {
  render: () => <RosterEntry role="owner" history={['acknowledged']} />,
};
export const UnknownThenAcknowledged = {
  render: () => <RosterEntry role="owner" history={['unresolved', 'acknowledged']} />,
};
export const Refused = {
  render: () => <RosterEntry role="owner" history={['refused']} scenario="denied" />,
};
export const UnknownThenUnsent = {
  render: () => <RosterEntry role="owner" history={['unresolved', 'unsent']} scenario="empty" />,
};
