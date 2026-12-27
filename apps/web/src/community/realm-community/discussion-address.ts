import { PAGE_GLOBAL_CONTEXT } from '@rezics/composition';
import { discussionFilters, discussionSort, type DiscussionFiltersValue } from '../../threads/discussion-filter-values';
import { isPublicationScopeId } from '../../threads/publication-scope';

export type RealmDiscussionSearch = DiscussionFiltersValue & {
  sort?: ReturnType<typeof discussionSort>;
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
  const sort = discussionSort(input.sort);
  const selection = {
    ...(sort !== 'new' || input.sort === 'new' ? { sort } : {}),
    ...discussionFilters(input),
  };
  if (input.cursor === undefined) return selection;
  return discussionCursor(input.cursor) ? { ...selection, cursor: input.cursor } : { ...selection, expired: true };
}

export function realmDiscussionsHref(
  locale: string,
  realmId: string,
  sort?: RealmDiscussionSearch['sort'],
  cursor?: string,
  filters: DiscussionFiltersValue = {},
) {
  const path = `/${encodeURIComponent(locale)}/realms/${encodeURIComponent(realmId)}/discussions`;
  const params = new URLSearchParams();
  if (sort) params.set('sort', sort);
  if (filters.query) params.set('query', filters.query);
  if (filters.replyStatus) params.set('replyStatus', filters.replyStatus);
  if (filters.questionsOnly === 'yes') params.set('questionsOnly', 'yes');
  if (cursor) params.set('cursor', cursor);
  return params.size ? `${path}?${params}` : path;
}
