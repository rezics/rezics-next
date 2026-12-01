import type { ParsedLocation } from '@tanstack/react-router';
import type { PrivateReaderRead } from './private-reader-lifetime';

type Location = Pick<ParsedLocation, 'publicHref' | 'state'>;
type Coordinates = { href: string; key: string };
type RouteRouter = { isServer: boolean; state: { location: Location } };
export type PrivateReaderRouteRead = PrivateReaderRead & { readNavigation: Coordinates };

const browserDocuments = new WeakMap<RouteRouter, Coordinates>();

export function privateReaderRouteCoordinates({ publicHref, state }: Location): Coordinates {
  return { href: publicHref, key: state.__TSR_key ?? publicHref };
}

export function rememberPrivateReaderDocument(router: RouteRouter) {
  if (!router.isServer && !browserDocuments.has(router))
    browserDocuments.set(router, privateReaderRouteCoordinates(router.state.location));
}

export function bindPrivateReaderRoute(router: RouteRouter, read: PrivateReaderRouteRead) {
  // SSR memory history has a different key from the browser's first document.
  const transferred = read.readerBinding?.placement === 'server' && !router.isServer;
  const anchor = transferred ? browserDocuments.get(router) : read.readNavigation;
  return (location: Location) => {
    if (!anchor || anchor.href !== read.readNavigation.href) return false;
    const current = privateReaderRouteCoordinates(location);
    return current.href === anchor.href && current.key === anchor.key;
  };
}
