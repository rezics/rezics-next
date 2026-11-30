export type CreatorEditionsSearch = { cursor?: string };
export type CreatorEditionsRouteSearch = CreatorEditionsSearch & { editionOrigin?: string };

export function creatorEditionsSearch(value: Record<string, unknown>): CreatorEditionsSearch {
  if (value.cursor === undefined || value.cursor === '') return {};
  if (typeof value.cursor !== 'string' || value.cursor.length > 4096) throw new Error('Invalid editions cursor');
  return { cursor: value.cursor };
}

/** The return token is route browsing context; the native inventory read receives only its cursor. */
export function creatorEditionsRouteSearch(value: Record<string, unknown>): CreatorEditionsRouteSearch {
  const search = creatorEditionsSearch(value);
  const editionOrigin =
    typeof value.editionOrigin === 'string' && value.editionOrigin.length <= 64 ? value.editionOrigin : undefined;
  return { ...search, ...(editionOrigin ? { editionOrigin } : {}) };
}
