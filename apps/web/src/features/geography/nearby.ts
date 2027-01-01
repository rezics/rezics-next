import type { GeoQuery, GeoWindow } from './model';

// Retain positions, never prior rows or their grants. A first-page read is always available.
const returnLimit = 32;
export const radii = [1, 5, 25, 50] as const;
export function smallerRadius(search: CenterSearch) {
  return radii.findLast((km) => km * 1000 < search.window.radiusMeters);
}
type Position = { cursor?: string; selection?: string };
type CenterSearch = {
  kind: 'map';
  window: Extract<GeoWindow, { kind: 'radius' }>;
  search: GeoQuery['search'];
  number: number;
  previous: readonly Position[];
} & Position;

export type Nearby = CenterSearch | { kind: 'device'; radius: number; partial: boolean; selection?: string };
export type NearbyAction = 'next' | 'previous' | 'retry' | 'first' | 'narrow';

export function nearbyPage(
  current: CenterSearch,
  action: NearbyAction,
  next?: string | null,
): CenterSearch | undefined {
  const { window, search, previous, number, cursor, selection } = current;
  switch (action) {
    case 'retry':
      return current;
    case 'narrow': {
      const radius = smallerRadius(current);
      if (!radius) return;
      return { kind: 'map', window: { ...window, radiusMeters: radius * 1000 }, search, number: 1, previous: [] };
    }
    case 'first':
      return { kind: 'map', window, search, number: 1, previous: [] };
    case 'previous': {
      const prior = previous.at(-1);
      if (!prior) return;
      return { kind: 'map', window, search, number: number - 1, previous: previous.slice(0, -1), ...prior };
    }
    case 'next':
      if (!next) return;
      return {
        kind: 'map',
        window,
        search,
        number: number + 1,
        cursor: next,
        previous: [...previous, { ...(cursor && { cursor }), ...(selection && { selection }) }].slice(-returnLimit),
      };
  }
}
