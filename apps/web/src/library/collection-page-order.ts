export type CollectionPageOrder = 'original' | 'title' | 'title-desc';

/** Keep the supplied index as the occurrence identity, even for projections without native IDs. */
export function collectionPagePositions(
  titles: readonly (string | undefined)[],
  order: CollectionPageOrder,
  locale: string,
) {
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

/** Translate a one-based draft position to the existing move-after command, without crossing a cursor. */
export function collectionPageMoveAnchor(
  members: readonly { id: string }[],
  memberId: string,
  position: number,
  firstPage: boolean,
): string | null | undefined {
  const index = members.findIndex((member) => member.id === memberId);
  if (
    index < 0 ||
    !Number.isInteger(position) ||
    position < 1 ||
    position > members.length ||
    position === index + 1 ||
    (!firstPage && (index === 0 || position === 1))
  )
    return undefined;
  if (position === 1) return null;
  return members[position > index + 1 ? position - 1 : position - 2]?.id;
}
