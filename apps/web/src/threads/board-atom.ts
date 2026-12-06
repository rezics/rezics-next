export const boardAtomType = 'application/atom+xml';
export const boardAtomContentId = /^[0-9a-f]{8}-[0-9a-f]{4}-[78][0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$/;

type Board = { id: string; title?: string | null; visibility: string; availability: string };

/** Use only with a Board admitted by the anonymous native read. */
export function boardAtomLink(board: Board, origin: string) {
  if (board.visibility !== 'published' || board.availability !== 'available' || !boardAtomContentId.test(board.id))
    return undefined;
  return {
    rel: 'alternate',
    type: boardAtomType,
    href: `${origin}/audiences/${board.id}/atom.xml`,
    title: board.title?.trim() || 'REZICS Board',
  };
}
