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

export const Route = createFileRoute('/zones/preview/$zone/$')({
  beforeLoad: ({ params }) => {
    if (!matchPreview(params.zone, params._splat)) throw notFound();
  },
  head: ({ params }) => {
    const match = matchPreview(params.zone, params._splat);
    if (!match) return {};
    const { zone, page } = match;
    const title = page.title === zone.name ? `${zone.name} Zone sample` : `${page.title} · ${zone.name} Zone sample`;
    return { meta: [{ title }, { name: 'robots', content: 'noindex, nofollow' }] };
  },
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
