import { reviewRequest } from '../../accounts/resource-access/request';
import { createFileRoute } from '@tanstack/react-router';
import { readResourceAccess } from '../../accounts/resource-access/actions';
import { routedId } from '../../accounts/resource-access/data';
import { SessionAccessPage } from '../../accounts/resource-access/session-page';
import { m } from '../../paraglide/messages.js';
import { requireSignedIn } from '../../session/guard';
import { pageHead } from '../../shell/head';
import { pageHeadContext } from '../../shell/head-context';
import { postCommandSessionSource } from '../../threads/post-command-lifetime';

export const Route = createFileRoute('/access/$resourceId')({
  staticData: { publicCache: false },
  beforeLoad: requireSignedIn,
  gcTime: 0,
  validateSearch: (search: Record<string, unknown>): { from?: string } =>
    typeof search.from === 'string' && search.from.length <= 32768 ? { from: search.from } : {},
  loader: async ({ params, abortController, context }) => {
    const source = postCommandSessionSource(context.queryClient);
    const revision = source.snapshot();
    const initial = routedId(params.resourceId)
      ? await reviewRequest(
          (signal) => readResourceAccess({ data: { resourceId: params.resourceId }, signal }),
          abortController.signal,
        )
      : { status: 'denied' as const };
    const session = source.read();
    if (
      source.snapshot() !== revision ||
      session?.state !== 'signed-in' ||
      (initial.status === 'ready' && initial.page.authority.accountId !== session.subject)
    )
      return { initial: { status: 'denied' as const }, revision };
    return { initial, revision };
  },
  head: ({ match }) =>
    pageHead({ title: m.access_heading(), robots: 'noindex, nofollow' }, pageHeadContext(match.pathname)),
  component: AccessRoute,
});

function AccessRoute() {
  const loaded = Route.useLoaderData();
  const { from } = Route.useSearch();
  const { resourceId } = Route.useParams();
  return <SessionAccessPage resourceId={resourceId} loaded={loaded} from={from} />;
}
