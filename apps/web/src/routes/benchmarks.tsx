import { createFileRoute } from '@tanstack/react-router';
import { benchmarkSearch } from '../benchmarks/address';
import { Benchmarks } from '../benchmarks/workspace';
import { preparePrivatePage } from '../kernel/client';
import { m } from '../paraglide/messages.js';
import { getLocale } from '../paraglide/runtime.js';
import { useSession } from '../session/query';
import { pageHead } from '../shell/head';
import { pageHeadContext } from '../shell/head-context';
import { AuthoringDepartureBoundary } from '../threads/authoring-departure';

export const Route = createFileRoute('/benchmarks')({
  staticData: { publicCache: false },
  staleTime: 0,
  gcTime: 0,
  beforeLoad: () => {
    preparePrivatePage();
  },
  validateSearch: benchmarkSearch,
  head: ({ match }) =>
    pageHead({ title: m.benchmark_title(), robots: 'noindex, nofollow' }, pageHeadContext(match.pathname)),
  component: Workspace,
});

function Workspace() {
  const search = Route.useSearch();
  const session = useSession();
  return (
    <AuthoringDepartureBoundary
      key={JSON.stringify([getLocale(), session.state, session.subject, search])}
      navigationMessages={{
        title: m.benchmark_leave_title(),
        unsaved: m.benchmark_leave_unsaved(),
        pending: m.benchmark_leave_pending(),
      }}
      navigationContext={({ pathname, search }) => JSON.stringify([pathname, search])}
    >
      <Benchmarks search={search} session={session} />
    </AuthoringDepartureBoundary>
  );
}
