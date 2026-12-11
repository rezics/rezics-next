import { notFound } from '@tanstack/react-router';
import { discussionCursor } from '../../community/realm-community/discussion-address';
import type { Days } from '../activity';
import { periodSearch } from '../route';
import type { Window } from './contract';

export type Filters = { days: Days; window: Window; from?: string };

export function participationSearch(search: Record<string, unknown>): {
  days?: Days;
  window?: 'previous';
  cursor?: string;
  from?: string;
} {
  const { window, cursor, from } = search;
  if (window !== undefined && window !== 'previous') throw notFound();
  if (cursor !== undefined && !discussionCursor(cursor)) throw notFound();
  return {
    ...periodSearch(search),
    ...(window ? { window } : {}),
    ...(cursor ? { cursor } : {}),
    ...(typeof from === 'string' && from.length <= 32768 ? { from } : {}),
  };
}

export function participationHref(realmId: string, filters: Filters, cursor: string | null) {
  const search = new URLSearchParams({ days: filters.days });
  if (filters.window === 'previous') search.set('window', 'previous');
  if (cursor) search.set('cursor', cursor);
  if (filters.from) search.set('from', filters.from);
  return '/insights/participation/' + realmId + '?' + search;
}
