import { parseGeoSubscriptionId } from './contract';
import { readGeoSubscriptions } from './server';

export function geoSubscriptionSearch(search: Record<string, unknown>) {
  return { area: parseGeoSubscriptionId(search.area) };
}

/** Only the initial inventory uses the current session without a previously observed account. */
export function loadGeoSubscriptionInventory() {
  return readGeoSubscriptions({ data: {} });
}
