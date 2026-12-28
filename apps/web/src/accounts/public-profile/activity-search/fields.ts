export const activityFields = ['q', 'activity', 'searchCursor'] as const;

export function hasActivitySearch(params: URLSearchParams) {
  return activityFields.some((name) => params.has(name));
}
