import { createFileRoute } from '@tanstack/react-router';
import * as v from 'valibot';
import { readSelection } from '../benchmarks/selection';
import { Benchmarks } from '../benchmarks/workspace';
import { preparePrivatePage } from '../kernel/client';
import { m } from '../paraglide/messages.js';
import { getLocale } from '../paraglide/runtime.js';
import { useSession } from '../session/query';
import { pageHead } from '../shell/head';
import { pageHeadContext } from '../shell/head-context';
import { AuthoringDepartureBoundary } from '../threads/authoring-departure';

const id = v.pipe(v.string(), v.uuid());
const reports = v.literal('reports');
const address = v.union([
  v.strictObject({ view: reports, sheet: v.literal('1') }),
  v.strictObject({ view: reports, id, against: v.exactOptional(id), releaseA: id, releaseB: id }),
  v.strictObject({ view: reports, id, against: id }),
  v.strictObject({ view: reports, id, scoreFor: v.exactOptional(id) }),
  v.strictObject({ view: reports, subjectId: v.exactOptional(id), baseline: v.exactOptional(id) }),
  v.strictObject({ view: reports, releaseId: id }),
  v.strictObject({
    view: reports,
    publish: v.literal('1'),
    subjectId: v.exactOptional(id),
    releaseId: v.exactOptional(id),
  }),
  v.strictObject({
    compare: v.pipe(
      v.string(),
      v.check((value) => readSelection(value).length > 0),
    ),
  }),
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
