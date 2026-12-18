import * as v from 'valibot';
import { searchPageHref } from '../search/search-address';
import { parseRealmView } from './realm-community/views';
import { realmReadingSearch } from './realm-reading-return';

const uuid = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;
const pageSearch = v.record(v.string(), v.unknown());

/** Search and the native shelves share an address, but retain separate continuations. */
export function realmCataloguePageSearch(value: Record<string, unknown>) {
  const search = { ...v.parse(pageSearch, value) };
  delete search.node;
  delete search.cursor;
  delete search.view;
  const view = parseRealmView(value.view);
  return { ...search, ...realmReadingSearch(value), ...(view ? { view } : {}) };
}

/** A handoff has no stored Search state, cursor, facets, sort or rating population. */
export type RealmCatalogueEntry = Readonly<{
  realmId: string;
  searchAction: string;
  filter: string;
}>;

/** Only the admitted Realm identity can supply membership. Never pass a Space as a fallback. */
export function realmCatalogueEntry(realmId: string | null | undefined, locale: string): RealmCatalogueEntry | null {
  if (!realmId || !uuid.test(realmId)) return null;
  const id = realmId.toLowerCase();
  const filter = JSON.stringify({ realm: { id } });
  return {
    realmId: id,
    searchAction: searchPageHref(locale, new URLSearchParams({ filter })),
    filter,
  };
}
