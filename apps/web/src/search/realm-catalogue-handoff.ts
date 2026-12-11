import * as v from 'valibot';
import type { RealmView } from '../community/realm-community/views';
import { realmReadingSearch } from '../community/realm-reading-return';
import { locales } from '../paraglide/runtime.js';
import { parseSearch } from '../router-search';
import { subjectHref, type SubjectHrefInput } from '../subject/subject-href';
import { isSearchResourceScope } from './advanced-scope';
import { RATING_POPULATION_FIELD } from './rating-population';
import { readSearchOverlay, searchOverlayHref } from './search-overlay-address';
import { searchLoaderDeps, searchParams } from './search-params';

const origin = 'https://rezics.invalid';
const returnFragment = '#search-results';
const returnLimit = 2048;
const overlayRealmViews: ReadonlySet<unknown> = new Set<RealmView>([
  'home',
  'categories',
  'tags',
  'catalogue',
  'publications',
  'about',
]);
const homePath = new RegExp(`^/(${locales.join('|')})/?$`);
const searchPath = new RegExp(`^/(${locales.join('|')})/search$`);
const realmPath = new RegExp(
  `^/(${locales.join('|')})/realms/([0-9a-fA-F]{8}-[0-9a-fA-F]{4}-[0-9a-fA-F]{4}-[0-9a-fA-F]{4}-[0-9a-fA-F]{12})$`,
);
const addressPath = new RegExp(`^/(${locales.join('|')})/realms/by-address/[A-Za-z0-9_-]{1,64}$`);
const searchIntentKeys = new Set([
  'q',
  'syntax',
  'type',
  'cursor',
  'searchCursor',
  'kinds',
  'language',
  'condition',
  'filter',
  'sort',
  RATING_POPULATION_FIELD,
  'layout',
]);

function validShelfSearch(params: Record<string, unknown>): boolean {
  const shelf = realmReadingSearch(params);
  return (
    (params.node === undefined || params.node === shelf.node) &&
    (params.cursor === undefined || params.cursor === shelf.cursor)
  );
}

/** Keep the same bounded, same-locale Realm Search visit available from a Subject's Connections view. */
export function realmCatalogueReturnHref(value: unknown, locale?: string): string | undefined {
  if (
    typeof value !== 'string' ||
    value.length > returnLimit ||
    !value.startsWith('/') ||
    value.startsWith('//') ||
    /[\\\u0000-\u0020\u007f]/u.test(value)
  )
    return;
  try {
    const url = new URL(value, origin);
    const search = searchPath.exec(url.pathname);
    const realm = realmPath.exec(url.pathname);
    const address = addressPath.exec(url.pathname);
    const community = realm ?? address;
    const overlay = readSearchOverlay(url.hash);
    const path = overlay ? (community ?? homePath.exec(url.pathname)) : (search ?? community);
    if (
      url.origin !== origin ||
      !path ||
      (locale !== undefined && path[1] !== locale) ||
      (!overlay && url.hash !== '' && url.hash !== returnFragment)
    )
      return;
    const host = parseSearch(url.search);
    if (overlay && Object.keys(host).some((key) => !community || !['node', 'cursor', 'view'].includes(key))) return;
    if (
      host.view !== undefined &&
      (!community || (overlay ? !overlayRealmViews.has(host.view) : host.view !== 'catalogue'))
    )
      return;
    if (community && !validShelfSearch(host)) return;
    const params = overlay ? parseSearch(overlay.search) : host;
    const embedded = community && !overlay;
    for (const key of Object.keys(params)) {
      if (key === 'node' || key === 'searchCursor' || key === 'view') {
        if (!embedded) return;
      } else if (!searchIntentKeys.has(key) && !key.startsWith('f.') && !key.startsWith('r.')) return;
    }
    const parsed = v.safeParse(searchParams, params);
    if (!parsed.success) return;
    const deps = searchLoaderDeps({
      ...(parsed.output as Record<string, unknown>),
      cursor: embedded ? params.searchCursor : params.cursor,
    });
    if (deps.invalidInput || !isSearchResourceScope(deps.resourceScope) || deps.resourceScope.kind !== 'realm') return;
    if (realm && deps.resourceScope.id.toLowerCase() !== realm[2]!.toLowerCase()) return;
    const hostHref = `${url.pathname}${url.search}`;
    const href = overlay ? searchOverlayHref(hostHref, overlay.search) : `${hostHref}${returnFragment}`;
    return href.length <= returnLimit ? href : undefined;
  } catch {
    return;
  }
}

/** Add a bounded Search return to a canonical Subject destination without changing Search's query bytes. */
export function realmCatalogueSubjectHref(subject: SubjectHrefInput, locale: string, search: unknown): string {
  const href = subjectHref(subject, locale).href;
  const returnHref = realmCatalogueReturnHref(search, locale);
  if (!returnHref) return href;
  const url = new URL(href, origin);
  url.searchParams.set('via', returnHref);
  return `${url.pathname}${url.search}`;
}
