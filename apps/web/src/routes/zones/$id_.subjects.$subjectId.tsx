import { createFileRoute } from '@tanstack/react-router';
import { getLocale } from '../../paraglide/runtime.js';
import { InitialZoneSubjectMissing } from '../../zones/selection-recovery';
import { ZoneSubjectRoute } from '../../zones/zone-shell';
import { readZoneSubjectRoute, zoneSubjectHead } from '../../zones/zone-subject-route-data';

export const Route = createFileRoute('/zones/$id_/subjects/$subjectId')({
  staticData: { sessionReread: true },
  codeSplitGroupings: [['component'], ['pendingComponent'], ['errorComponent'], ['notFoundComponent']],
  preload: false,
  shouldReload: true,
  loader: {
    staleReloadMode: 'blocking',
    handler: ({ params, context, location }) =>
      readZoneSubjectRoute({
        id: params.id,
        search: location.searchStr,
        subjectId: params.subjectId,
        locale: getLocale(),
        credentialMode: context.credentialMode,
      }),
  },
  notFoundComponent: MissingZoneSubject,
  head: ({ loaderData }) => zoneSubjectHead(loaderData),
  component: ZoneSubjectOverviewRoute,
});

function MissingZoneSubject({ data }: { data?: unknown }) {
  const { id } = Route.useParams();
  return <InitialZoneSubjectMissing id={id} data={data} />;
}

function ZoneSubjectOverviewRoute() {
  const { id, subjectId } = Route.useParams();
  const data = Route.useLoaderData();
  const { credentialMode } = Route.useRouteContext();
  return (
    <ZoneSubjectRoute
      data={data}
      id={id}
      subjectId={subjectId}
      locale={getLocale()}
      credentialMode={credentialMode}
      view="overview"
    />
  );
}
