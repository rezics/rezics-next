import { subjectId } from './model';

export type ComparisonView = 'all' | 'shared' | 'different' | 'single';
export type ComparisonSearch = { left: string; right: string; view?: ComparisonView };

/** Only the anonymous Global reading can issue a link. Never drop a supplied scope to get one. */
export function comparisonSearch(input: Record<string, unknown>): ComparisonSearch | undefined {
  const { left, right, view } = input;
  if (
    Object.keys(input).some((key) => key !== 'left' && key !== 'right' && key !== 'view') ||
    typeof left !== 'string' ||
    typeof right !== 'string' ||
    !subjectId.test(left) ||
    !subjectId.test(right) ||
    left === right ||
    (view !== undefined && view !== 'all' && view !== 'shared' && view !== 'different' && view !== 'single')
  )
    return;
  return { left, right, ...(view && view !== 'all' ? { view } : {}) };
}

export function comparisonHref(locale: string, { left, right, view }: ComparisonSearch) {
  const search = new URLSearchParams({ left, right });
  if (view && view !== 'all') search.set('view', view);
  return `/${locale}/catalogue/compare?${search}`;
}
