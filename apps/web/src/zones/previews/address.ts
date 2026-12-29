import type { SampleZone } from './sample-page';

export type SampleVisit = {
  detailPath?: (id: string) => string;
  locale: string;
  path: string;
  homeQuery: URLSearchParams;
  homeAnchor?: string;
  query: URLSearchParams;
  anchor: string;
  href: (path?: string, search?: URLSearchParams, anchor?: string) => string;
  zoneHref: (slug: string, path?: string, search?: URLSearchParams, anchor?: string) => string;
};

export type SampleDestination = {
  label: string;
  path: string;
  search?: Readonly<Record<string, string>>;
  zone?: string;
};

type HomeTabs = { tabs: readonly { id: string }[] };
type PreviewAddress = Pick<SampleZone, 'slug' | 'detailPath'> & { home: HomeTabs & { collection?: HomeTabs } };

export function previewAddress(locale: string): SampleVisit['zoneHref'] {
  return (slug, target = '', query, destinationAnchor) => {
    const root = `/${encodeURIComponent(locale)}/zones/preview/${encodeURIComponent(slug)}`;
    const suffix = target ? `/${target.split('/').map(encodeURIComponent).join('/')}` : '';
    const params = query?.toString();
    return `${root}${suffix}${params ? `?${params}` : ''}${destinationAnchor ? `#${encodeURIComponent(destinationAnchor)}` : ''}`;
  };
}

export function sampleVisit(
  locale: string,
  zone: PreviewAddress,
  path: string,
  search: string,
  anchor = '',
): SampleVisit {
  const zoneHref = previewAddress(locale);
  const query = new URLSearchParams(search);
  const homeQuery = new URLSearchParams();
  const carry = (key: string, choices: readonly { id: string }[]) => {
    const value = query.get(key);
    if (value && choices.some(({ id }) => id === value)) homeQuery.set(key, value);
  };
  carry('tab', zone.home.tabs);
  if (zone.home.collection) carry('collection', zone.home.collection.tabs);
  if (zone.slug === 'books') {
    carry('serial', [{ id: 'chapters' }]);
    carry('completed', [{ id: 'top-rated' }, { id: 'popular-completed' }]);
  }
  if (zone.slug === 'software') {
    for (const key of ['tabPage', 'collectionPage']) {
      const page = query.get(key);
      if (page && /^[1-9][0-9]{0,4}$/.test(page)) homeQuery.set(key, page);
    }
  }
  const [origin, duplicate] = query.getAll('shelf');
  const homeAnchor =
    origin && duplicate === undefined && /^entry-section-[a-z0-9-]{1,120}$/.test(origin) ? origin : undefined;
  return {
    locale,
    ...(zone.detailPath ? { detailPath: zone.detailPath } : {}),
    path,
    query,
    homeQuery,
    ...(homeAnchor ? { homeAnchor } : {}),
    anchor,
    href: (target, query, destinationAnchor) => zoneHref(zone.slug, target, query, destinationAnchor),
    zoneHref,
  };
}

export function sampleDestinationHref(visit: SampleVisit, { path, search, zone }: SampleDestination) {
  if (zone) return visit.zoneHref(zone, path, new URLSearchParams(search));
  const query = new URLSearchParams(visit.homeQuery);
  for (const [key, value] of Object.entries(search ?? {})) query.set(key, value);
  return visit.href(path, query);
}

/** Keep the issuing shelf on local visits. Cross-Zone links start in the destination's own scope. */
export function shelfDestinationHref(visit: SampleVisit, destination: SampleDestination, anchor: string) {
  if (destination.zone) return sampleDestinationHref(visit, destination);
  const query = new URLSearchParams(visit.homeQuery);
  query.set('shelf', anchor);
  for (const [key, value] of Object.entries(destination.search ?? {})) query.set(key, value);
  return visit.href(destination.path, query);
}

export function sampleHomeLink(visit: SampleVisit, fallback?: string) {
  return { label: 'Back to home', href: visit.href('', visit.homeQuery, visit.homeAnchor ?? fallback) };
}

/** A more specific filter destination owns the current marker instead of its unfiltered catalogue. */
export function sampleMenu(menu: SampleZone['menu'], visit: SampleVisit) {
  let best: { group: number; index: number; filters: number } | undefined;
  for (const [group, { links }] of menu.entries()) {
    for (const [index, link] of links.entries()) {
      if (link.zone || !visit.path || link.path !== visit.path) continue;
      const filters = Object.entries(link.search ?? {});
      if (best && filters.length <= best.filters) continue;
      if (filters.every(([key, value]) => visit.query.get(key) === value))
        best = { group, index, filters: filters.length };
    }
  }
  return menu.map(({ label, links }, group) => ({
    label,
    children: links.map((link, index) => ({
      label: link.label,
      href: sampleDestinationHref(visit, link),
      current: group === best?.group && index === best?.index,
    })),
  }));
}
