import { createFileRoute } from '@tanstack/react-router';
import { lazy, Suspense } from 'react';
import { useDriveTransport } from '../drive/transport';
import { m } from '../paraglide/messages.js';
import { getLocale } from '../paraglide/runtime.js';
import { pageHead } from '../shell/head';
import { pageHeadContext } from '../shell/head-context';

const PublicRelease = lazy(() => import('../drive/public-release'));

export const Route = createFileRoute('/files/$linkId')({
  staticData: { publicCache: false },
  staleTime: 0,
  gcTime: 0,
  head: ({ match }) =>
    pageHead({ title: m.drive_published(), robots: 'noindex, nofollow' }, pageHeadContext(match.pathname)),
  component: FileRoute,
});

function FileRoute() {
  const { linkId } = Route.useParams();
  const call = useDriveTransport(true);
  if (!call) return <p role="status">{m.candidate_loading()}</p>;
  return (
    <Suspense fallback={<p role="status">{m.candidate_loading()}</p>}>
      <PublicRelease call={call} id={linkId} key={getLocale() + linkId} />
    </Suspense>
  );
}
