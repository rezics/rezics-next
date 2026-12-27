import { createFileRoute } from '@tanstack/react-router';
import { prepareExposure } from '../../kernel/exposure';
import { ContinuePage, loadContinuePage } from '../../library/continue/continue-page';
import { m } from '../../paraglide/messages.js';
import { requireSignedIn } from '../../session/guard';
import { pageHead } from '../../shell/head';
import { pageHeadContext } from '../../shell/head-context';

export const Route = createFileRoute('/library/continue')({
  beforeLoad: async (context) => {
    await requireSignedIn(context);
    await prepareExposure(context.context.queryClient);
  },
  validateSearch: (search: Record<string, unknown>) => ({ ...search, cursor: search.cursor }),
  loaderDeps: ({ search }) => ({ cursor: search.cursor }),
  loader: ({ context, deps }) => loadContinuePage(context.queryClient, deps),
  head: ({ match }) =>
    pageHead({ title: m.library_continue(), robots: 'noindex, nofollow' }, pageHeadContext(match.pathname)),
  component: function ContinueRoute() {
    return <ContinuePage cursor={Route.useSearch().cursor} loaderData={Route.useLoaderData()} />;
  },
});
