import { m } from '../paraglide/messages.js';

export const assetPageLabels = new Map<string, typeof m.zone_home>([
  ['asset-versions', m.zone_asset_versions],
  ['my-assets', m.zone_my_assets],
  ['packages/releases', m.zone_asset_releases],
  ['packages', m.zone_asset_packages],
]);

const pageLabels = new Map<string, typeof m.zone_home>([
  ['releases', m.subject_releases],
  ['timeline', m.event_title],
  ['collection', m.library_collection_identity],
  ['publication', m.event_publication],
]);

export function zoneRouteHeading(route: string, locale: string): string {
  if (!route) return m.zone_home();
  const name = pageLabels.get(route) ?? assetPageLabels.get(route);
  if (name) return name({}, { locale: locale as never });
  const segment = route.split('/').at(-1) ?? route;
  return segment.replaceAll('-', ' ').replace(/\b\p{L}/gu, (letter) => letter.toLocaleUpperCase(locale));
}
