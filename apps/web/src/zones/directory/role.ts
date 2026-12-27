import { UI_LOCALES, type ZoneLanguage } from '@rezics/composition';
import type { RealmDiscoverySort } from '../../community/realm-discovery';
import type { ZonePageRequest } from '../appearance';
import type { ReceivedZonePage } from '../receive';
import { isZoneSubjectId } from '../destinations';
import { validZoneCursor, zonePageSearch, type ZonePageSearch } from '../visit';

export type BooksZone = { kind: 'builtin' } | { kind: 'zone'; id: string } | { kind: 'unavailable' };

export type DirectoryZoneRole = 'zones' | 'realms';
export type DirectoryZoneEnvironment = {
  BOOKS_ZONE_ID?: unknown;
  CATALOGUE_ZONE_ID?: unknown;
  ZONES_DIRECTORY_ZONE_ID?: unknown;
  REALMS_DIRECTORY_ZONE_ID?: unknown;
};

function configuredZoneId(value: unknown): string | undefined {
  if (typeof value !== 'string' || value.length !== 36) return;
  const id = value.toLowerCase();
  return isZoneSubjectId(id) ? id : undefined;
}

export function configuredDirectoryZoneId(
  environment: DirectoryZoneEnvironment,
  role: DirectoryZoneRole | 'catalogue' | 'books',
): string | undefined {
  const zones = configuredZoneId(environment.ZONES_DIRECTORY_ZONE_ID);
  const realms = configuredZoneId(environment.REALMS_DIRECTORY_ZONE_ID);
  const catalogue = configuredZoneId(environment.CATALOGUE_ZONE_ID);
  const books = configuredZoneId(environment.BOOKS_ZONE_ID);
  const roles = { zones, realms, catalogue, books };
  const id = roles[role];
  if (id && Object.values(roles).filter((value) => value === id).length === 1) return id;
}

/** The deployment binds a role to an exact native identity. The current Zone home read admits its use. */
export function admittedDirectoryZoneRole(
  environment: DirectoryZoneEnvironment,
  input: { id: string; target: ZonePageRequest['target'] },
  page: ReceivedZonePage,
): DirectoryZoneRole | 'catalogue' | 'books' | undefined {
  if (
    !('route' in input.target) ||
    input.target.route !== '' ||
    page.zone.id !== input.id ||
    page.zone.visibility !== 'public' ||
    page.template.scope !== 'route' ||
    page.template.key !== '' ||
    !page.zone.navigation.some(({ route }) => route === '')
  )
    return;
  if (input.id === configuredDirectoryZoneId(environment, 'books')) return 'books';
  if (input.id === configuredDirectoryZoneId(environment, 'catalogue')) return 'catalogue';
  if (input.id === configuredDirectoryZoneId(environment, 'zones')) return 'zones';
  if (input.id === configuredDirectoryZoneId(environment, 'realms')) return 'realms';
}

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
