/** Coordinates only. A chapter can occur twice in one edition, including at the same printed number. */
export type EditionPoint = {
  holder: string;
  statement: string;
  chapter: string;
  cursor: string | null;
};

export type EditionPlan = { open: boolean; all: boolean; order: number[] };

export type EditionSelection = {
  points: EditionPoint[];
  current: Record<string, string>;
  reviewing: boolean;
  plan?: EditionPlan | undefined;
};

// A return may need up to eight extra index windows across both editions.
export const selectionLimit = 4;
export const emptySelection: EditionSelection = { points: [], current: {}, reviewing: false };

export function sameEntry(point: EditionPoint, entry: { holder: string; row: { id: string; statement: string } }) {
  return point.holder === entry.holder && point.statement === entry.row.statement && point.chapter === entry.row.id;
}

export function selectedEntries(selection: EditionSelection, holder: string) {
  return selection.points.filter((point) => point.holder === holder);
}

export function changeEntry(selection: EditionSelection, point: EditionPoint): EditionSelection {
  const { holder, statement } = point;
  const side = selectedEntries(selection, holder);
  const removing = side.find((item) => item.statement === statement);
  // A changed target is a new choice only when the reader explicitly checks its row.
  if (removing && removing.chapter !== point.chapter)
    return {
      ...selection,
      plan: undefined,
      points: selection.points.map((item) => (item === removing ? point : item)),
    };
  if (!removing && side.length >= selectionLimit) return selection;
  const points = removing ? selection.points.filter((item) => item !== removing) : [...selection.points, point];
  const current = { ...selection.current };
  if (removing && current[holder] === statement) delete current[holder];
  const first = points.find((item) => item.holder === holder);
  if (first) current[holder] ??= first.statement;
  return { ...selection, points, current, plan: undefined };
}
