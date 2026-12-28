import type { ReceivedZonePage } from './receive';
import { zoneHeadline, zonePageTitle } from './zone-title';

/** Home uses the disclosed site name. Only the current page can supply a subpage heading. */
export function zoneRouteTitle(page: Pick<ReceivedZonePage, 'zone' | 'document'>, locale: string, route?: string) {
  if (route === undefined) return zonePageTitle(page.zone, '', locale);
  return zonePageTitle(page.zone, route, locale, zoneHeadline(page.document, locale)?.text);
}
