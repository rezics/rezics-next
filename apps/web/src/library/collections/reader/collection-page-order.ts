export {
  pagePositions as collectionPagePositions,
  type PageOrder as CollectionPageOrder,
} from '../../../features/page-order';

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
