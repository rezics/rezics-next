import type { CompositionDocument } from '@rezics/composition';
import { useMemo, type ReactNode } from 'react';
import { zoneAppearanceAttributes, zonePageDocument, type ZonePublic } from './appearance';

export function ZonePageSurface({
  zone,
  document,
  children,
}: {
  zone: ZonePublic;
  document: CompositionDocument;
  children: (document: CompositionDocument) => ReactNode;
}) {
  const merged = useMemo(() => zonePageDocument(zone.appearance, document), [zone.appearance, document]);
  return (
    <div data-zone-page {...zoneAppearanceAttributes(zone.appearance, document)}>
      {children(merged)}
    </div>
  );
}
