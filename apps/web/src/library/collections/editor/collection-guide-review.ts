import type { CollectionMember } from '../../reads';

export type GuideReading = {
  position: number;
  personalNote: string | null;
  noteChanged: boolean;
  destinationChanged?: boolean;
  inPlan: boolean;
  current: CollectionMember | null;
};

export type GuideReview = {
  sourceTitle: string;
  planRevision: number;
  copiedRevision: number;
  currentRevision: number;
  readings: GuideReading[];
  others: CollectionMember[];
  next: string | null;
};

export function guideWindow(
  page: GuideReview,
  previous: GuideReview | undefined,
  selected: ReadonlyMap<string, unknown>,
) {
  if (!previous || previous.currentRevision !== page.currentRevision || previous.planRevision !== page.planRevision)
    return page;
  // Keep only explicit choices outside this page. The native preview orders the resulting set.
  const retained = previous.others.filter(
    (row) => selected.has(row.id) && !page.others.some((item) => item.id === row.id),
  );
  return { ...page, others: [...retained, ...page.others] };
}
