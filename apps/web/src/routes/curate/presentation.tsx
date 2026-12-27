import { cachedBrowserSession } from '../../session/browser-state';
import { requireSignedIn } from '../../session/guard';
import { pageHead } from '../../shell/head';
import { pageHeadContext } from '../../shell/head-context';
import { createFileRoute } from '@tanstack/react-router';
import { readCuration } from '../../features/pages/curate-actions';
import { CurationView } from '../../features/pages/curate-view';
import { m } from '../../paraglide/messages.js';

export const Route = createFileRoute('/curate/presentation')({
  beforeLoad: requireSignedIn,
  loader: ({ context }) => {
    const { subject, csrfToken } = cachedBrowserSession(context.queryClient);
    return readCuration({
      data: subject ? { expectedReader: subject } : undefined,
      headers: { 'X-CSRF-Token': csrfToken ?? '' },
    });
  },
  head: ({ match }) =>
    pageHead({ title: m.curation_heading(), robots: 'noindex, nofollow' }, pageHeadContext(match.pathname)),
  component: PresentationCurationPage,
});

function PresentationCurationPage() {
  const initial = Route.useLoaderData();
  return <CurationView initial={initial} />;
}
