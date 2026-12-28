import { activityFields, hasActivitySearch } from './activity-search/fields';

export type AccountViewSearch = {
  cursor?: string;
  q?: string | string[];
  activity?: string | string[];
  order?: 'oldest';
  searchCursor?: string | string[];
};

function activityField(value: unknown): string | string[] | undefined {
  if (typeof value === 'string') return value.slice(0, 4097);
  if (Array.isArray(value) && value.length > 1 && value.every((item) => typeof item === 'string'))
    return value.slice(0, 2).map((item) => item.slice(0, 4097));
}

export function readAccountViewSearch(search: Record<string, unknown>): AccountViewSearch {
  return {
    ...(search.order === 'oldest' ? { order: 'oldest' as const } : {}),
    ...(typeof search.cursor === 'string' && search.cursor.length <= 4096 ? { cursor: search.cursor } : {}),
    ...Object.fromEntries(
      activityFields.flatMap((name) => {
        const value = activityField(search[name]);
        return value === undefined ? [] : [[name, value]];
      }),
    ),
  };
}

/** Even an invalid activity selection owns the address. Never resume the ordinary list underneath it. */
export function accountViewCursor(view: string, search: string, cursor: string | undefined) {
  if (cursor === undefined || (view !== 'posts' && view !== 'discussion')) return cursor;
  return hasActivitySearch(new URLSearchParams(search)) ? undefined : cursor;
}
