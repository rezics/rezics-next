import { discoverySearchParams, type SearchLoaderDeps } from './search-params';

export type SearchOverlayAddress = Readonly<{ search: string; filters: boolean; zone?: string }>;

const zoneIdentity = /^[a-z0-9_-]{1,128}$/iu;

/** The host path and its own query stay in place while Search owns the fragment. */
export function searchOverlayHref(
  hostHref: string,
  search?: string | URLSearchParams,
  filters = false,
  zone?: string | null,
): string {
  const host = new URL(hostHref, 'https://rezics.invalid');
  const query = typeof search === 'string' ? search.replace(/^\?/, '') : search?.toString();
  const displayZone = zone === undefined ? readSearchOverlay(host.hash)?.zone : zone;
  const marker = displayZone && zoneIdentity.test(displayZone) ? `;zone=${displayZone}` : '';
  host.hash = `${filters ? 'search-filters' : 'search'}${marker}${query ? `?${query}` : ''}`;
  return `${host.pathname}${host.search}${host.hash}`;
}

export function searchOverlayHrefForState(hostHref: string, state: SearchLoaderDeps): string {
  return searchOverlayHref(hostHref, discoverySearchParams(state));
}

/** Read the original fragment, before a router decodes its percent escapes. */
export function readSearchOverlay(hash: string): SearchOverlayAddress | undefined {
  const fragment = hash.replace(/^#/, '');
  const marker = /^(search(?:-filters)?)(?:;zone=([a-z0-9_-]{1,128}))?(?=\?|$)/iu.exec(fragment);
  if (!marker) return undefined;
  return {
    search: fragment.slice(marker[0].length),
    filters: marker[1] === 'search-filters',
    ...(marker[2] ? { zone: marker[2] } : {}),
  };
}

export function searchOverlayAt(href: string): SearchOverlayAddress | undefined {
  return readSearchOverlay(new URL(href, 'https://rezics.invalid').hash);
}

export function isGeneralSearchPath(pathname: string): boolean {
  return /^\/(?:[a-z]{2,3}(?:-[a-z0-9]{1,8})*\/)?search\/?$/iu.test(pathname);
}
