import * as v from 'valibot';
import { realmReadingSearch } from './realm-reading-return';

const uuid = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;
const pageSearch = v.record(v.string(), v.unknown());

/** Search and the native shelves share an address, but retain separate continuations. */
export function realmCataloguePageSearch(value: Record<string, unknown>) {
  const search = { ...v.parse(pageSearch, value) };
  delete search.node;
  delete search.cursor;
  return { ...search, ...realmReadingSearch(value) };
}

/** A handoff has no stored Search state, cursor, facets, sort or rating population. */
export type RealmCatalogueEntry = Readonly<{
  realmId: string;
  browseHref: string;
  action: string;
  filter: string;
}>;

/** Only the admitted Realm identity can supply membership. Never pass a Space as a fallback. */
export function realmCatalogueEntry(realmId: string | null | undefined, locale: string): RealmCatalogueEntry | null {
  if (!realmId || !uuid.test(realmId)) return null;
  const id = realmId.toLowerCase();
  const filter = JSON.stringify({ realm: { id } });
  const action = `/${encodeURIComponent(locale)}/search`;
  return {
    realmId: id,
    browseHref: `${action}?filter=${encodeURIComponent(filter)}`,
    action,
    filter,
  };
}
