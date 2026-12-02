import { createFileRoute, useRouter } from '@tanstack/react-router';
import { spatialAnnotationSearch, type SpatialAnnotationsLoad } from '../geo/spatial-model';
import { readSpatialAnnotations } from '../geo/spatial-read';
import { SpatialAnnotationsView } from '../geo/spatial-view';
import { m } from '../paraglide/messages.js';
import { requireSignedIn } from '../session/guard';
import { useSession } from '../session/query';
import { pageHead } from '../shell/head';
import { pageHeadContext } from '../shell/head-context';

export const Route = createFileRoute('/geo_/annotations')({
  beforeLoad: requireSignedIn,
  staticData: { sessionReread: true, publicCache: false },
  validateSearch: spatialAnnotationSearch,
  loaderDeps: ({ search }) => search,
  loader: ({ deps, preload, abortController }) =>
    preload ? { kind: 'loading' as const } : readSpatialAnnotations({ data: deps, signal: abortController.signal }),
  headers: () => ({ 'cache-control': 'private, no-store', 'x-robots-tag': 'noindex, nofollow' }),
  staleTime: 0,
  gcTime: 0,
  shouldReload: true,
  pendingMs: 0,
  head: ({ match }) =>
    pageHead({ title: m.geo_annotations_title(), robots: 'noindex, nofollow' }, pageHeadContext(match.pathname)),
  component: SpatialAnnotationsRoute,
  pendingComponent: SpatialAnnotationsPending,
  errorComponent: SpatialAnnotationsError,
});

function SpatialAnnotationsPage({ load }: { load: SpatialAnnotationsLoad }) {
  const search = Route.useSearch();
  const navigate = Route.useNavigate();
  const router = useRouter();
  return (
    <SpatialAnnotationsView
      load={load}
      search={search}
      onSearch={(next) => void navigate({ search: next })}
      retry={() => void router.invalidate()}
    />
  );
}

function SpatialAnnotationsRoute() {
  const load = Route.useLoaderData();
  const session = useSession();
  if (load.kind === 'ready') {
    if (session.state === 'unknown') return <SpatialAnnotationsPending />;
    if (session.state !== 'signed-in' || session.subject !== load.viewer || session.csrfToken !== load.csrfToken)
      return <SpatialAnnotationsError />;
  }
  return <SpatialAnnotationsPage load={load} />;
}

function SpatialAnnotationsPending() {
  return <SpatialAnnotationsPage load={{ kind: 'loading' }} />;
}

function SpatialAnnotationsError() {
  return <SpatialAnnotationsPage load={{ kind: 'unavailable' }} />;
}
