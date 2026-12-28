import { getRouteApi, notFound, useLocation } from '@tanstack/react-router';
import { getLocale } from '../../paraglide/runtime.js';
import { findZonePreview } from './preview-zones';
import { SampleFrame, sampleVisit } from './sample-page';

const Route = getRouteApi('/zones/preview/$zone/$');

function matchPreview(kind: string, path = '') {
  const zone = findZonePreview(kind);
  const page = zone?.pages.get(path);
  if (!zone || !page) throw notFound();
  return { zone, page };
}

export function readPreviewTitle(kind: string, path: string | undefined) {
  const { zone, page } = matchPreview(kind, path);
  return page.title === zone.name ? `${zone.name} Zone sample` : `${page.title} · ${zone.name} Zone sample`;
}

export default function ZoneSampleRoute() {
  const { zone: kind, _splat = '' } = Route.useParams();
  const { searchStr, hash } = useLocation();
  const { page, zone } = matchPreview(kind, _splat);
  return (
    <SampleFrame
      key={kind + '/' + _splat}
      zone={zone}
      page={page}
      visit={sampleVisit(getLocale(), zone, _splat, searchStr, hash)}
    />
  );
}
