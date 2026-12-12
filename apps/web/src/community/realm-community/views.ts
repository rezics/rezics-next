import { isRealmReadingScheduleHash } from '../realm-reading-return';

export const realmViews = ['home', 'categories', 'tags', 'polls', 'catalogue', 'publications', 'about'] as const;
export type RealmView = (typeof realmViews)[number];

export function isCatalogueView(view: RealmView) {
  return view === 'catalogue' || view === 'publications' || view === 'categories';
}

export function parseRealmView(value: unknown): RealmView | undefined {
  return realmViews.find((view) => view === value);
}

/** Existing shelf and catalogue return addresses still reveal the destination they identify. */
export function realmVisit(href: string) {
  const url = new URL(href, 'https://rezics.invalid');
  const explicit = parseRealmView(url.searchParams.get('view'));
  const view = explicit ?? returnedRealmView(url);
  if (url.searchParams.has('view')) url.searchParams.delete('view');
  return { view, path: url.pathname, sourceHref: `${url.pathname}${url.search}${url.hash}` };
}

export function realmViewHref(path: string, view: RealmView): string {
  return view === 'home' ? path : `${path}?view=${view}`;
}

/** Preserve the Catalogue view when Search takes ownership of its fragment. */
export function realmCatalogueOverlayHost(href: string): string {
  const url = new URL(href, 'https://rezics.invalid');
  if (parseRealmView(url.searchParams.get('view')) || returnedRealmView(url) !== 'catalogue') return href;
  url.searchParams.set('view', 'catalogue');
  return `${url.pathname}${url.search}${url.hash}`;
}

function returnedRealmView(url: URL): RealmView {
  if (url.hash === '#realm-catalogue-works' || url.hash === '#search-results') return 'catalogue';
  if (isRealmReadingScheduleHash(url.hash)) return 'about';
  const node = url.searchParams.get('node');
  if (
    node === 'boards' ||
    node === 'characters' ||
    url.hash === '#realm-boards-heading' ||
    url.hash === '#realm-characters-heading'
  )
    return 'categories';
  if (node === 'publications' || url.hash === '#realm-published-heading') return 'publications';
  return 'home';
}
