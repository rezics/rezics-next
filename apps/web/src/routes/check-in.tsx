import { createFileRoute, useRouterState } from '@tanstack/react-router';
import { checkInRealmId, checkInSearch } from '../features/check-in/scope-address';
import { CheckInCurrent } from '../features/check-in/current';
import { preparePrivatePage } from '../kernel/client';
import { m } from '../paraglide/messages.js';
import { requireSignedIn } from '../session/guard';
import { pageHead } from '../shell/head';
import { pageHeadContext } from '../shell/head-context';

export const Route = createFileRoute('/check-in')({
  // Keep the picker and the independent Global draft mounted across Realm selections.
  staticData: { publicCache: false, readingWindowSearch: /^realm$/ },
  validateSearch: checkInSearch,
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
  const realm = Route.useSearch().realm;
  const changingRealm = useRouterState({
    select: (state) => state.isLoading && checkInRealmId(state.location.search.realm) !== realm,
  });
  return (
    <CheckInCurrent
      preselectedRealmId={realm}
      changingRealm={changingRealm}
      onSelectRealm={(realm) => void navigate({ search: realm ? { realm } : {}, replace: true, resetScroll: false })}
    />
  );
}
