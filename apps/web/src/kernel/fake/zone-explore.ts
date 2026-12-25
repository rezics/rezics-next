import { zonePageIndex } from '@rezics/composition';
import type { ZonePageResponse } from '../../zones/appearance';
import { exploreZoneConfiguration } from '../../zones/examples/explore';

export const exploreZonePreviewId = '0193c901-0000-7000-8000-000000000001';
export const exploreZonePreviewPath = '/zones/' + exploreZonePreviewId;
const configuration = exploreZoneConfiguration();

/** Only the Storybook/development fake transport binds this ID. An installed Zone has its own native ID. */
export function readExploreZonePreview(route: string): ZonePageResponse | undefined {
  const selected = configuration.pages[zonePageIndex(configuration.pages, route)];
  if (!selected) return;
  return {
    profile: 'sha256:explore-zone-preview',
    document: selected.document,
    template: { scope: 'route', key: selected.route },
    ...(selected.route === route ? {} : { alias: route }),
    reads: {},
    zone: {
      id: exploreZonePreviewId,
      revision: '1',
      labels: configuration.labels,
      primaryLanguage: configuration.primaryLanguage ?? null,
      visibility: 'public',
      appearance: {},
      navigation: configuration.pages.map(({ route }) => ({ route })),
    },
  };
}
