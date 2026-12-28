import { zoneRouteHeading } from './route-heading';

/** Bind the stable page ID. Show the current path to distinguish nested pages with the same leaf. */
export function zonePageChoice({ id, route }: { id: string; route: string }, locale: string) {
  return {
    value: id,
    label: zoneRouteHeading(route, locale) + (route.includes('/') ? ' · /' + route : ''),
  };
}
