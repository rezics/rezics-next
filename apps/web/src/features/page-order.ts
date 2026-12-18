export type PageOrder = 'original' | 'title' | 'title-desc';

/** Keep the supplied index as the occurrence identity, even for projections without native IDs. */
export function pagePositions(titles: readonly (string | undefined)[], order: PageOrder, locale: string) {
  const positions = titles.map((_, index) => index);
  if (order === 'original') return positions;
  const collator = new Intl.Collator(locale, { numeric: true, sensitivity: 'base' });
  return positions.sort((left, right) => {
    const a = titles[left];
    const b = titles[right];
    if (!a || !b) return Number(Boolean(b)) - Number(Boolean(a));
    return order === 'title' ? collator.compare(a, b) : collator.compare(b, a);
  });
}
