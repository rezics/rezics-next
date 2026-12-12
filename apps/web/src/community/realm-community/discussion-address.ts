import { PAGE_GLOBAL_CONTEXT } from '@rezics/composition';
import { isPublicationScopeId } from '../../threads/publication-scope';

export type RealmDiscussionSearch = {
  sort: 'new' | 'hot';
  cursor?: string;
  expired?: true;
};

export function realmPlace(id: unknown): id is string {
  return isPublicationScopeId(id) && id !== PAGE_GLOBAL_CONTEXT;
}

export function discussionCursor(value: unknown): value is string {
  return typeof value === 'string' && value.length > 0 && value.length <= 4096 && !/[\u0000-\u001f\u007f]/u.test(value);
}

export function realmDiscussionSearch(input: Record<string, unknown>): RealmDiscussionSearch {
  const sort = input.sort === 'hot' ? 'hot' : 'new';
  if (input.cursor === undefined) return { sort };
  return discussionCursor(input.cursor) ? { sort, cursor: input.cursor } : { sort, expired: true };
}

export function realmDiscussionsHref(locale: string, realmId: string, sort: 'new' | 'hot' = 'new', cursor?: string) {
  const path = `/${encodeURIComponent(locale)}/realms/${encodeURIComponent(realmId)}/discussions`;
  const params = new URLSearchParams();
  if (sort === 'hot') params.set('sort', sort);
  if (cursor) params.set('cursor', cursor);
  return params.size ? `${path}?${params}` : path;
}
