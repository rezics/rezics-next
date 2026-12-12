import { isView } from '@rezics/composition';
import { createFileRoute, notFound } from '@tanstack/react-router';
import { getLocale } from '../../paraglide/runtime.js';
import { InitialZoneSubjectMissing } from '../../zones/selection-recovery';
import { ZoneSubjectRoute } from '../../zones/zone-shell';
import { readZoneSubjectRoute, zoneSubjectHead } from '../../zones/zone-subject-route-data';

export const Route = createFileRoute('/zones/$id_/subjects/$subjectId_/$view')({
  staticData: { sessionReread: true },
  codeSplitGroupings: [['component'], ['pendingComponent'], ['errorComponent'], ['notFoundComponent']],
  preload: false,
  shouldReload: true,
  loader: {
    staleReloadMode: 'blocking',
    handler: ({ params, context, location }) => {
      if (!isView(params.view) || params.view === 'overview') throw notFound();
      return readZoneSubjectRoute({
        id: params.id,
        search: location.searchStr,
        subjectId: params.subjectId,
        locale: getLocale(),
        credentialMode: context.credentialMode,
        view: params.view,
      });
    },
  },
  notFoundComponent: MissingZoneSubject,
  head: ({ loaderData }) => zoneSubjectHead(loaderData, loaderData?.view),
  component: ZoneSubjectViewRoute,
});

function MissingZoneSubject({ data }: { data?: unknown }) {
  const { id } = Route.useParams();
  return <InitialZoneSubjectMissing id={id} data={data} />;
}

function ZoneSubjectViewRoute() {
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
      view={data.view}
    />
  );
}
