import { booksPreview } from './books';
import { realmsPreview, zonesPreview } from './directories';
import { gamesPreview } from './games';
import { softwarePreview } from './software';

export const zonePreviews = {
  books: booksPreview,
  games: gamesPreview,
  software: softwarePreview,
  zones: zonesPreview,
  realms: realmsPreview,
};

export function findZonePreview(slug: string) {
  return Object.hasOwn(zonePreviews, slug) ? zonePreviews[slug as keyof typeof zonePreviews] : undefined;
}
