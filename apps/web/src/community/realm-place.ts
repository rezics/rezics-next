import { m } from '../paraglide/messages.js';
import type { Locale } from '../paraglide/runtime.js';

/** A label for comparison only. Links and publication commands always use the Realm ID. */
export function realmReference(id: string, address?: string | null, locale?: Locale): string {
  return address ? `r/${address}` : m.realm_place_id({ id }, locale ? { locale } : undefined);
}
