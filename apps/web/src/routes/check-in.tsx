import { createFileRoute } from '@tanstack/react-router';
import { checkInRealmId } from '../features/check-in/address';
import { CheckInCurrent } from '../features/check-in/current';
import { preparePrivatePage } from '../kernel/client';
import { m } from '../paraglide/messages.js';
import { requireSignedIn } from '../session/guard';
import { pageHead } from '../shell/head';
import { pageHeadContext } from '../shell/head-context';

export const Route = createFileRoute('/check-in')({
  validateSearch: (search: Record<string, unknown>): { realm?: string } => {
    const realm = checkInRealmId(search.realm);
    return realm ? { realm } : {};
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
  const navigate = Route.useNavigate();
  return (
    <CheckInCurrent
      preselectedRealmId={Route.useSearch().realm}
      onSelectRealm={(realm) => void navigate({ search: realm ? { realm } : {}, replace: true, resetScroll: false })}
    />
  );
}
