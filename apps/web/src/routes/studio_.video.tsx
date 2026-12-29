import { useQueryClient } from '@tanstack/react-query';
import { createFileRoute } from '@tanstack/react-router';
import { lazy, Suspense, useSyncExternalStore } from 'react';
import * as v from 'valibot';
import { routedIdSchema } from '../kernel/routed-id';
import { m } from '../paraglide/messages.js';
import { getLocale } from '../paraglide/runtime.js';
import { readerSessionSource } from '../reader/lifetime/index';
import { requireSignedIn } from '../session/guard';
import { useSession } from '../session/query';
import { pageHead } from '../shell/head';
import { pageHeadContext } from '../shell/head-context';
import { videos } from '../studio/video/title';
import { StudioMessage, StudioPreparing } from '../studio/visit-state';

const VideoVisit = lazy(() => import('../studio/video/visit'));
const id = routedIdSchema();
const address = v.pipe(
  v.strictObject({
    queue: v.exactOptional(v.picklist(['mine', 'review', 'managed'])),
    submissionId: v.exactOptional(id),
    subjectId: v.exactOptional(id),
    create: v.exactOptional(v.literal('1')),
  }),
  v.check((value) => !value.submissionId || (!value.subjectId && !value.create)),
);

export const Route = createFileRoute('/studio_/video')({
  beforeLoad: requireSignedIn,
  staticData: { publicCache: false },
  staleTime: 0,
  gcTime: 0,
  validateSearch: (input: unknown) => v.parse(address, input),
  head: ({ match }) =>
    pageHead({ title: videos[getLocale()], robots: 'noindex, nofollow' }, pageHeadContext(match.pathname)),
  component: VideoRoute,
});

function VideoRoute() {
  const search = Route.useSearch();
  const navigate = Route.useNavigate();
  const session = useSession();
  const locale = getLocale();
  const source = readerSessionSource(useQueryClient());
  const epoch = useSyncExternalStore(source.subscribe, source.snapshot, source.serverSnapshot);
  if (session.state === 'unknown') return <StudioPreparing />;
  if (session.state !== 'signed-in' || !session.subject || !session.csrfToken)
    return <StudioMessage message={m.studio_authorization_changed({}, { locale })} />;
  return (
    <Suspense fallback={<StudioPreparing />}>
      <VideoVisit
        key={JSON.stringify([locale, session.subject, epoch])}
        accountId={session.subject}
        locale={locale}
        address={search}
        go={(search, replace) => void navigate({ search, replace: !!replace })}
        current={() => source.snapshot() === epoch && source.read()?.subject === session.subject}
      />
    </Suspense>
  );
}
