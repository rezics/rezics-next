import { useQueryClient } from '@tanstack/react-query';
import { createFileRoute } from '@tanstack/react-router';
import { lazy, Suspense, useSyncExternalStore } from 'react';
import * as v from 'valibot';
import { useDriveTransport } from '../drive/transport';
import { m } from '../paraglide/messages.js';
import { getLocale } from '../paraglide/runtime.js';
import { readerSessionSource } from '../reader/lifetime/index';
import { requireSignedIn } from '../session/guard';
import { useSession } from '../session/query';
import { pageHead } from '../shell/head';
import { pageHeadContext } from '../shell/head-context';

const Workspace = lazy(() => import('../drive/workspace'));
const id = v.pipe(v.string(), v.regex(/^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/));
const address = v.strictObject({
  view: v.exactOptional(
    v.picklist(['files', 'trash', 'uploads', 'storage', 'sent', 'received', 'published', 'review', 'traffic']),
  ),
  folder: v.exactOptional(id),
  item: v.exactOptional(id),
  link: v.exactOptional(id),
});
export type Address = v.InferOutput<typeof address>;

export const Route = createFileRoute('/drive')({
  beforeLoad: requireSignedIn,
  staticData: { publicCache: false, readingWindowSearch: /^(item|folder|view|link)$/ },
  staleTime: 0,
  gcTime: 0,
  validateSearch: (input: unknown) => v.parse(address, input),
  head: ({ match }) =>
    pageHead({ title: m.drive_title(), robots: 'noindex, nofollow' }, pageHeadContext(match.pathname)),
  component: DriveRoute,
});

function DriveRoute() {
  const address = Route.useSearch();
  const navigate = Route.useNavigate();
  const session = useSession();
  const source = readerSessionSource(useQueryClient());
  const epoch = useSyncExternalStore(source.subscribe, source.snapshot, source.serverSnapshot);
  const call = useDriveTransport(false);
  if (session.state === 'unknown') return <p role="status">{m.candidate_loading()}</p>;
  if (!call || !session.subject || session.state !== 'signed-in') return <p role="alert">{m.drive_unavailable()}</p>;
  return (
    <Suspense fallback={<p role="status">{m.candidate_loading()}</p>}>
      <Workspace
        key={JSON.stringify([getLocale(), session.subject, epoch])}
        call={call}
        address={address}
        go={(search) => void navigate({ search })}
      />
    </Suspense>
  );
}
