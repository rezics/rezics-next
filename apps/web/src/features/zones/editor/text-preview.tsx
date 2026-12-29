import type { CompositionDocument } from '@rezics/composition';
import { RoutePage, type RoutePageData } from '../../pages/route';
import { subjectPageMessages } from '../../pages/route-support';
import type { ZonePublic } from '../../../zones/appearance';
import { isZoneProse, ZoneProse } from '../../../zones/zone-prose';
import { ZonePageSurface } from '../../../zones/zone-page-surface';
import { zonePageTitle } from '../../../zones/zone-title';

/** Render only local text blocks. Pages with source reads require an independent saved preview. */
export default function TextPreview({
  zone,
  document,
  locale,
  route,
}: {
  zone: ZonePublic;
  document: CompositionDocument;
  locale: string;
  route: string;
}) {
  return (
    <ZonePageSurface zone={zone} document={document}>
      {(content) => (
        <RoutePage
          root={isZoneProse(document) ? ZoneProse : undefined}
          page={{
            route,
            document: content as RoutePageData['document'],
            reads: {},
            profile: '',
            template: { scope: 'route', key: route },
          }}
          locale={locale}
          heading={zonePageTitle(zone, route, locale)}
          messages={subjectPageMessages(locale)}
          renderJsonLd={false}
        />
      )}
    </ZonePageSurface>
  );
}
