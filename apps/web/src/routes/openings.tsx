import { createFileRoute } from '@tanstack/react-router';
import * as v from 'valibot';
import { preparePrivatePage } from '../kernel/client';
import { Openings } from '../openings/workspace';
import { m } from '../paraglide/messages.js';
import { getLocale } from '../paraglide/runtime.js';
import { useSession } from '../session/query';
import { pageHead } from '../shell/head';
import { pageHeadContext } from '../shell/head-context';
import { AuthoringDepartureBoundary } from '../threads/authoring-departure';

const id = v.pipe(v.string(), v.uuid());
const address = v.union([
  v.strictObject({ view: v.exactOptional(v.literal('directory')), subjectId: v.exactOptional(id) }),
  v.strictObject({ view: v.picklist(['mine', 'hosting', 'inbox']) }),
  v.strictObject({ id }),
  v.strictObject({ id, view: v.literal('history'), roundId: v.exactOptional(id) }),
  v.strictObject({ view: v.literal('standing'), standingId: v.exactOptional(id) }),
  v.strictObject({ edit: v.literal('standing'), standingId: id }),
  v.strictObject({ edit: v.picklist(['create', 'standing']), subjectId: v.exactOptional(id) }),
  v.strictObject({ edit: v.literal('studio') }),
  v.strictObject({ id, edit: v.picklist(['revise', 'request']) }),
]);

export const Route = createFileRoute('/openings')({
  staticData: { publicCache: false },
  staleTime: 0,
  gcTime: 0,
  beforeLoad: () => {
    preparePrivatePage();
  },
  validateSearch: (input: unknown) => v.parse(address, input),
  head: ({ match }) =>
    pageHead({ title: m.opening_title(), robots: 'noindex, nofollow' }, pageHeadContext(match.pathname)),
  component: Workspace,
});

function Workspace() {
  const search = Route.useSearch();
  const session = useSession();
  return (
    <AuthoringDepartureBoundary
      key={JSON.stringify([getLocale(), session.state, session.subject, search])}
      navigationMessages={{
        title: m.opening_leave(),
        unsaved: m.opening_unsaved(),
        pending: m.opening_pending(),
      }}
      navigationContext={({ pathname, search }) => JSON.stringify([pathname, search])}
    >
      <Openings search={search} session={session} />
    </AuthoringDepartureBoundary>
  );
}
