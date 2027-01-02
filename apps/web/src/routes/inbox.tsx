import { createFileRoute, useRouterState } from '@tanstack/react-router';
import { createInboxShellPort, InboxShellProvider } from '../inbox';
import { InboxPageView } from '../inbox/inbox-page';
import { setInboxResponsePolicy } from '../inbox/inbox-read';
import { DeviceAlertInbox } from '../library/wish-alerts/inbox';
import { InboxOpeningNotices } from '../openings/notices';
import { InboxAchievementNotices } from '../features/achievement-live/projections';
import { inboxContent } from '../inbox/adapters/presentation';
import { inboxPageSearch } from '../inbox/route-search';
import { m } from '../paraglide/messages.js';

const inboxShell = createInboxShellPort();

export const Route = createFileRoute('/inbox')({
  validateSearch: inboxPageSearch,
  loader: () => setInboxResponsePolicy(),
  head: () => ({ meta: [{ title: m.inbox_heading() }, { name: 'robots', content: 'noindex, nofollow' }] }),
  component: InboxRoutePage,
});

function InboxRoutePage() {
  const initialAddress = Route.useSearch();
  const historyKey = useRouterState({
    select: (state) => {
      const routeState = state.location.state as { key?: unknown; __TSR_key?: unknown };
      const key = typeof routeState.key === 'string' ? routeState.key : routeState.__TSR_key;
      return typeof key === 'string' ? key : state.location.href;
    },
  });
  return (
    <InboxShellProvider port={inboxShell}>
      <InboxPageView
        historyKey={historyKey}
        initialAddress={initialAddress}
        content={inboxContent}
        additionalNotices={(rememberOrigin) => (
          <>
            <DeviceAlertInbox />
            <InboxOpeningNotices historyKey={historyKey} rememberOrigin={() => rememberOrigin?.('openings')} />
            <InboxAchievementNotices rememberOrigin={rememberOrigin} />
          </>
        )}
      />
    </InboxShellProvider>
  );
}
