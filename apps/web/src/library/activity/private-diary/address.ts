import type { KernelClient } from '@rezics/client';

type DiaryQuery = NonNullable<Parameters<KernelClient['libraryDiary']['get']>[0]>['query'];
export type DiaryAddress = {
  review?: 'undated' | undefined;
  cursor?: string | undefined;
  /** Initial native seek. Focus may later name another row of this same window. */
  startAt?: string | undefined;
  year?: number | undefined;
  month?: NonNullable<DiaryQuery>['month'] | undefined;
  snapshot?: string | undefined;
  focus?: string | undefined;
  returnTo?: string | undefined;
};

export function diarySearch(search: Record<string, unknown>): DiaryAddress {
  const cursor = typeof search.cursor === 'string' && search.cursor.length <= 2048 ? search.cursor : undefined;
  const startAt =
    !cursor && typeof search.startAt === 'string' && search.startAt.length <= 128 ? search.startAt : undefined;
  const year =
    typeof search.year === 'number'
      ? search.year
      : typeof search.year === 'string' && /^[0-9]{1,4}$/.test(search.year)
        ? Number(search.year)
        : undefined;
  const validYear = year !== undefined && Number.isInteger(year) && year >= 1 && year <= 9999;
  const month =
    search.month === 'unallocated'
      ? 'unallocated'
      : typeof search.month === 'number'
        ? search.month
        : typeof search.month === 'string' && /^[0-9]{1,2}$/.test(search.month)
          ? Number(search.month)
          : undefined;
  const validMonth =
    month === 'unallocated' || (typeof month === 'number' && Number.isInteger(month) && month >= 1 && month <= 12);
  const focus = typeof search.focus === 'string' && search.focus.length <= 128 ? search.focus : undefined;
  const snapshot = typeof search.snapshot === 'string' && search.snapshot.length <= 2048 ? search.snapshot : undefined;
  const returnTo = typeof search.returnTo === 'string' && search.returnTo.length <= 2048 ? search.returnTo : undefined;
  return {
    ...(cursor ? { cursor } : {}),
    ...(startAt ? { startAt } : {}),
    ...(!validYear && search.review === 'undated' ? { review: 'undated' as const } : {}),
    ...(validYear ? { year } : {}),
    ...(validYear && validMonth ? { month } : {}),
    ...(validYear && snapshot ? { snapshot } : {}),
    ...(focus ? { focus } : {}),
    ...(returnTo ? { returnTo } : {}),
  };
}

/** Web serializes string search operands. Keep numbers inside the reading boundary. */
export function diaryRouteSearch(search: Record<string, unknown>) {
  const { year, month, ...address } = diarySearch(search);
  return {
    ...address,
    ...(year !== undefined && { year: String(year) }),
    ...(month !== undefined && { month: String(month) }),
  };
}

export function sameDiaryAddress(a: DiaryAddress, b: DiaryAddress) {
  return (
    a.review === b.review &&
    a.cursor === b.cursor &&
    a.startAt === b.startAt &&
    a.year === b.year &&
    a.month === b.month &&
    a.snapshot === b.snapshot
  );
}

export function safeReturnTo(value: string | undefined): string {
  if (!value || !value.startsWith('/') || value.startsWith('//') || /[\u0000-\u001f]/.test(value)) return '/library';
  try {
    const parsed = new URL(value, 'https://rezics.invalid');
    return parsed.origin === 'https://rezics.invalid' && parsed.pathname !== '/library/history'
      ? parsed.pathname + parsed.search + parsed.hash
      : '/library';
  } catch {
    return '/library';
  }
}

export function diaryReturnContext(address: DiaryAddress): string {
  const query = new URLSearchParams();
  if (address.review) query.set('review', address.review);
  if (address.cursor) query.set('cursor', address.cursor);
  else if (address.startAt) query.set('startAt', address.startAt);
  if (address.year !== undefined) query.set('year', String(address.year));
  if (address.month !== undefined) query.set('month', String(address.month));
  if (address.year !== undefined && address.snapshot) query.set('snapshot', address.snapshot);
  if (address.focus) query.set('focus', address.focus);
  if (address.returnTo) query.set('returnTo', safeReturnTo(address.returnTo));
  return '/library/history' + (query.size ? '?' + query.toString() : '');
}

export function historyReturn(value: unknown): DiaryAddress | undefined {
  if (typeof value !== 'string' || value.length > 8192 || !value.startsWith('/library/history')) return;
  try {
    const url = new URL(value, 'https://rezics.invalid');
    if (url.origin !== 'https://rezics.invalid' || url.pathname !== '/library/history' || url.hash) return;
    return diarySearch(Object.fromEntries(url.searchParams));
  } catch {
    return;
  }
}
