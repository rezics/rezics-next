import { createFileRoute } from '@tanstack/react-router';
import * as v from 'valibot';
import { Benchmarks } from '../benchmarks/workspace';
import { preparePrivatePage } from '../kernel/client';
import { m } from '../paraglide/messages.js';
import { getLocale } from '../paraglide/runtime.js';
import { useSession } from '../session/query';
import { pageHead } from '../shell/head';
import { pageHeadContext } from '../shell/head-context';
import { AuthoringDepartureBoundary } from '../threads/authoring-departure';

const id = v.pipe(v.string(), v.uuid());
const address = v.union([
  v.strictObject({ id, releaseId: v.exactOptional(id) }),
  v.strictObject({ releaseId: id }),
  v.strictObject({ subjectId: v.exactOptional(id), publish: v.exactOptional(v.literal('1')) }),
]);

export const Route = createFileRoute('/benchmarks')({
  staticData: { publicCache: false },
  staleTime: 0,
  gcTime: 0,
  beforeLoad: () => {
    preparePrivatePage();
  },
  validateSearch: (input: unknown) => v.parse(address, input),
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
      navigationContext={({ pathname, search }) => JSON.stringify([pathname, search])}
    >
      <Benchmarks search={search} session={session} />
    </AuthoringDepartureBoundary>
  );
}
