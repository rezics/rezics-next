import '#dev-route-styles/books/reader/display-settings.css';
import '#dev-route-styles/threads/post-reading.css';
import { createFileRoute } from '@tanstack/react-router';
import { getLocale } from '../../paraglide/runtime.js';
import { ZoneSubjectRoute } from '../../zones/zone-shell';
import { readZoneSubjectRoute } from '../../zones/zone-subject-route-data';

export const Route = createFileRoute('/zones/$id_/subjects/$subjectId')({
  staticData: { sessionReread: true },
  loader: ({ params, context }) =>
    readZoneSubjectRoute({
      id: params.id,
      subjectId: params.subjectId,
      locale: getLocale(),
      credentialMode: context.credentialMode,
    }),
  head: async ({ loaderData }) => (await import('../../zones/zone-subject-route-data')).zoneSubjectHead(loaderData),
  component: ZoneSubjectOverviewRoute,
});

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
