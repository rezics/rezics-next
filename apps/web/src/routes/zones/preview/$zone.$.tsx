import { createFileRoute, notFound, useLocation } from '@tanstack/react-router';
import { getLocale } from '../../../paraglide/runtime.js';
import { SampleFrame, sampleVisit } from '../../../zones/previews/sample-page';
import { findZonePreview } from '../../../zones/previews/preview-zones';

function matchPreview(kind: string, path = '') {
  if (!import.meta.env.DEV) return undefined;
  const zone = findZonePreview(kind);
  const page = zone?.pages.get(path);
  return zone && page ? { zone, page } : undefined;
}

async function readPreviewTitle(kind: string, path: string | undefined) {
  if (!import.meta.env.DEV) throw notFound();
  const { findZonePreview } = await import('../../../zones/previews/preview-zones');
  const zone = findZonePreview(kind);
  const page = zone?.pages.get(path ?? '');
  if (!zone || !page) throw notFound();
  return page.title === zone.name ? `${zone.name} Zone sample` : `${page.title} · ${zone.name} Zone sample`;
}

export const Route = createFileRoute('/zones/preview/$zone/$')({
  loader: ({ params }) => readPreviewTitle(params.zone, params._splat),
  head: ({ loaderData }) =>
    loaderData ? { meta: [{ title: loaderData }, { name: 'robots', content: 'noindex, nofollow' }] } : {},
  component: ZoneSampleRoute,
});

function ZoneSampleRoute() {
  const { zone: kind, _splat = '' } = Route.useParams();
  const { searchStr, hash } = useLocation();
  const match = matchPreview(kind, _splat);
  if (!match) throw notFound();
  const { page, zone } = match;
  return (
    <SampleFrame
      key={kind + '/' + _splat}
      zone={zone}
      page={page}
      visit={sampleVisit(getLocale(), zone, _splat, searchStr, hash)}
    />
  );
}
