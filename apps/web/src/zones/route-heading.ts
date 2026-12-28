import { m } from '../paraglide/messages.js';

export function zoneRouteHeading(route: string, locale: string): string {
  if (!route) return m.zone_home();
  const segment = route.split('/').at(-1) ?? route;
  return segment.replaceAll('-', ' ').replace(/\b\p{L}/gu, (letter) => letter.toLocaleUpperCase(locale));
}
