import { createFileRoute } from '@tanstack/react-router';
import { checkInSpaceId } from '../features/check-in/address';
import { CheckInCurrent } from '../features/check-in/current';
import { preparePrivatePage } from '../kernel/client';
import { m } from '../paraglide/messages.js';
import { requireSignedIn } from '../session/guard';
import { pageHead } from '../shell/head';
import { pageHeadContext } from '../shell/head-context';

export const Route = createFileRoute('/check-in')({
  validateSearch: (search: Record<string, unknown>): { space?: string } => {
    const space = checkInSpaceId(search.space);
    return space ? { space } : {};
  },
  beforeLoad: async (context) => {
    preparePrivatePage();
    await requireSignedIn(context);
  },
  head: ({ match }) =>
    pageHead({ title: m.checkin_title(), robots: 'noindex, nofollow' }, pageHeadContext(match.pathname)),
  component: CheckInRoute,
});

function CheckInRoute() {
  return <CheckInCurrent preselectedSpaceId={Route.useSearch().space} />;
}
