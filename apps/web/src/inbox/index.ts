/** Inbox feature entry for application shell composition. */
export { hasArrivedInboxReturn } from './inbox-return';
export type { UnreadCount } from './inbox-read';
export { UnreadBadge, UnreadBadgeView, useInboxUnreadCount } from './unread-badge';
export { InboxShellProvider, useInboxShell, createInboxShellPort, productionInboxShellPort } from './adapters/shell';
export type { InboxShellPort, InboxSessionObservation } from './ports/shell';
