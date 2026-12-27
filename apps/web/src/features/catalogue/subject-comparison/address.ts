export const subjectId = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/;

export type ComparisonView = 'all' | 'shared' | 'different' | 'single';
export type ComparisonSearch = { left?: string; right?: string; view?: ComparisonView };

/** Omitted sides open the chooser. A present but malformed side must never become a blank form. */
export function comparisonSearch(input: Record<string, unknown>): ComparisonSearch | undefined {
  const { left, right, view } = input;
  if (
    Object.keys(input).some((key) => key !== 'left' && key !== 'right' && key !== 'view') ||
    (left !== undefined && (typeof left !== 'string' || !subjectId.test(left))) ||
    (right !== undefined && (typeof right !== 'string' || !subjectId.test(right))) ||
    (view !== undefined && view !== 'all' && view !== 'shared' && view !== 'different' && view !== 'single')
  )
    return;
  return { ...(left && { left }), ...(right && { right }), ...(view && view !== 'all' && { view }) };
}

export function comparisonHref(locale: string, { left, right, view }: ComparisonSearch = {}) {
  const search = new URLSearchParams();
  if (left) search.set('left', left);
  if (right) search.set('right', right);
  if (view && view !== 'all') search.set('view', view);
  return `/${locale}/catalogue/compare${search.size ? '?' + search : ''}`;
}
