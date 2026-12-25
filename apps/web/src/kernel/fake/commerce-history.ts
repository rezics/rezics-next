// The three independent reads have different opaque continuations, even for the same issue.
type List = 'orders' | 'access' | 'offers';
export function historyCursor(list: List, offset: number) {
  return `example/${list}+${offset}?=older`;
}

export function historySlice<T>(list: List, cursor: string | null, items: readonly T[]) {
  const start = cursor ? items.findIndex((_, index) => historyCursor(list, index) === cursor) : 0;
  if (start < 0) return null;
  const end = start + 8;
  return { items: items.slice(start, end), next: end < items.length ? historyCursor(list, end) : null };
}

export const historyId = (item: number, field: number) =>
  `019a2100-0000-7000-8000-${String(900000 - item * 10 + field).padStart(12, '0')}`;
