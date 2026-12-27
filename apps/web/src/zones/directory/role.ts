import { UI_LOCALES, type ZoneLanguage } from '@rezics/composition';
import type { RealmDiscoverySort } from '../../community/realm-discovery';
import { validZoneCursor, zonePageSearch, type ZonePageSearch } from '../visit';

export type DirectoryZoneRole = 'zones' | 'realms';

export function validDirectoryCursor(value: unknown): value is string {
  return validZoneCursor(value) && value.length <= 4096;
}

export function validDirectoryLanguage(value: unknown): value is ZoneLanguage {
  return UI_LOCALES.some((language) => language === value);
}

export type ZoneDirectorySearch = { cursor?: string; primaryLanguage?: ZoneLanguage };

export function zoneDirectorySearch(value: unknown): ZoneDirectorySearch {
  if (value === null || typeof value !== 'object' || Array.isArray(value)) return {};
  if (Object.keys(value).some((key) => key !== 'cursor' && key !== 'primaryLanguage')) return {};
  const { cursor, primaryLanguage } = value as Record<string, unknown>;
  return {
    ...(validDirectoryCursor(cursor) ? { cursor } : {}),
    ...(validDirectoryLanguage(primaryLanguage) ? { primaryLanguage } : {}),
  };
}

type CatalogueView = { view?: 'all' };

/** The full catalogue is a presentation choice. Never send it to a native listing read. */
export function zoneBrowseSearch({ view, ...query }: Record<string, unknown>): ZoneDirectorySearch & CatalogueView {
  const listing = zoneDirectorySearch(query);
  return view === 'all' && !listing.cursor && !listing.primaryLanguage ? { view } : listing;
}

export function realmBrowseSearch(search: Record<string, unknown>): CatalogueView & {
  sort?: Exclude<RealmDiscoverySort, 'all'>;
} {
  const { sort, view } = search;
  if (sort === 'popular' || sort === 'trending') return { sort };
  return view === 'all' ? { view } : {};
}

export type DirectoryZoneSearch = ZonePageSearch &
  CatalogueView & {
    directoryCursor?: string;
    primaryLanguage?: ZoneLanguage;
    sort?: Exclude<RealmDiscoverySort, 'all'>;
  };

/** Listing cursors belong to the directory endpoint. The composition read retains its own cursor. */
export function directoryZoneSearch(search: Record<string, unknown>): DirectoryZoneSearch {
  const { directoryCursor, primaryLanguage, sort, view, ...zoneSearch } = search;
  return {
    ...zonePageSearch(zoneSearch),
    ...(validDirectoryCursor(directoryCursor) ? { directoryCursor } : {}),
    ...(validDirectoryLanguage(primaryLanguage) ? { primaryLanguage } : {}),
    ...realmBrowseSearch({ sort, view }),
  };
}
